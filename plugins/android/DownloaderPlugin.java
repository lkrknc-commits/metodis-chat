package com.metodis.chat;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.io.OutputStream;

@CapacitorPlugin(name = "Downloader")
public class DownloaderPlugin extends Plugin {

    private static String temizAd(String name) {
        String n = (name == null ? "" : name).trim();
        if (n.length() == 0) n = "dosya";
        n = n.replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_");
        if (n.length() > 120) n = n.substring(0, 120);
        return n;
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String name = temizAd(call.getString("name"));
        if (url == null || url.length() == 0) {
            call.reject("url yok");
            return;
        }
        try {
            DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) { call.reject("DownloadManager yok"); return; }
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setTitle(name);
            req.setDescription("Metodis Chat");
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            long id = dm.enqueue(req);
            JSObject o = new JSObject();
            o.put("ok", true);
            o.put("id", id);
            o.put("name", name);
            call.resolve(o);
        } catch (Exception e) {
            call.reject("indirme baslatilamadi: " + e.getMessage());
        }
    }

    @PluginMethod
    public void saveBase64(PluginCall call) {
        String name = temizAd(call.getString("name"));
        String data = call.getString("data");
        if (data == null || data.length() == 0) {
            call.reject("data yok");
            return;
        }
        int comma = data.indexOf(',');
        if (comma >= 0) data = data.substring(comma + 1);
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
                v.put(MediaStore.Downloads.IS_PENDING, 1);
                ContentResolver cr = getContext().getContentResolver();
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new Exception("medya kaydi acilamadi");
                OutputStream os = cr.openOutputStream(uri);
                if (os == null) throw new Exception("akim acilamadi");
                os.write(bytes);
                os.flush();
                os.close();
                ContentValues done = new ContentValues();
                done.put(MediaStore.Downloads.IS_PENDING, 0);
                cr.update(uri, done, null, null);
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, name);
                FileOutputStream fo = new FileOutputStream(f);
                fo.write(bytes);
                fo.flush();
                fo.close();
            }
            JSObject o = new JSObject();
            o.put("ok", true);
            o.put("name", name);
            call.resolve(o);
        } catch (Exception e) {
            call.reject("kaydedilemedi: " + e.getMessage());
        }
    }

    private static final Map<String, byte[]> PENDING_BYTES = new HashMap<>();
    private static final Map<String, String> PENDING_URL = new HashMap<>();
    private static final ExecutorService POOL = Executors.newSingleThreadExecutor();

    private void openPicker(final PluginCall call, String name, String cb) {
        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/octet-stream");
            intent.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(call, intent, cb);
        } catch (Exception e) {
            PENDING_BYTES.remove(call.getCallbackId());
            PENDING_URL.remove(call.getCallbackId());
            call.reject("dosya secici acilamadi: " + e.getMessage());
        }
    }

    @PluginMethod
    public void saveAs(PluginCall call) {
        String url = call.getString("url");
        String name = temizAd(call.getString("name"));
        if (url == null || url.length() == 0) { call.reject("url yok"); return; }
        PENDING_BYTES.remove(call.getCallbackId());
        PENDING_URL.put(call.getCallbackId(), url);
        openPicker(call, name, "saveAsResult");
    }

    @PluginMethod
    public void saveBase64As(PluginCall call) {
        String name = temizAd(call.getString("name"));
        String data = call.getString("data");
        if (data == null || data.length() == 0) { call.reject("data yok"); return; }
        int comma = data.indexOf(',');
        if (comma >= 0) data = data.substring(comma + 1);
        try {
            PENDING_URL.remove(call.getCallbackId());
            PENDING_BYTES.put(call.getCallbackId(), Base64.decode(data, Base64.DEFAULT));
        } catch (Exception e) {
            call.reject("veri okunamadi: " + e.getMessage());
            return;
        }
        openPicker(call, name, "saveAsResult");
    }

    @ActivityCallback
    private void saveAsResult(final PluginCall call, ActivityResult result) {
        if (call == null) return;
        final String key = call.getCallbackId();
        final byte[] bytes = PENDING_BYTES.remove(key);
        final String url = PENDING_URL.remove(key);
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject o = new JSObject();
            o.put("ok", false);
            o.put("cancelled", true);
            call.resolve(o);
            return;
        }
        final Uri uri = result.getData().getData();
        POOL.execute(new Runnable() {
            public void run() {
                try {
                    OutputStream os = getContext().getContentResolver().openOutputStream(uri);
                    if (os == null) throw new Exception("hedef acilamadi");
                    if (bytes != null) {
                        os.write(bytes);
                    } else if (url != null) {
                        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                        c.setConnectTimeout(20000);
                        c.setReadTimeout(60000);
                        c.setInstanceFollowRedirects(true);
                        InputStream in = c.getInputStream();
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                        in.close();
                        c.disconnect();
                    }
                    os.flush();
                    os.close();
                    final JSObject o = new JSObject();
                    o.put("ok", true);
                    o.put("uri", uri.toString());
                    call.resolve(o);
                } catch (final Exception e) {
                    call.reject("kaydedilemedi: " + e.getMessage());
                }
            }
        });
    }
}
