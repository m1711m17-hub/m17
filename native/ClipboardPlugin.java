package com.m17.social;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeClipboard")
public class ClipboardPlugin extends Plugin {
    @PluginMethod
    public void write(PluginCall call) {
        String value = call.getString("text", "");
        if (value == null || value.isEmpty()) {
            call.reject("empty text");
            return;
        }
        try {
            ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard == null) {
                call.reject("clipboard unavailable");
                return;
            }
            clipboard.setPrimaryClip(ClipData.newPlainText("NEXCHAT", value));
            call.resolve();
        } catch (Exception e) {
            call.reject("clipboard failed", e);
        }
    }
}