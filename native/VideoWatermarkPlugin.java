package com.m17.social;

import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;

import androidx.media3.common.MediaItem;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.effect.BitmapOverlay;
import androidx.media3.transformer.Effects;
import androidx.media3.effect.OverlayEffect;
import androidx.media3.effect.OverlaySettings;
import androidx.media3.transformer.Composition;
import androidx.media3.transformer.ExportException;
import androidx.media3.transformer.ExportResult;
import androidx.media3.transformer.Transformer;
import androidx.media3.transformer.EditedMediaItem;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import com.google.common.collect.ImmutableList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@UnstableApi
@CapacitorPlugin(name = "NexoraVideoDownload")
public class VideoWatermarkPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void downloadWithWatermark(PluginCall call) {
        String source = call.getString("url");
        if (source == null || !(source.startsWith("https://") || source.startsWith("http://"))) {
            call.reject("رابط الفيديو غير صالح");
            return;
        }
        worker.execute(() -> {
            File input = null;
            File output = null;
            try {
                input = download(source);
                output = new File(getContext().getCacheDir(), "nexora_mark_" + System.currentTimeMillis() + ".mp4");
                final File inFile = input;
                final File outFile = output;
                OverlaySettings settings = new OverlaySettings.Builder()
                    .setOverlayFrameAnchor(-1f, 0f)
                    .setBackgroundFrameAnchor(-0.90f, 0f)
                    .setAlphaScale(0.78f)
                    .build();
                BitmapOverlay overlay = BitmapOverlay.createStaticBitmapOverlay(makeWatermark(), settings);
                EditedMediaItem edited = new EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(inFile)))
                    .setEffects(new Effects(
                        ImmutableList.of(),
                        ImmutableList.of(new OverlayEffect(ImmutableList.of(overlay)))))
                    .build();
                getActivity().runOnUiThread(() -> {
                    try {
                        Transformer transformer = new Transformer.Builder(getContext())
                            .addListener(new Transformer.Listener() {
                                @Override
                                public void onCompleted(Composition composition, ExportResult result) {
                                    worker.execute(() -> {
                                        try {
                                            Uri saved = saveToGallery(outFile);
                                            JSObject response = new JSObject();
                                            response.put("uri", saved.toString());
                                            response.put("name", "NEXORA_" + System.currentTimeMillis() + ".mp4");
                                            call.resolve(response);
                                        } catch (Exception e) {
                                            call.reject("تعذّر حفظ الفيديو في الاستديو: " + e.getMessage(), e);
                                        } finally {
                                            inFile.delete();
                                            outFile.delete();
                                        }
                                    });
                                }

                                @Override
                                public void onError(Composition composition, ExportResult result, ExportException exception) {
                                    inFile.delete();
                                    outFile.delete();
                                    call.reject("تعذّر إضافة العلامة المائية إلى الفيديو: " + exception.getMessage(), exception);
                                }
                            }).build();
                        transformer.start(edited, outFile.getAbsolutePath());
                    } catch (Exception e) {
                        inFile.delete();
                        outFile.delete();
                        call.reject("تعذّر بدء معالجة الفيديو: " + e.getMessage(), e);
                    }
                });
            } catch (Exception e) {
                                call.reject("تعذّر حفظ الفيديو في الاستديو: " + e.getMessage(), e);
                            } finally {
                                inFile.delete();
                                outFile.delete();
                            }
                        }

                        @Override
                        public void onError(Composition composition, ExportResult result, ExportException exception) {
                            inFile.delete();
                            outFile.delete();
                            call.reject("تعذّر إضافة العلامة المائية إلى الفيديو: " + exception.getMessage(), exception);
                        }
                    }).build();
                getActivity().runOnUiThread(() -> transformer.start(edited, outFile.getAbsolutePath()));
            } catch (Exception e) {
                if (input != null) input.delete();
                if (output != null) output.delete();
                call.reject("فشل تنزيل الفيديو: " + e.getMessage(), e);
            }
        });
    }

    private File download(String address) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "NEXORA PRO Android");
        try {
            int status = c.getResponseCode();
            if (status < 200 || status >= 300) throw new Exception("HTTP " + status);
            File f = new File(getContext().getCacheDir(), "nexora_source_" + System.currentTimeMillis());
            try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
                byte[] buffer = new byte[64 * 1024];
                int n;
                while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
            }
            return f;
        } finally {
            c.disconnect();
        }
    }

    private Bitmap makeWatermark() {
        Bitmap bitmap = Bitmap.createBitmap(190, 46, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        paint.setTextSize(27f);
        paint.setColor(Color.rgb(65, 160, 255));
        paint.setShadowLayer(1.5f, 0.5f, 0.5f, Color.BLACK);
        canvas.drawText("N", 3f, 32f, paint);
        paint.setTextSize(17f);
        paint.setColor(Color.WHITE);
        paint.setAlpha(205);
        canvas.drawText("NEXORA", 29f, 29f, paint);
        paint.setColor(Color.rgb(65, 160, 255));
        canvas.drawText("PRO", 105f, 29f, paint);
        paint.setAlpha(255);
        paint.setColor(Color.rgb(245, 194, 66));
        paint.setTextSize(12f);
        canvas.drawText("♛", 5f, 11f, paint);
        return bitmap;
    }

    private Uri saveToGallery(File file) throws Exception {
        String name = "NEXORA_" + System.currentTimeMillis() + ".mp4";
        ContentValues values = new ContentValues();
        values.put(MediaStore.Video.Media.DISPLAY_NAME, name);
        values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
        if (Build.VERSION.SDK_INT >= 29) {
            values.put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/NEXORA PRO");
            values.put(MediaStore.Video.Media.IS_PENDING, 1);
        }
        Uri collection = Build.VERSION.SDK_INT >= 29
            ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            : MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
        Uri uri = getContext().getContentResolver().insert(collection, values);
        if (uri == null) throw new Exception("تعذّر إنشاء ملف في الاستديو");
        try (InputStream in = new java.io.FileInputStream(file);
             OutputStream out = getContext().getContentResolver().openOutputStream(uri)) {
            if (out == null) throw new Exception("تعذّر فتح ملف الاستديو");
            byte[] buffer = new byte[64 * 1024];
            int n;
            while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
            out.flush();
        } catch (Exception e) {
            getContext().getContentResolver().delete(uri, null, null);
            throw e;
        }
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues done = new ContentValues();
            done.put(MediaStore.Video.Media.IS_PENDING, 0);
            getContext().getContentResolver().update(uri, done, null, null);
        }
        return uri;
    }
}
