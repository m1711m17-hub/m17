package com.m17.social;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * NEXORA in-app gallery: lists the device photos/videos (MediaStore) so the web UI can draw its own
 * WhatsApp-style picker. Thumbnails are returned as small JPEG data URLs, and the chosen file is copied
 * to the app cache so the WebView can read it through Capacitor.convertFileSrc().
 */
@CapacitorPlugin(
    name = "NexoraGallery",
    permissions = {
        @Permission(alias = "mediaNew", strings = {
            "android.permission.READ_MEDIA_IMAGES",
            "android.permission.READ_MEDIA_VIDEO",
            "android.permission.READ_MEDIA_VISUAL_USER_SELECTED"
        }),
        @Permission(alias = "media33", strings = {
            "android.permission.READ_MEDIA_IMAGES",
            "android.permission.READ_MEDIA_VIDEO"
        }),
        @Permission(alias = "legacy", strings = { "android.permission.READ_EXTERNAL_STORAGE" })
    }
)
public class GalleryPlugin extends Plugin {
    private static final String COL_ID = "_id";
    private static final String COL_TYPE = "media_type";
    private static final String COL_MIME = "mime_type";
    private static final String COL_NAME = "_display_name";
    private static final String COL_ADDED = "date_added";
    private static final String COL_SIZE = "_size";
    private static final String COL_W = "width";
    private static final String COL_H = "height";
    private static final String COL_DUR = "duration";
    private static final String COL_BUCKET = "bucket_id";
    private static final String COL_BUCKET_NAME = "bucket_display_name";
    private static final String SORT = "date_added DESC, _id DESC";

    // ---------- permission ----------

    private boolean has(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private String accessState() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (has(Manifest.permission.READ_MEDIA_IMAGES) || has(Manifest.permission.READ_MEDIA_VIDEO)) return "granted";
            if (Build.VERSION.SDK_INT >= 34 && has("android.permission.READ_MEDIA_VISUAL_USER_SELECTED")) return "limited";
            return "denied";
        }
        return has(Manifest.permission.READ_EXTERNAL_STORAGE) ? "granted" : "denied";
    }

    private JSObject statusObject() {
        JSObject r = new JSObject();
        r.put("status", accessState());
        r.put("sdk", Build.VERSION.SDK_INT);
        return r;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        String alias;
        if (Build.VERSION.SDK_INT >= 34) alias = "mediaNew";
        else if (Build.VERSION.SDK_INT >= 33) alias = "media33";
        else alias = "legacy";
        // Android 14+: asking again while access is "limited" lets the person add more photos.
        if (Build.VERSION.SDK_INT < 34 && "granted".equals(accessState())) {
            call.resolve(statusObject());
            return;
        }
        requestPermissionForAliases(new String[] { alias }, call, "accessCallback");
    }

    @PermissionCallback
    private void accessCallback(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("settings unavailable", e);
        }
    }

    // ---------- listing ----------

    private static String typeSelection(String type) {
        if ("image".equals(type)) return COL_TYPE + "=" + MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE;
        if ("video".equals(type)) return COL_TYPE + "=" + MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO;
        return COL_TYPE + " IN (" + MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE + "," + MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO + ")";
    }

    private Cursor runQuery(String[] projection, String selection, String[] args, int limit, int offset) {
        ContentResolver cr = getContext().getContentResolver();
        Uri uri = MediaStore.Files.getContentUri("external");
        if (limit <= 0) return cr.query(uri, projection, selection, args, SORT);
        if (Build.VERSION.SDK_INT >= 30) {
            Bundle b = new Bundle();
            b.putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection);
            b.putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, args);
            b.putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, SORT);
            b.putInt(ContentResolver.QUERY_ARG_LIMIT, limit);
            b.putInt(ContentResolver.QUERY_ARG_OFFSET, offset);
            return cr.query(uri, projection, b, null);
        }
        return cr.query(uri, projection, selection, args, SORT + " LIMIT " + limit + " OFFSET " + offset);
    }

    private static class Album {
        String id;
        String name;
        int count;
        long coverId;
        String coverType;
    }

    @PluginMethod
    public void albums(PluginCall call) {
        String type = call.getString("type", "all");
        if (!"granted".equals(accessState()) && !"limited".equals(accessState())) {
            call.reject("no access");
            return;
        }
        Cursor c = null;
        try {
            String[] projection = { COL_ID, COL_TYPE, COL_BUCKET, COL_BUCKET_NAME };
            c = runQuery(projection, typeSelection(type), null, 0, 0);
            Map<String, Album> byId = new HashMap<>();
            List<Album> ordered = new ArrayList<>();
            int total = 0;
            if (c != null) {
                int iId = c.getColumnIndexOrThrow(COL_ID);
                int iType = c.getColumnIndexOrThrow(COL_TYPE);
                int iBucket = c.getColumnIndexOrThrow(COL_BUCKET);
                int iName = c.getColumnIndexOrThrow(COL_BUCKET_NAME);
                while (c.moveToNext()) {
                    total++;
                    String bid = c.getString(iBucket);
                    if (bid == null) bid = "0";
                    Album a = byId.get(bid);
                    if (a == null) {
                        a = new Album();
                        a.id = bid;
                        a.name = c.getString(iName);
                        a.coverId = c.getLong(iId);
                        a.coverType = c.getInt(iType) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO ? "video" : "image";
                        byId.put(bid, a);
                        ordered.add(a);
                    }
                    a.count++;
                }
            }
            JSArray arr = new JSArray();
            for (Album a : ordered) {
                JSObject o = new JSObject();
                o.put("id", a.id);
                o.put("name", a.name == null ? "" : a.name);
                o.put("count", a.count);
                o.put("coverId", String.valueOf(a.coverId));
                o.put("coverType", a.coverType);
                arr.put(o);
            }
            JSObject r = new JSObject();
            r.put("albums", arr);
            r.put("total", total);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("albums failed: " + e.getMessage(), e);
        } finally {
            if (c != null) c.close();
        }
    }

    @PluginMethod
    public void list(PluginCall call) {
        String type = call.getString("type", "all");
        String bucket = call.getString("bucketId", "");
        int limit = call.getInt("limit", 90);
        int offset = call.getInt("offset", 0);
        if (limit < 1) limit = 90;
        if (limit > 300) limit = 300;
        if (offset < 0) offset = 0;
        if (!"granted".equals(accessState()) && !"limited".equals(accessState())) {
            call.reject("no access");
            return;
        }
        String selection = typeSelection(type);
        String[] args = null;
        if (bucket != null && !bucket.isEmpty()) {
            selection = "(" + selection + ") AND " + COL_BUCKET + "=?";
            args = new String[] { bucket };
        }
        Cursor c = null;
        try {
            try {
                String[] full = { COL_ID, COL_TYPE, COL_MIME, COL_NAME, COL_ADDED, COL_SIZE, COL_W, COL_H, COL_DUR };
                c = runQuery(full, selection, args, limit, offset);
            } catch (Exception first) {
                // Some older devices have no width/height/duration columns in the Files table.
                String[] basic = { COL_ID, COL_TYPE, COL_MIME, COL_NAME, COL_ADDED, COL_SIZE };
                c = runQuery(basic, selection, args, limit, offset);
            }
            JSArray items = new JSArray();
            int n = 0;
            if (c != null) {
                int iId = c.getColumnIndexOrThrow(COL_ID);
                int iType = c.getColumnIndexOrThrow(COL_TYPE);
                int iMime = c.getColumnIndexOrThrow(COL_MIME);
                int iName = c.getColumnIndexOrThrow(COL_NAME);
                int iAdded = c.getColumnIndexOrThrow(COL_ADDED);
                int iSize = c.getColumnIndexOrThrow(COL_SIZE);
                int iW = c.getColumnIndex(COL_W);
                int iH = c.getColumnIndex(COL_H);
                int iDur = c.getColumnIndex(COL_DUR);
                while (c.moveToNext()) {
                    n++;
                    boolean video = c.getInt(iType) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO;
                    JSObject o = new JSObject();
                    o.put("id", String.valueOf(c.getLong(iId)));
                    o.put("type", video ? "video" : "image");
                    o.put("mime", c.getString(iMime));
                    o.put("name", c.getString(iName));
                    o.put("added", c.getLong(iAdded));
                    o.put("size", c.getLong(iSize));
                    if (iW >= 0) o.put("w", c.getInt(iW));
                    if (iH >= 0) o.put("h", c.getInt(iH));
                    if (video && iDur >= 0) o.put("dur", c.getLong(iDur));
                    items.put(o);
                }
            }
            JSObject r = new JSObject();
            r.put("items", items);
            r.put("hasMore", n >= limit);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("list failed: " + e.getMessage(), e);
        } finally {
            if (c != null) c.close();
        }
    }

    // ---------- thumbnails ----------

    private Uri itemUri(String id, boolean video) {
        long numeric = Long.parseLong(id);
        Uri base = video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        return ContentUris.withAppendedId(base, numeric);
    }

    @PluginMethod
    public void thumb(PluginCall call) {
        String id = call.getString("id");
        boolean video = "video".equals(call.getString("type", "image"));
        int size = call.getInt("size", 256);
        if (size < 64) size = 64;
        if (size > 600) size = 600;
        if (id == null) {
            call.reject("missing id");
            return;
        }
        try {
            ContentResolver cr = getContext().getContentResolver();
            long numeric = Long.parseLong(id);
            Bitmap bmp;
            if (Build.VERSION.SDK_INT >= 29) {
                bmp = cr.loadThumbnail(itemUri(id, video), new Size(size, size), null);
            } else if (video) {
                bmp = MediaStore.Video.Thumbnails.getThumbnail(cr, numeric, MediaStore.Video.Thumbnails.MINI_KIND, null);
            } else {
                bmp = MediaStore.Images.Thumbnails.getThumbnail(cr, numeric, MediaStore.Images.Thumbnails.MINI_KIND, null);
            }
            if (bmp == null) {
                call.reject("no thumbnail");
                return;
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 72, out);
            JSObject r = new JSObject();
            r.put("data", "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("thumb failed: " + e.getMessage(), e);
        }
    }

    // ---------- reading the chosen file ----------

    private File cacheDir() {
        File dir = new File(getContext().getCacheDir(), "gallery");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private static String safeName(String name, boolean video) {
        String n = name == null ? "" : name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (n.isEmpty()) n = video ? "video.mp4" : "photo.jpg";
        if (n.length() > 80) n = n.substring(n.length() - 80);
        return n;
    }

    @PluginMethod
    public void copyToCache(PluginCall call) {
        String id = call.getString("id");
        boolean video = "video".equals(call.getString("type", "image"));
        if (id == null) {
            call.reject("missing id");
            return;
        }
        InputStream in = null;
        OutputStream out = null;
        try {
            ContentResolver cr = getContext().getContentResolver();
            Uri uri = itemUri(id, video);
            String name = null;
            Cursor c = cr.query(uri, new String[] { COL_NAME }, null, null, null);
            if (c != null) {
                try {
                    if (c.moveToFirst()) name = c.getString(0);
                } finally {
                    c.close();
                }
            }
            String mime = cr.getType(uri);
            File file = new File(cacheDir(), System.currentTimeMillis() + "_" + safeName(name, video));
            in = cr.openInputStream(uri);
            if (in == null) {
                call.reject("cannot open file");
                return;
            }
            out = new FileOutputStream(file);
            byte[] buf = new byte[64 * 1024];
            int len;
            while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
            out.flush();
            JSObject r = new JSObject();
            r.put("path", file.getAbsolutePath());
            r.put("name", name == null ? file.getName() : name);
            r.put("mime", mime == null ? (video ? "video/mp4" : "image/jpeg") : mime);
            r.put("size", file.length());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("copy failed: " + e.getMessage(), e);
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) {}
            try { if (out != null) out.close(); } catch (Exception ignored) {}
        }
    }

    /** Removes copies older than an hour (they are only needed until the upload finishes). */
    @PluginMethod
    public void cleanup(PluginCall call) {
        int removed = 0;
        try {
            File[] files = cacheDir().listFiles();
            long cutoff = System.currentTimeMillis() - 60L * 60L * 1000L;
            if (files != null) {
                for (File f : files) {
                    if (f.isFile() && f.lastModified() < cutoff && f.delete()) removed++;
                }
            }
        } catch (Exception ignored) {}
        JSObject r = new JSObject();
        r.put("removed", removed);
        call.resolve(r);
    }
}
