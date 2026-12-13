package com.capacitorjs.plugins.pushnotifications;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class IncomingCallActivity extends Activity {
    private String callId, kind, callerId, rejectToken;
    private final ExecutorService network = Executors.newSingleThreadExecutor();

    private static final String REJECT_URL =
        "https://zjxpsjgqtfoianxafsue.supabase.co/functions/v1/reject-incoming-call";
    private static final String SUPABASE_KEY =
        "sb_publishable_gc1eKYFLfgbPBSeSYrBKQw_kJhsfywp";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON);
        getWindow().setStatusBarColor(0xff05070d);
        getWindow().setNavigationBarColor(0xff05070d);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN);
        setFinishOnTouchOutside(false);

        Intent source = getIntent();
        callId = source.getStringExtra("m17_incoming_call_id");
        kind = source.getStringExtra("m17_incoming_call_type");
        callerId = source.getStringExtra("m17_incoming_caller_id");
        rejectToken = source.getStringExtra("m17_incoming_reject_token");
        String title = source.getStringExtra("m17_incoming_title");
        String body = source.getStringExtra("m17_incoming_body");

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(dp(24), dp(36), dp(24), dp(32));
        GradientDrawable background = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0xff080d19, 0xff05070d, 0xff03050a});
        root.setBackground(background);

        TextView brand = label("M17", 22, 0xff28aaff, Typeface.BOLD);
        TextView incoming = label("مكالمة واردة", 16, 0xffa9b8ce, Typeface.NORMAL);
        brand.setLetterSpacing(0.18f);
        LinearLayout.LayoutParams brandLp = new LinearLayout.LayoutParams(-1, dp(34));
        brandLp.setMargins(0, 0, 0, dp(10));
        root.addView(brand, brandLp);
        root.addView(incoming);

        TextView avatar = label("☎", 48, 0xff55bdff, Typeface.BOLD);
        GradientDrawable avatarBg = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{0xff142b49, 0xff0b1425});
        avatarBg.setShape(GradientDrawable.OVAL);
        avatarBg.setStroke(dp(2), 0xff168eff);
        avatar.setBackground(avatarBg);
        avatar.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams avatarLp = new LinearLayout.LayoutParams(dp(112), dp(112));
        avatarLp.setMargins(0, dp(38), 0, dp(28));
        root.addView(avatar, avatarLp);

        root.addView(label(title == null || title.isEmpty() ? "مستخدم يتصل بك" : title,
            25, Color.WHITE, Typeface.BOLD));
        root.addView(label(body == null || body.isEmpty() ?
            ("video".equals(kind) ? "مكالمة فيديو" : "مكالمة صوتية") : body,
            14, 0xff91a4bf, Typeface.NORMAL));

        LinearLayout buttons = new LinearLayout(this);
        buttons.setGravity(Gravity.CENTER);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams buttonsLp = new LinearLayout.LayoutParams(-1, dp(60));
        buttonsLp.setMargins(0, dp(68), 0, 0);
        TextView reject = action("✕", 0xffe34d59);
        TextView answer = action("☎", 0xff168eff);
        LinearLayout.LayoutParams buttonLp = new LinearLayout.LayoutParams(dp(58), dp(58));
        buttonLp.setMargins(dp(34), 0, dp(34), 0);
        buttons.addView(reject, buttonLp);
        buttons.addView(answer, buttonLp);
        root.addView(buttons, buttonsLp);
        root.addView(label("رفض", 12, 0xffe58b93, Typeface.NORMAL));
        setContentView(root);

        reject.setOnClickListener(v -> rejectCall(reject));
        answer.setOnClickListener(v -> continueInApp("answer"));
    }

    private void rejectCall(TextView button) {
        if (callId == null || rejectToken == null || rejectToken.length() != 64) {
            Toast.makeText(this, "تعذر رفض المكالمة: انتهت صلاحية الإشعار", Toast.LENGTH_LONG).show();
            return;
        }
        button.setEnabled(false);
        network.execute(() -> {
            HttpURLConnection connection = null;
            boolean ok = false;
            try {
                connection = (HttpURLConnection) new URL(REJECT_URL).openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(10000);
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("apikey", SUPABASE_KEY);
                String payload = "{\"call_id\":\"" + callId + "\",\"reject_token\":\"" + rejectToken + "\"}";
                byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
                ok = connection.getResponseCode() >= 200 && connection.getResponseCode() < 300;
            } catch (Exception ignored) {
                ok = false;
            } finally {
                if (connection != null) connection.disconnect();
            }
            final boolean rejected = ok;
            runOnUiThread(() -> {
                if (rejected) {
                    android.app.NotificationManager manager =
                        (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                    if (manager != null) manager.cancel("m17_incoming_call", 17017);
                    // Explicitly return to the device home screen. The incoming-call
                    // UI is isolated in its own task so finishing it cannot reveal M17.
                    Intent home = new Intent(Intent.ACTION_MAIN);
                    home.addCategory(Intent.CATEGORY_HOME);
                    home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                    startActivity(home);
                    if (Build.VERSION.SDK_INT >= 21) finishAndRemoveTask();
                    else finish();
                } else {
                    button.setEnabled(true);
                    Toast.makeText(this, "ما قدرنا نرفض المكالمة. تحقق من الإنترنت وحاول مجدداً.", Toast.LENGTH_LONG).show();
                }
            });
        });
    }

    private TextView label(String value, int size, int color, int style) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setTypeface(Typeface.DEFAULT, style);
        view.setGravity(Gravity.CENTER);
        return view;
    }

    private TextView action(String value, int color) {
        TextView view = label(value, 25, Color.WHITE, Typeface.BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(color);
        bg.setStroke(dp(2), color == 0xff168eff ? 0xff67c5ff : 0xffff8992);
        view.setBackground(bg);
        return view;
    }

    private int dp(int value) {
        return (int)(value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private void continueInApp(String action) {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) { finish(); return; }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        launch.putExtra("m17_incoming_call_id", callId);
        launch.putExtra("m17_incoming_call_type", kind);
        launch.putExtra("m17_incoming_caller_id", callerId);
        launch.putExtra("m17_incoming_action", action);
        startActivity(launch);
        finish();
    }

    @Override protected void onDestroy() {
        network.shutdownNow();
        super.onDestroy();
    }
}