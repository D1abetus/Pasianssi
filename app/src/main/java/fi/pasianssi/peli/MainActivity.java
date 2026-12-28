package fi.pasianssi.peli;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

/** Hosts the game, which lives in assets/. The app has no network permission. */
public class MainActivity extends Activity {
    private WebView web;
    private FrameLayout root;
    private SharedPreferences prefs;

    /** Offered to the page as window.Android: key-value storage and the colours of the system bars. */
    public class Bridge {
        @JavascriptInterface
        public void bars(final String table, final String tools, final boolean light) {
            final int top;
            final int bottom;
            try {
                top = Color.parseColor(table);
                bottom = Color.parseColor(tools);
            } catch (IllegalArgumentException e) {
                return;
            }
            prefs.edit().putInt("barTop", top).putInt("barBottom", bottom).putBoolean("barLight", light).apply();
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    paintBars(top, bottom, light);
                }
            });
        }

        @JavascriptInterface
        public String load(String key) {
            return prefs.getString(key, "");
        }

        @JavascriptInterface
        public void save(String key, String value) {
            if (value == null || value.isEmpty()) {
                prefs.edit().remove(key).apply();
            } else {
                prefs.edit().putString(key, value).apply();
            }
        }
    }

    @SuppressWarnings("deprecation") // the older calls are for Android 14 and earlier
    private void paintBars(int top, int bottom, boolean light) {
        root.setBackgroundColor(top);
        web.setBackgroundColor(top);
        getWindow().setStatusBarColor(top);
        getWindow().setNavigationBarColor(bottom);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (bars != null) {
                bars.setSystemBarsAppearance(light ? dark : 0, dark);
            }
        } else {
            root.setSystemUiVisibility(light
                    ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("solitaire", Context.MODE_PRIVATE);
        web = new WebView(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        web.setLongClickable(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setTextZoom(100); // card faces are sized to the screen, not to the text setting
        web.addJavascriptInterface(new Bridge(), "Android");

        root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 35) {
            // Android 15 and later draw apps edge to edge: keep clear of the bars and the camera.
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    Insets i = insets.getInsets(
                            WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        }
        setContentView(root);
        paintBars(prefs.getInt("barTop", 0xFF123F38), prefs.getInt("barBottom", 0xFF0C2F2A),
                prefs.getBoolean("barLight", false));
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack ? onBack() : false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
