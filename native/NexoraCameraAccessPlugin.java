package com.m17.social;

import android.Manifest;
import android.content.pm.PackageManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Requests Android runtime camera and microphone permissions before WebView getUserMedia. */
@CapacitorPlugin(
    name = "NexoraCameraAccess",
    permissions = {
        @Permission(alias = "camera", strings = {
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO
        })
    }
)
public class NexoraCameraAccessPlugin extends Plugin {
    private JSObject statusObject() {
        JSObject result = new JSObject();
        result.put("camera", ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED);
        result.put("audio", ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED);
        return result;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        JSObject current = statusObject();
        if (current.optBoolean("camera", false) && current.optBoolean("audio", false)) {
            call.resolve(current);
            return;
        }
        requestPermissionForAliases(new String[] { "camera" }, call, "accessCallback");
    }

    @PermissionCallback
    private void accessCallback(PluginCall call) {
        call.resolve(statusObject());
    }
}
