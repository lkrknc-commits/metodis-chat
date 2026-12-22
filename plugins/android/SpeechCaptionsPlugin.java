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

import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;

import java.io.FileDescriptor;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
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
    private int consecutiveErrors = 0;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable restartTask;
    // Son ara (partial) metin: tanima oturumu kapaninca kelime kaybolmasin diye tasinir.
    private String lastPartial = null;

    // State and all SpeechRecognizer calls belong to the main looper.
    private static final int MAX_ERRORS = 5;
    private final ThreadPoolExecutor pcmExecutor = new ThreadPoolExecutor(
            1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(1));
    private PcmCapture pcm;
    private PluginCall pendingStart;
    private boolean permissionPending;
    private Runnable supportTimeout;
    private int generation;
    private boolean destroyed;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        handler.post(() -> {
            boolean ok = false;
            try { ok = !destroyed && SpeechRecognizer.isRecognitionAvailable(getContext()); }
            catch (Exception e) { Log.w(TAG, "availability", e); }
            JSObject r = new JSObject();
            r.put("available", ok);
            r.put("onDeviceSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S);
            r.put("pcmSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        handler.post(() -> {
            if (destroyed) { call.reject("plugin destroyed"); return; }
            stopInternal(false);
            pendingStart = call;
            try {
                if (getPermissionState("microphone") != PermissionState.GRANTED) {
                    permissionPending = true;
                    requestPermissionForAlias("microphone", call, "micPermCallback");
                } else {
                    startNow(call);
                }
            } catch (Exception e) { fail("start_failed", e); }
        });
    }

    @PermissionCallback
    private void micPermCallback(PluginCall call) {
        handler.post(() -> {
            if (pendingStart != call || destroyed) return;
            permissionPending = false;
            try {
                if (getPermissionState("microphone") == PermissionState.GRANTED) startNow(call);
                else fail("permission_denied", null);
            } catch (Exception e) { fail("start_failed", e); }
        });
    }

    private void startNow(PluginCall call) {
        try {
            stoppedByUser = false;
            consecutiveErrors = 0;
            final String lang = call.getString("lang", "tr-TR");
            final String locale = (lang == null || lang.isEmpty()) ? "tr-TR" : lang;
            recIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale);
            recIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            recIntent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            recIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L);
            recIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1000L);
            recognizer = createRecognizer();
            if (recognizer == null) { fail("recognizer_unavailable", null); return; }
            recIntent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, onDevice);
            running = true;
            usePcm = !Boolean.FALSE.equals(call.getBoolean("pcm", true))
                    && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
            final int session = generation;
            maybeCheckLangPack(locale, session, () -> {
                if (session != generation || pendingStart != call || !running) return;
                try {
                    if (recognizer == null) { fail("recognizer_unavailable", null); return; }
                    listen();
                    pendingStart = null;
                    JSObject r = new JSObject(); r.put("started", true); r.put("pcm", usePcm);
                    call.resolve(r);
                } catch (Exception e) { fail("start_failed", e); }
            });
        } catch (Exception e) { fail("start_failed", e); }
    }

    private void listen() {
        final SpeechRecognizer engine = recognizer;
        engine.setRecognitionListener(makeListener(generation, engine));
        if (usePcm && !openPcm()) usePcm = false;
        engine.startListening(recIntent);
        emitState("listening");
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

    /* Ignore support/model callbacks from an earlier session or after the timeout. */
    private void maybeCheckLangPack(String locale, int session, Runnable onReady) {
        final SpeechRecognizer candidate = recognizer;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || !onDevice || candidate == null) {
            onReady.run(); return;
        }
        final Runnable finish = () -> {
            if (generation != session || supportTimeout == null) return;
            handler.removeCallbacks(supportTimeout);
            supportTimeout = null;
            onReady.run();
        };
        supportTimeout = finish;
        handler.postDelayed(finish, 1500);
        try {
            candidate.checkRecognitionSupport(recIntent, handler::post, new RecognitionSupportCallback() {
                @Override public void onSupportResult(RecognitionSupport support) {
                    if (generation != session || supportTimeout != finish || recognizer != candidate) return;
                    List<String> ins = support.getInstalledOnDeviceLanguages();
                    boolean have = ins != null && ins.stream().anyMatch(locale::equalsIgnoreCase);
                    if (!have) {
                        try { candidate.triggerModelDownload(recIntent); } catch (Exception e) { Log.w(TAG, "model download", e); }
                        try { switchToDefaultRecognizer(); }
                        catch (Exception e) { fail("start_failed", e); return; }
                    }
                    finish.run();
                }
                @Override public void onError(int error) { finish.run(); }
            });
        } catch (Exception e) { finish.run(); }
    }

    private void switchToDefaultRecognizer() {
        destroyRecognizer();
        onDevice = false;
        recIntent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false);
        recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
    }

    /* The worker owns the writer and AudioRecord. The UI never joins this worker. */
    private final class PcmCapture implements Runnable {
        final ParcelFileDescriptor input, output;
        volatile boolean cancelled;

        PcmCapture(ParcelFileDescriptor[] pipe) { input = pipe[0]; output = pipe[1]; }

        @Override public void run() {
            AudioRecord record = null;
            try {
                if (cancelled) return;
                FileDescriptor fd = output.getFileDescriptor();
                Os.fcntlInt(fd, OsConstants.F_SETFL, OsConstants.O_NONBLOCK);
                int size = AudioRecord.getMinBufferSize(PCM_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                record = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, PCM_RATE,
                        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(size * 2, 8192));
                if (cancelled) return;
                if (record.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("PCM unavailable");
                record.startRecording();
                if (record.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException("PCM not recording");
                byte[] buf = new byte[1024];
                while (!cancelled) {
                    int n = record.read(buf, 0, buf.length, AudioRecord.READ_NON_BLOCKING);
                    if (n < 0) throw new IllegalStateException("PCM read " + n);
                    if (n == 0) { Thread.sleep(10); continue; }
                    for (int off = 0; off < n && !cancelled;) {
                        try {
                            int written = Os.write(fd, buf, off, n - off);
                            if (written == 0) Thread.sleep(10);
                            off += written;
                        } catch (ErrnoException e) {
                            if (e.errno != OsConstants.EAGAIN && e.errno != OsConstants.EINTR) throw e;
                            Thread.sleep(10);
                        }
                    }
                }
            } catch (Exception e) {
                if (!cancelled) handler.post(() -> {
                    if (pcm == this && running) {
                        Log.w(TAG, "PCM capture", e);
                        usePcm = false;
                        stopPcm();
                        try {
                            // Recreate before fallback; no listening session overlaps the failed one.
                            switchToDefaultRecognizer();
                            scheduleRestart(350);
                        } catch (Exception ex) { fail("start_failed", ex); }
                    }
                });
            } finally {
                closePipe(output);
                if (record != null) {
                    try { record.stop(); } catch (Exception ignored) {}
                    try { record.release(); } catch (Exception ignored) {}
                }
            }
        }
    }

    private static void closePipe(ParcelFileDescriptor fd) {
        try { fd.close(); } catch (Exception ignored) {}
    }

    private boolean openPcm() {
        stopPcm();
        PcmCapture capture = null;
        try {
            capture = new PcmCapture(ParcelFileDescriptor.createPipe());
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, capture.input);
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
            recIntent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, PCM_RATE);
            pcm = capture;
            pcmExecutor.execute(capture);
            return true;
        } catch (Exception e) {
            stopPcm();
            if (capture != null) { closePipe(capture.input); closePipe(capture.output); }
            Log.w(TAG, "openPcm", e);
            return false;
        }
    }

    private void stopPcm() {
        PcmCapture capture = pcm;
        pcm = null;
        if (capture != null) {
            capture.cancelled = true;
            closePipe(capture.input);
            if (pcmExecutor.remove(capture)) closePipe(capture.output);
        }
        clearPcmExtras();
    }

    private void clearPcmExtras() {
        try {
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE);
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT);
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING);
            recIntent.removeExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE);
        } catch (Exception e) {}
    }

    private RecognitionListener activeListener;

    private RecognitionListener makeListener(int session, SpeechRecognizer engine) {
        RecognitionListener listener = new RecognitionListener() {
            private boolean current() {
                return generation == session && running && !stoppedByUser
                        && recognizer == engine && activeListener == this;
            }
            @Override public void onReadyForSpeech(android.os.Bundle params) {}
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float rmsdB) {}
            @Override public void onBufferReceived(byte[] buffer) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onEvent(int eventType, android.os.Bundle params) {}

            @Override public void onPartialResults(android.os.Bundle results) {
                if (!current()) return;
                String txt = firstResult(results);
                if (txt != null && !txt.isEmpty()) {
                    lastPartial = txt;
                    JSObject o = new JSObject(); o.put("text", txt); notifyListeners("onPartial", o);
                }
            }

            @Override public void onResults(android.os.Bundle results) {
                if (!current()) return;
                activeListener = null;
                consecutiveErrors = 0;
                stopPcm();
                String txt = firstResult(results);
                float conf = firstConfidence(results);
                if ((txt == null || txt.isEmpty()) && lastPartial != null && !lastPartial.isEmpty()) {
                    // Bazi motorlar final gondermeden kapanir; son ara metni kaybetme.
                    txt = lastPartial;
                    conf = 0.45f;
                }
                lastPartial = null;
                if (txt != null && !txt.isEmpty()) {
                    JSObject o = new JSObject(); o.put("text", txt); o.put("confidence", (double) conf);
                    notifyListeners("onFinal", o);
                }
                scheduleRestart(220);
            }

            @Override public void onError(int error) {
                if (!current()) return;
                activeListener = null;
                stopPcm();
                // Hata/kesinti aninda biriken ara metni final olarak yayinla; JS tarafi
                // dusuk guvenle isaretleyip sonraki oturumun parcasiyla birlestirir.
                if (lastPartial != null && !lastPartial.isEmpty()
                        && error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
                        && error != SpeechRecognizer.ERROR_CLIENT
                        && error != SpeechRecognizer.ERROR_AUDIO
                        && error != SpeechRecognizer.ERROR_NETWORK
                        && error != SpeechRecognizer.ERROR_NETWORK_TIMEOUT) {
                    JSObject co = new JSObject();
                    co.put("text", lastPartial);
                    co.put("confidence", 0.25);
                    co.put("carry", true);
                    notifyListeners("onFinal", co);
                }
                lastPartial = null;
                if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                    consecutiveErrors = 0;
                    scheduleRestart(300); return;
                }
                if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { fail("permission_denied", null); return; }
                if (usePcm && (error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_AUDIO
                        || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY)) {
                    usePcm = false;
                    scheduleRestart(350); return;
                }
                if (onDevice && (error == 12 || error == 13)) {
                    try { switchToDefaultRecognizer(); scheduleRestart(350); }
                    catch (Exception e) { fail("start_failed", e); }
                    return;
                }
                if (error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_AUDIO
                        || error == 12 || error == 13) { fail("start_failed", null); return; }
                if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) {
                    fail("network", null); return;
                }
                retry();
            }
        };
        activeListener = listener;
        return listener;
    }

    private String firstResult(android.os.Bundle b) {
        if (b == null) return null;
        ArrayList<String> list = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (list == null || list.isEmpty()) return null;
        return list.get(0);
    }

    /* Motorun bildirdigi guven (0..1); yoksa 0 = bilinmiyor. */
    private float firstConfidence(android.os.Bundle b) {
        if (b == null) return 0f;
        try {
            float[] c = b.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES);
            if (c != null && c.length > 0 && c[0] >= 0f) return c[0];
        } catch (Exception e) {}
        return 0f;
    }

    private void retry() {
        if (++consecutiveErrors >= MAX_ERRORS) {
            fail("restart_limit", null);
        } else {
            scheduleRestart(400L * consecutiveErrors);
        }
    }

    private void scheduleRestart(long ms) {
        if (stoppedByUser || !running) return;
        if (restartTask != null) handler.removeCallbacks(restartTask);
        final int session = generation;
        restartTask = () -> {
            if (session != generation || stoppedByUser || !running) return;
            restartTask = null;
            if (recognizer == null || recIntent == null) { fail("recognizer_unavailable", null); return; }
            try {
                emitState("restarting");
                listen();
            } catch (Exception e) {
                Log.w(TAG, "restart", e);
                activeListener = null;
                stopPcm();
                retry();
            }
        };
        handler.postDelayed(restartTask, ms);
    }

    private void destroyRecognizer() {
        activeListener = null;
        SpeechRecognizer engine = recognizer;
        recognizer = null;
        if (engine == null) return;
        try { engine.cancel(); } catch (Exception e) { Log.w(TAG, "cancel", e); }
        try { engine.destroy(); } catch (Exception e) { Log.w(TAG, "destroy", e); }
    }

    private void fail(String code, Exception error) {
        if (error != null) Log.w(TAG, code, error);
        if (lastPartial != null && !lastPartial.isEmpty()) {
            JSObject co = new JSObject(); co.put("text", lastPartial); co.put("confidence", 0.25); co.put("carry", true);
            notifyListeners("onFinal", co);
        }
        lastPartial = null;
        PluginCall call = pendingStart;
        pendingStart = null;
        stopInternal(false);
        emitState("restart_limit".equals(code) ? "paused" : "stopped");
        emitError(code);
        if (call != null) call.reject(code);
    }

    private void stopInternal(boolean emit) {
        ++generation;
        permissionPending = false;
        stoppedByUser = true;
        running = false;
        if (restartTask != null) handler.removeCallbacks(restartTask);
        if (supportTimeout != null) handler.removeCallbacks(supportTimeout);
        restartTask = supportTimeout = null;
        PluginCall call = pendingStart;
        pendingStart = null;
        stopPcm();
        destroyRecognizer();
        lastPartial = null;
        recIntent = null;
        if (call != null) call.reject("start cancelled");
        if (emit) emitState("stopped");
    }

    @PluginMethod
    public void stop(PluginCall call) {
        handler.post(() -> {
            stopInternal(true);
            JSObject r = new JSObject(); r.put("stopped", true); call.resolve(r);
        });
    }

    private void emitState(String state) {
        JSObject o = new JSObject(); o.put("state", state); notifyListeners("onState", o);
    }
    private void emitError(String code) {
        JSObject o = new JSObject(); o.put("code", code); notifyListeners("onError", o);
    }

    @Override
    protected void handleOnPause() {
        if (!permissionPending) stopInternal(true);
        super.handleOnPause();
    }

    @Override
    protected void handleOnStop() {
        if (permissionPending || running) stopInternal(true);
        super.handleOnStop();
    }

    @Override
    protected void handleOnDestroy() {
        destroyed = true;
        stopInternal(false);
        pcmExecutor.shutdown();
        super.handleOnDestroy();
    }
}
