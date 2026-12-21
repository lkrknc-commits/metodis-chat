package com.metodis.chat;

import android.app.DownloadManager;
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
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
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
}
