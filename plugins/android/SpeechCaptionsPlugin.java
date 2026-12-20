package com.metodis.chat;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "SpeechCaptions", permissions = {
    @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
})
public class SpeechCaptionsPlugin extends Plugin {
    private static final String TAG = "SpeechCaptions";
    private static final int PCM_RATE = 16000;

    private SpeechRecognizer recognizer;
    private Intent recIntent;
    private boolean running = false;
    private boolean stoppedByUser = false;
    private boolean onDevice = false;
    private boolean usePcm = false;
    private boolean pcmTried = false;
    private int consecutiveErrors = 0;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable restartTask;

    /* PCM kaynagi (Android 13+ EXTRA_AUDIO_SOURCE) */
    private ParcelFileDescriptor pcmRead;
    private ParcelFileDescriptor pcmWrite;
    private AudioRecord audioRecord;
    private Thread pcmThread;
    private volatile boolean pcmRunning = false;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        boolean ok = false;
        try { ok = SpeechRecognizer.isRecognitionAvailable(getContext()); } catch (Exception e) { ok = false; }
        JSObject r = new JSObject();
        r.put("available", ok);
        r.put("onDeviceSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S);
        r.put("pcmSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU);
        call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String lang = call.getString("lang", "tr-TR");
        boolean wantPcm = true;
        try { Boolean b = call.getBoolean("pcm", true); wantPcm = (b != null) && b.booleanValue(); } catch (Exception e) { wantPcm = true; }
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermCallback");
            return;
        }
        startNow(call, lang, wantPcm);
    }

    @PermissionCallback
    private void micPermCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            boolean wantPcm = true;
            try { Boolean b = call.getBoolean("pcm", true); wantPcm = (b != null) && b.booleanValue(); } catch (Exception e) { wantPcm = true; }
            startNow(call, call.getString("lang", "tr-TR"), wantPcm);
        } else {
            emitError("permission_denied");
            call.reject("microphone permission denied");
        }
    }

    private void startNow(final PluginCall call, String lang, boolean wantPcm) {
        try {
            stopInternal(false);
            stoppedByUser = false;
            consecutiveErrors = 0;
            final String locale = (lang == null || lang.isEmpty()) ? "tr-TR" : lang;
            recIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale);
            recIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            recIntent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            try { recIntent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true); } catch (Exception e) {}
            try {
                recIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L);
                recIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1000L);
            } catch (Exception e) {}
            recognizer = createRecognizer();
            if (recognizer == null) { emitError("recognizer_unavailable"); call.reject("recognizer unavailable"); return; }
            running = true;
            usePcm = wantPcm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
            pcmTried = false;
            call.setKeepAlive(true);
            maybeCheckLangPack(locale, new Runnable() {
                @Override public void run() {
                    try {
                        if (!running || stoppedByUser) { return; }
                        if (recognizer == null) { call.setKeepAlive(false); emitError("recognizer_unavailable"); call.reject("recognizer unavailable"); return; }
                        recognizer.setRecognitionListener(listener);
                        if (usePcm) {
                            if (!openPcm()) { usePcm = false; clearPcmExtras(); }
                            pcmTried = true;
                        }
                        emitState("listening");
                        recognizer.startListening(recIntent);
                        JSObject r = new JSObject(); r.put("started", true); r.put("pcm", usePcm);
                        call.setKeepAlive(false);
                        call.resolve(r);
                    } catch (Exception e) {
                        Log.e(TAG, "begin: " + e.getMessage());
                        call.setKeepAlive(false);
                        emitError("start_failed");
                        call.reject("start failed: " + e.getMessage());
                    }
                }
            });
        } catch (Exception e) {
            Log.e(TAG, "start: " + e.getMessage());
            emitError("start_failed");
            call.reject("start failed: " + e.getMessage());
        }
    }

    private SpeechRecognizer createRecognizer() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                SpeechRecognizer sr = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx);
                if (sr != null) { onDevice = true; return sr; }
            } catch (Exception e) { Log.w(TAG, "on-device yok: " + e.getMessage()); }
        }
        onDevice = false;
        return SpeechRecognizer.createSpeechRecognizer(ctx);
    }

    /* Android 13+: on-device dil paketi var mi? Yoksa indirmeyi tetikle ve cevrimici tanimaya dus. */
    private void maybeCheckLangPack(final String locale, final Runnable onReady) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || !onDevice || recognizer == null) { onReady.run(); return; }
        final boolean[] done = { false };
        final Runnable finish = new Runnable() {
            @Override public void run() {
                if (done[0]) return;
                done[0] = true;
                onReady.run();
            }
        };
        try {
            java.util.concurrent.Executor ex = new java.util.concurrent.Executor() {
                @Override public void execute(Runnable r) { handler.post(r); }
            };
            recognizer.checkRecognitionSupport(recIntent, ex, new RecognitionSupportCallback() {
                @Override public void onSupportResult(RecognitionSupport support) {
                    boolean have = false;
                    try {
                        List<String> ins = support.getInstalledOnDeviceLanguages();
                        if (ins != null) {
                            for (String s : ins) { if (s != null && s.equalsIgnoreCase(locale)) { have = true; break; } }
                        }
                    } catch (Exception e) {}
                    if (!have) {
                        try { recognizer.triggerModelDownload(recIntent); } catch (Exception e) {}
                        try { recognizer.cancel(); recognizer.destroy(); } catch (Exception e) {}
                        onDevice = false;
                        try {
                            recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                            recognizer.setRecognitionListener(listener);
                        } catch (Exception e) { recognizer = null; }
                    }
                    finish.run();
                }
                @Override public void onError(int error) { finish.run(); }
            });
            handler.postDelayed(finish, 1500);
        } catch (Exception e) {
            finish.run();
        }
    }

    /* ---- PCM besleme (Android 13+) ---- */
    private boolean openPcm() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || recIntent == null) return false;
        try {
            stopPcm();
            ParcelFileDescriptor[] fds = ParcelFileDescriptor.createPipe();
            pcmRead = fds[0];
            pcmWrite = fds[1];
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pcmRead);
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, PCM_RATE);
            int minBuf = AudioRecord.getMinBufferSize(PCM_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (minBuf <= 0) minBuf = 4096;
            audioRecord = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, PCM_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(minBuf * 2, 8192));
            if (audioRecord.getState() != AudioRecord.STATE_INITIALIZED) {
                try { audioRecord.release(); } catch (Exception e) {}
                audioRecord = null;
                stopPcm();
                return false;
            }
            audioRecord.startRecording();
            pcmRunning = true;
            final ParcelFileDescriptor wfd = pcmWrite;
            final AudioRecord ar = audioRecord;
            pcmThread = new Thread(new Runnable() {
                @Override public void run() {
                    byte[] buf = new byte[1024];
                    FileOutputStream out = null;
                    try {
                        out = new FileOutputStream(wfd.getFileDescriptor());
                        while (pcmRunning) {
                            int n = ar.read(buf, 0, buf.length);
                            if (n > 0) out.write(buf, 0, n);
                        }
                        out.flush();
                    } catch (Exception e) {
                        Log.w(TAG, "pcm okuma: " + e.getMessage());
                    } finally {
                        try { if (out != null) out.close(); } catch (Exception e) {}
                    }
                }
            }, "capPcm");
            pcmThread.start();
            return true;
        } catch (Exception e) {
            Log.w(TAG, "openPcm: " + e.getMessage());
            stopPcm();
            return false;
        }
    }

    private void stopPcm() {
        pcmRunning = false;
        try { if (audioRecord != null) { try { audioRecord.stop(); } catch (Exception e) {} audioRecord.release(); } } catch (Exception e) {}
        audioRecord = null;
        try { if (pcmThread != null) pcmThread.join(300); } catch (Exception e) {}
        pcmThread = null;
        try { if (pcmWrite != null) pcmWrite.close(); } catch (Exception e) {}
        try { if (pcmRead != null) pcmRead.close(); } catch (Exception e) {}
        pcmWrite = null;
        pcmRead = null;
    }

    private void clearPcmExtras() {
        try {
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE);
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT);
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING);
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE);
        } catch (Exception e) {}
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override public void onReadyForSpeech(android.os.Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int eventType, android.os.Bundle params) {}

        @Override public void onPartialResults(android.os.Bundle partialResults) {
            if (stoppedByUser) return;
            String txt = firstResult(partialResults);
            if (txt != null && !txt.isEmpty()) {
                JSObject o = new JSObject(); o.put("text", txt); notifyListeners("onPartial", o);
            }
        }

        @Override public void onResults(android.os.Bundle results) {
            if (stoppedByUser) return;
            consecutiveErrors = 0;
            stopPcm();
            String txt = firstResult(results);
            if (txt != null && !txt.isEmpty()) {
                JSObject o = new JSObject(); o.put("text", txt); notifyListeners("onFinal", o);
            }
            scheduleRestart(220);
        }

        @Override public void onError(int error) {
            if (stoppedByUser) return;
            if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                stopPcm(); scheduleRestart(180); return;
            }
            if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) { stopPcm(); scheduleRestart(500); return; }
            if (usePcm && pcmTried && (error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_AUDIO)) {
                /* PCM kaynagi desteklenmiyor: standart tanimaya bir kez dus */
                usePcm = false; pcmTried = false; stopPcm(); clearPcmExtras();
                scheduleRestart(200); return;
            }
            if (error == SpeechRecognizer.ERROR_CLIENT) {
                emitError("client"); finishStop(); return;
            }
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                emitError("permission_denied"); finishStop(); return;
            }
            if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) {
                emitError("network"); finishStop(); return;
            }
            if (onDevice && (error == 12 || error == 13)) {
                /* dil paketi yok / desteklenmiyor: normal tanimaya dus */
                onDevice = false;
                stopPcm();
                try { if (recognizer != null) { recognizer.cancel(); recognizer.destroy(); } } catch (Exception e) {}
                try { recognizer = SpeechRecognizer.createSpeechRecognizer(getContext()); recognizer.setRecognitionListener(this); } catch (Exception e) { recognizer = null; }
                scheduleRestart(200); return;
            }
            consecutiveErrors++;
            if (consecutiveErrors >= 5) {
                emitError("restart_limit");
                running = false;
                stopPcm();
                emitState("paused");
                return;
            }
            stopPcm();
            scheduleRestart(320);
        }
    };

    private String firstResult(android.os.Bundle b) {
        if (b == null) return null;
        ArrayList<String> list = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (list == null || list.isEmpty()) return null;
        return list.get(0);
    }

    private void scheduleRestart(long ms) {
        if (stoppedByUser || !running) return;
        try { if (restartTask != null) handler.removeCallbacks(restartTask); } catch (Exception e) {}
        restartTask = new Runnable() {
            @Override public void run() {
                if (stoppedByUser || !running || recognizer == null || recIntent == null) return;
                try {
                    emitState("restarting");
                    if (usePcm) {
                        if (!openPcm()) { usePcm = false; clearPcmExtras(); }
                        pcmTried = true;
                    }
                    recognizer.startListening(recIntent);
                    emitState("listening");
                } catch (Exception e) {
                    Log.w(TAG, "restart: " + e.getMessage());
                    scheduleRestart(400);
                }
            }
        };
        handler.postDelayed(restartTask, ms);
    }

    private void finishStop() {
        running = false;
        stoppedByUser = true;
        try { if (restartTask != null) handler.removeCallbacks(restartTask); } catch (Exception e) {}
        stopPcm();
        try { if (recognizer != null) { recognizer.stopListening(); recognizer.cancel(); recognizer.destroy(); } } catch (Exception e) {}
        recognizer = null;
        emitState("stopped");
    }

    private void stopInternal(boolean emit) {
        stoppedByUser = true;
        running = false;
        try { if (restartTask != null) handler.removeCallbacks(restartTask); } catch (Exception e) {}
        stopPcm();
        try { if (recognizer != null) { recognizer.stopListening(); recognizer.cancel(); recognizer.destroy(); } } catch (Exception e) {}
        recognizer = null;
        if (emit) emitState("stopped");
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try { stopInternal(true); JSObject r = new JSObject(); r.put("stopped", true); call.resolve(r); }
        catch (Exception e) { call.reject("stop: " + e.getMessage()); }
    }

    private void emitState(String state) {
        JSObject o = new JSObject(); o.put("state", state); notifyListeners("onState", o);
    }
    private void emitError(String code) {
        JSObject o = new JSObject(); o.put("code", code); notifyListeners("onError", o);
    }

    @Override
    protected void handleOnPause() {
        try { stopInternal(true); } catch (Exception e) {}
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        try { stopInternal(false); } catch (Exception e) {}
        super.handleOnDestroy();
    }
}
