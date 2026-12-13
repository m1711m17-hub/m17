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

public class IncomingCallActivity extends Activity {
    private String callId, kind, callerId;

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

        reject.setOnClickListener(v -> continueInApp("reject"));
        answer.setOnClickListener(v -> continueInApp("answer"));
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
}