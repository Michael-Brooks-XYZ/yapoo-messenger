package com.yapoomessenger.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends AppCompatActivity {

    private static final String PREFS_NAME = "yapoo_native_prefs";
    private static final String KEY_SERVER_MODE = "server_mode";
    private static final String KEY_CUSTOM_URL = "custom_server_url";
    private static final String KEY_DEVELOPER_URL = "developer_server_url";
    private static final String DEFAULT_DEV_URL = "http://10.0.2.2:8080";
    private static final String CHANNEL_MESSAGES = "yapoo_messages";
    private static final String CHANNEL_CALLS = "yapoo_calls";
    private static final int REQ_MEDIA_PERMISSIONS = 2041;
    private static final int REQ_NOTIFICATION_PERMISSION = 2042;

    private WebView webView;
    private LinearLayout splashOverlay;
    private LinearLayout errorOverlay;
    private TextView errorDetailsText;
    private Button resetOfficialBtn;

    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebRtcPermission;
    private File pendingInstallApkFile;
    private boolean pageLoadedOnce = false;
    private boolean isDownloadingUpdate = false;
    private String pendingNotificationConvId = null;
    private boolean pendingNotificationWebcam = false;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) return;
                Uri[] uris = null;
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        uris = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            uris[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        uris = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(uris);
                filePathCallback = null;
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannels();
        requestNotificationPermissionIfNeeded();
        buildNativeLayout();
        configureWebView();
        setupBackNavigation();

        handleIncomingIntent(getIntent(), true);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent, false);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pendingInstallApkFile != null && pendingInstallApkFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                    || getPackageManager().canRequestPackageInstalls()) {
                File apk = pendingInstallApkFile;
                pendingInstallApkFile = null;
                launchApkInstaller(apk);
            }
        }
    }

    @Override
    protected void onDestroy() {
        executor.shutdownNow();
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    private void buildNativeLayout() {
        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        root.setBackgroundColor(Color.parseColor("#F6F5FB"));
        root.setFitsSystemWindows(true);

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        root.addView(webView);

        // Native Splash Overlay
        splashOverlay = new LinearLayout(this);
        splashOverlay.setOrientation(LinearLayout.VERTICAL);
        splashOverlay.setGravity(Gravity.CENTER);
        splashOverlay.setBackgroundColor(Color.parseColor("#F6F5FB"));
        splashOverlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_splash);
        int logoPx = dp(96);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(logoPx, logoPx);
        logoParams.bottomMargin = dp(16);
        logo.setLayoutParams(logoParams);
        splashOverlay.addView(logo);

        TextView brand = new TextView(this);
        brand.setText("YaPoo! Messenger");
        brand.setTextColor(Color.parseColor("#4B1F80"));
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams brandParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        brandParams.bottomMargin = dp(18);
        brand.setLayoutParams(brandParams);
        splashOverlay.addView(brand);

        ProgressBar spinner = new ProgressBar(this);
        splashOverlay.addView(spinner);
        root.addView(splashOverlay);

        // Native Connection Error / Custom Server Recovery Overlay
        errorOverlay = new LinearLayout(this);
        errorOverlay.setOrientation(LinearLayout.VERTICAL);
        errorOverlay.setGravity(Gravity.CENTER);
        errorOverlay.setPadding(dp(28), dp(28), dp(28), dp(28));
        errorOverlay.setBackgroundColor(Color.parseColor("#F6F5FB"));
        errorOverlay.setVisibility(View.GONE);
        errorOverlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        TextView errTitle = new TextView(this);
        errTitle.setText("Could Not Connect");
        errTitle.setTextColor(Color.parseColor("#3E1C66"));
        errTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        errTitle.setTypeface(Typeface.DEFAULT_BOLD);
        errTitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        titleParams.bottomMargin = dp(10);
        errTitle.setLayoutParams(titleParams);
        errorOverlay.addView(errTitle);

        errorDetailsText = new TextView(this);
        errorDetailsText.setText("Unable to reach the configured YaPoo! Messenger server.");
        errorDetailsText.setTextColor(Color.parseColor("#4A4458"));
        errorDetailsText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        errorDetailsText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams detailParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        detailParams.bottomMargin = dp(20);
        errorDetailsText.setLayoutParams(detailParams);
        errorOverlay.addView(errorDetailsText);

        Button retryBtn = new Button(this);
        retryBtn.setText("Try Again");
        retryBtn.setAllCaps(false);
        retryBtn.setBackgroundColor(Color.parseColor("#5B2D90"));
        retryBtn.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams btnParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        btnParams.bottomMargin = dp(10);
        retryBtn.setLayoutParams(btnParams);
        retryBtn.setOnClickListener(v -> {
            errorOverlay.setVisibility(View.GONE);
            splashOverlay.setVisibility(View.VISIBLE);
            webView.loadUrl(getActiveServerUrl());
        });
        errorOverlay.addView(retryBtn);

        resetOfficialBtn = new Button(this);
        resetOfficialBtn.setText("Reset to Official Server");
        resetOfficialBtn.setAllCaps(false);
        resetOfficialBtn.setBackgroundColor(Color.parseColor("#E6DFF4"));
        resetOfficialBtn.setTextColor(Color.parseColor("#3E1C66"));
        resetOfficialBtn.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        ));
        resetOfficialBtn.setOnClickListener(v -> resetServerToOfficialInternal());
        errorOverlay.addView(resetOfficialBtn);

        root.addView(errorOverlay);
        setContentView(root);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new YaPooBridge(), "YaPooAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                if ("mailto".equals(scheme) || "sms".equals(scheme) || "smsto".equals(scheme) || "tel".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                if ("yapoomessenger".equals(scheme)) {
                    handleAuthCallbackUri(uri);
                    return true;
                }
                // Keep active server origin (and Firebase auth frames) inside the native app
                String activeHost = safeHost(getActiveServerUrl());
                String reqHost = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                if (!TextUtils.isEmpty(activeHost) && activeHost.equalsIgnoreCase(reqHost)) {
                    return false;
                }
                // Open external links (such as GitHub releases or privacy pages) in system handler
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pageLoadedOnce = true;
                errorOverlay.setVisibility(View.GONE);
                if (splashOverlay.getVisibility() == View.VISIBLE) {
                    splashOverlay.animate()
                            .alpha(0f)
                            .setDuration(220)
                            .withEndAction(() -> {
                                splashOverlay.setVisibility(View.GONE);
                                splashOverlay.setAlpha(1f);
                            })
                            .start();
                }
                if (!TextUtils.isEmpty(pendingNotificationConvId)) {
                    String conv = pendingNotificationConvId;
                    boolean cam = pendingNotificationWebcam;
                    pendingNotificationConvId = null;
                    pendingNotificationWebcam = false;
                    dispatchNotificationOpenToJs(conv, cam);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    showConnectionError(error != null ? String.valueOf(error.getDescription()) : "Network error");
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> handleWebRtcPermissionRequest(request));
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;

                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                String[] acceptTypes = fileChooserParams != null ? fileChooserParams.getAcceptTypes() : null;
                if (acceptTypes != null && acceptTypes.length == 1 && !TextUtils.isEmpty(acceptTypes[0])) {
                    intent.setType(acceptTypes[0]);
                } else {
                    intent.setType("*/*");
                    if (acceptTypes != null && acceptTypes.length > 0) {
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes);
                    }
                }
                if (fileChooserParams != null && fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    fileChooserLauncher.launch(Intent.createChooser(intent, "Choose file"));
                } catch (Exception e) {
                    MainActivity.this.filePathCallback = null;
                    return false;
                }
                return true;
            }
        });
    }

    private void setupBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) {
                    moveTaskToBack(true);
                    return;
                }
                webView.evaluateJavascript(
                        "(function(){return window.__yapooHandleBack ? Boolean(window.__yapooHandleBack()) : false;})();",
                        value -> {
                            if ("true".equals(value)) {
                                return;
                            }
                            if (webView.canGoBack()) {
                                webView.goBack();
                            } else {
                                moveTaskToBack(true);
                            }
                        }
                );
            }
        });
    }

    private void handleIncomingIntent(Intent intent, boolean initialLaunch) {
        if (intent != null) {
            String notifConv = intent.getStringExtra("yapoo_chat_id");
            boolean notifWebcam = intent.getBooleanExtra("yapoo_open_webcam", false);
            if (!TextUtils.isEmpty(notifConv)) {
                if (pageLoadedOnce) {
                    dispatchNotificationOpenToJs(notifConv, notifWebcam);
                } else {
                    pendingNotificationConvId = notifConv;
                    pendingNotificationWebcam = notifWebcam;
                }
            }

            Uri data = intent.getData();
            if (data != null) {
                if ("yapoomessenger".equalsIgnoreCase(data.getScheme())) {
                    handleAuthCallbackUri(data);
                    return;
                }
                String invite = data.getQueryParameter("invite");
                if (!TextUtils.isEmpty(invite)) {
                    String target = getActiveServerUrl() + "/?invite=" + Uri.encode(invite);
                    webView.loadUrl(target);
                    return;
                }
            }
        }

        if (initialLaunch) {
            webView.loadUrl(getActiveServerUrl());
        }
    }

    private void handleAuthCallbackUri(Uri uri) {
        String fragment = uri.getFragment();
        if (TextUtils.isEmpty(fragment)) return;
        Uri fakeUri = Uri.parse("https://local/?" + fragment);
        String idToken = fakeUri.getQueryParameter("id_token");
        String accessToken = fakeUri.getQueryParameter("access_token");
        if (TextUtils.isEmpty(idToken) && TextUtils.isEmpty(accessToken)) return;

        String js = "if(window.__yapooCompleteAndroidSignIn){window.__yapooCompleteAndroidSignIn("
                + JSONObject.quote(idToken != null ? idToken : "") + ","
                + JSONObject.quote(accessToken != null ? accessToken : "") + ");}";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchNotificationOpenToJs(String convId, boolean openWebcam) {
        String js = "if(window.__yapooOpenChatFromNotification){window.__yapooOpenChatFromNotification("
                + JSONObject.quote(convId) + "," + (openWebcam ? "true" : "false") + ");}";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    private void handleWebRtcPermissionRequest(PermissionRequest request) {
        List<String> needed = new ArrayList<>();
        for (String res : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.CAMERA);
            }
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.RECORD_AUDIO);
            }
        }
        if (needed.isEmpty()) {
            request.grant(request.getResources());
        } else {
            pendingWebRtcPermission = request;
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), REQ_MEDIA_PERMISSIONS);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MEDIA_PERMISSIONS && pendingWebRtcPermission != null) {
            PermissionRequest req = pendingWebRtcPermission;
            pendingWebRtcPermission = null;
            List<String> granted = new ArrayList<>();
            for (String res : req.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                        && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    granted.add(res);
                } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                        && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    granted.add(res);
                } else if (!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                        && !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                    granted.add(res);
                }
            }
            if (!granted.isEmpty()) {
                req.grant(granted.toArray(new String[0]));
            } else {
                req.deny();
            }
        }
    }

    private void showConnectionError(String reason) {
        runOnUiThread(() -> {
            splashOverlay.setVisibility(View.GONE);
            String mode = getServerMode();
            String activeUrl = getActiveServerUrl();
            String extra = "official".equals(mode)
                    ? "Check your internet connection and try again."
                    : "You are connected to a " + mode + " server (" + activeUrl + "). If it is offline or misconfigured, tap Reset to Official Server below.";
            errorDetailsText.setText(extra + "\n\nDetails: " + reason);
            resetOfficialBtn.setVisibility("official".equals(mode) ? View.GONE : View.VISIBLE);
            errorOverlay.setVisibility(View.VISIBLE);
        });
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
    }

    private String getServerMode() {
        String mode = prefs().getString(KEY_SERVER_MODE, "official");
        if ("developer".equals(mode) || "custom".equals(mode)) {
            return mode;
        }
        return "official";
    }

    private String getCustomServerUrl() {
        return prefs().getString(KEY_CUSTOM_URL, "");
    }

    private String getDeveloperServerUrl() {
        String saved = prefs().getString(KEY_DEVELOPER_URL, DEFAULT_DEV_URL);
        return TextUtils.isEmpty(saved) ? DEFAULT_DEV_URL : saved;
    }

    private String getActiveServerUrl() {
        String mode = getServerMode();
        if ("developer".equals(mode)) {
            String dev = getDeveloperServerUrl();
            if (isValidHttpUrl(dev)) return dev;
        } else if ("custom".equals(mode)) {
            String custom = getCustomServerUrl();
            if (isValidHttpUrl(custom)) return custom;
        }
        return BuildConfig.OFFICIAL_APP_URL;
    }

    private void resetServerToOfficialInternal() {
        prefs().edit().putString(KEY_SERVER_MODE, "official").apply();
        runOnUiThread(() -> {
            errorOverlay.setVisibility(View.GONE);
            splashOverlay.setVisibility(View.VISIBLE);
            webView.loadUrl(BuildConfig.OFFICIAL_APP_URL);
        });
    }

    private boolean isValidHttpUrl(String raw) {
        if (TextUtils.isEmpty(raw)) return false;
        Uri uri = Uri.parse(raw.trim());
        String scheme = uri.getScheme();
        return ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
                && !TextUtils.isEmpty(uri.getHost());
    }

    private String safeHost(String raw) {
        try {
            Uri uri = Uri.parse(raw);
            return uri.getHost() != null ? uri.getHost() : "";
        } catch (Exception e) {
            return "";
        }
    }

    private void notifyUpdateProgress(String state, int percent, String message) {
        String js = "if(window.__yapooUpdateProgress){window.__yapooUpdateProgress("
                + JSONObject.quote(state) + ","
                + percent + ","
                + JSONObject.quote(message) + ");}";
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private boolean isTrustedUpdateUrl(String rawUrl) {
        if (TextUtils.isEmpty(rawUrl)) return false;
        String lower = rawUrl.trim().toLowerCase();
        String expectedPrefix = ("https://github.com/" + BuildConfig.GITHUB_REPO + "/releases/download/").toLowerCase();
        if (lower.startsWith(expectedPrefix)) return true;
        if (lower.startsWith("https://objects.githubusercontent.com/")) return true;
        String activeOrigin = getActiveServerUrl().toLowerCase();
        return lower.startsWith(activeOrigin + "/");
    }

    private void startApkDownloadAndInstall(String apkUrl, String versionName) {
        if (isDownloadingUpdate) return;
        if (!isTrustedUpdateUrl(apkUrl)) {
            notifyUpdateProgress("error", 0, "Update download link is not from the official GitHub repository.");
            return;
        }
        isDownloadingUpdate = true;
        notifyUpdateProgress("downloading", 2, "Connecting to GitHub for v" + versionName + "...");

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File updatesDir = new File(getCacheDir(), "updates");
                if (!updatesDir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    updatesDir.mkdirs();
                }
                File apkFile = new File(updatesDir, "yapoo-messenger-update.apk");

                String currentUrl = apkUrl;
                int redirects = 0;
                while (redirects < 6) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "YaPoo-Messenger-Android/" + BuildConfig.VERSION_NAME);
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (TextUtils.isEmpty(location)) {
                            throw new IllegalStateException("Redirect missing location");
                        }
                        currentUrl = location;
                        redirects++;
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        throw new IllegalStateException("Server returned HTTP " + code);
                    }
                    break;
                }

                if (conn == null) {
                    throw new IllegalStateException("Failed to open download connection");
                }

                long totalBytes = conn.getContentLengthLong();
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(apkFile)) {
                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int lastReported = -1;
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        if (totalBytes > 0) {
                            int pct = (int) Math.min(99, (downloaded * 100L) / totalBytes);
                            if (pct != lastReported && (pct % 4 == 0 || pct >= 98)) {
                                lastReported = pct;
                                notifyUpdateProgress("downloading", pct, "Downloading v" + versionName + " (" + pct + "%)...");
                            }
                        }
                    }
                    out.flush();
                }

                if (apkFile.length() < 50_000) {
                    throw new IllegalStateException("Downloaded update file appears incomplete.");
                }

                runOnUiThread(() -> {
                    isDownloadingUpdate = false;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                            && !getPackageManager().canRequestPackageInstalls()) {
                        pendingInstallApkFile = apkFile;
                        notifyUpdateProgress(
                                "permission_needed",
                                100,
                                "Allow YaPoo! Messenger to install updates, then return here to finish."
                        );
                        Intent permIntent = new Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName())
                        );
                        startActivity(permIntent);
                        return;
                    }
                    launchApkInstaller(apkFile);
                });
            } catch (Exception e) {
                isDownloadingUpdate = false;
                notifyUpdateProgress("error", 0, "Download failed: " + (e.getMessage() != null ? e.getMessage() : "network error"));
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    private void launchApkInstaller(File apkFile) {
        try {
            notifyUpdateProgress("installing", 100, "Opening Android installer...");
            Uri apkUri = FileProvider.getUriForFile(
                    this,
                    getPackageName() + ".fileprovider",
                    apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(installIntent);
        } catch (Exception e) {
            notifyUpdateProgress("error", 0, "Could not launch installer: " + e.getMessage());
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel msgChannel = new NotificationChannel(
                CHANNEL_MESSAGES,
                "Messages & Buzzes",
                NotificationManager.IMPORTANCE_HIGH
        );
        msgChannel.setDescription("Private messages and Buzz alerts");
        msgChannel.enableVibration(true);
        msgChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(msgChannel);

        NotificationChannel callChannel = new NotificationChannel(
                CHANNEL_CALLS,
                "Video Calls",
                NotificationManager.IMPORTANCE_HIGH
        );
        callChannel.setDescription("Incoming video chat alerts");
        callChannel.enableVibration(true);
        callChannel.setVibrationPattern(new long[]{0, 260, 120, 260, 120, 260});
        callChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(callChannel);
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_NOTIFICATION_PERMISSION
                );
            }
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
        ));
    }

    private class YaPooBridge {

        @JavascriptInterface
        public String getAppVersionName() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public int getAppVersionCode() {
            return BuildConfig.VERSION_CODE;
        }

        @JavascriptInterface
        public String getServerConfigJson() {
            try {
                JSONObject obj = new JSONObject();
                obj.put("mode", getServerMode());
                obj.put("officialUrl", BuildConfig.OFFICIAL_APP_URL);
                obj.put("developerUrl", getDeveloperServerUrl());
                obj.put("customUrl", getCustomServerUrl());
                obj.put("activeUrl", getActiveServerUrl());
                return obj.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public boolean setServerConfig(String mode, String customUrl, String developerUrl) {
            String normalizedMode = ("developer".equals(mode) || "custom".equals(mode)) ? mode : "official";
            String cleanCustom = customUrl != null ? customUrl.trim().replaceAll("/+$", "") : "";
            String cleanDev = developerUrl != null ? developerUrl.trim().replaceAll("/+$", "") : DEFAULT_DEV_URL;

            if ("custom".equals(normalizedMode) && !isValidHttpUrl(cleanCustom)) {
                return false;
            }
            if ("developer".equals(normalizedMode) && !isValidHttpUrl(cleanDev)) {
                return false;
            }

            prefs().edit()
                    .putString(KEY_SERVER_MODE, normalizedMode)
                    .putString(KEY_CUSTOM_URL, cleanCustom)
                    .putString(KEY_DEVELOPER_URL, TextUtils.isEmpty(cleanDev) ? DEFAULT_DEV_URL : cleanDev)
                    .apply();

            String nextUrl = getActiveServerUrl();
            runOnUiThread(() -> {
                errorOverlay.setVisibility(View.GONE);
                splashOverlay.setVisibility(View.VISIBLE);
                webView.loadUrl(nextUrl);
            });
            return true;
        }

        @JavascriptInterface
        public void resetToOfficialServer() {
            resetServerToOfficialInternal();
        }

        @JavascriptInterface
        public void startGoogleSignIn(String authPageUrl) {
            runOnUiThread(() -> {
                try {
                    CustomTabsIntent tabsIntent = new CustomTabsIntent.Builder()
                            .setShowTitle(false)
                            .build();
                    tabsIntent.launchUrl(MainActivity.this, Uri.parse(authPageUrl));
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(authPageUrl)));
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public boolean downloadAndInstallUpdate(String apkUrl, String versionName) {
            if (isDownloadingUpdate) return false;
            startApkDownloadAndInstall(apkUrl, versionName != null ? versionName : "latest");
            return true;
        }

        @JavascriptInterface
        public boolean canRequestPackageInstalls() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
            return getPackageManager().canRequestPackageInstalls();
        }

        @JavascriptInterface
        public void openInstallPermissionSettings() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                runOnUiThread(() -> {
                    Intent permIntent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName())
                    );
                    startActivity(permIntent);
                });
            }
        }

        @JavascriptInterface
        public void showNativeNotification(
                String title,
                String body,
                String conversationId,
                boolean isBuzz,
                boolean isWebcam
        ) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            Intent openIntent = new Intent(MainActivity.this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (!TextUtils.isEmpty(conversationId)) {
                openIntent.putExtra("yapoo_chat_id", conversationId);
                openIntent.putExtra("yapoo_open_webcam", isWebcam);
            }

            PendingIntent pendingIntent = PendingIntent.getActivity(
                    MainActivity.this,
                    (int) (System.currentTimeMillis() & 0xFFFF),
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            String channelId = isWebcam ? CHANNEL_CALLS : CHANNEL_MESSAGES;
            NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, channelId)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(!TextUtils.isEmpty(title) ? title : "YaPoo! Messenger")
                    .setContentText(!TextUtils.isEmpty(body) ? body : "New message")
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setAutoCancel(true)
                    .setContentIntent(pendingIntent);

            if (isBuzz || isWebcam) {
                builder.setVibrate(isWebcam
                        ? new long[]{0, 260, 120, 260, 120, 260}
                        : new long[]{0, 180, 70, 220, 70, 260});
            }

            int notifId = TextUtils.isEmpty(conversationId)
                    ? (int) (System.currentTimeMillis() & 0x7FFF)
                    : Math.abs(conversationId.hashCode());
            nm.notify(notifId, builder.build());
        }

        @JavascriptInterface
        public void vibratePattern(String patternCsv) {
            try {
                Vibrator vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (vibrator == null || !vibrator.hasVibrator()) return;
                String[] parts = patternCsv.split(",");
                long[] timings = new long[parts.length + 1];
                timings[0] = 0;
                for (int i = 0; i < parts.length; i++) {
                    timings[i + 1] = Math.max(0, Long.parseLong(parts[i].trim()));
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(timings, -1));
                } else {
                    //noinspection deprecation
                    vibrator.vibrate(timings, -1);
                }
            } catch (Exception ignored) {
            }
        }
    }
}
