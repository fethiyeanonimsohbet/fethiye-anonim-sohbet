package com.fethiye.anonimsohbet;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    public static final String MESSAGE_CHANNEL_ID = "fethiye_new_messages";
    private static final String EXTRA_NOTIFICATION_CHAT_ID = "notification_chat_id";
    private static WeakReference<LocalNotificationsPlugin> localNotificationsPluginRef;
    private static WeakReference<AppLockPlugin> appLockPluginRef;

    private PermissionRequest pendingWebViewPermissionRequest;
    private List<String> pendingWebViewResources = new ArrayList<>();
    private PluginCall pendingNotificationPermissionCall;
    private String pendingLaunchChatId;

    private final ActivityResultLauncher<String[]> webViewPermissionLauncher =
        registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(),
            (Map<String, Boolean> results) -> {
                PermissionRequest request = pendingWebViewPermissionRequest;
                List<String> requestedResources = new ArrayList<>(pendingWebViewResources);
                pendingWebViewPermissionRequest = null;
                pendingWebViewResources.clear();

                if (request == null || isFinishing() || isDestroyed()) {
                    return;
                }

                List<String> approvedResources = new ArrayList<>();
                for (String resource : requestedResources) {
                    String androidPermission = mapWebViewResourceToPermission(resource);
                    if (androidPermission == null) {
                        continue;
                    }
                    boolean grantedInResult = results != null && Boolean.TRUE.equals(results.get(androidPermission));
                    boolean alreadyGranted =
                        ContextCompat.checkSelfPermission(this, androidPermission) ==
                        PackageManager.PERMISSION_GRANTED;
                    if (grantedInResult || alreadyGranted) {
                        approvedResources.add(resource);
                    }
                }

                try {
                    if (!approvedResources.isEmpty()) {
                        request.grant(approvedResources.toArray(new String[0]));
                    } else {
                        request.deny();
                    }
                } catch (IllegalStateException ignored) {
                    // WebView permission request may already be canceled or detached
                }
            }
        );

    private final ActivityResultLauncher<String[]> mediaPermissionLauncher =
        registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(),
            results -> {
                // Prepared runtime permission callback for Android gallery/media access
            }
        );

    private final ActivityResultLauncher<String> notificationPermissionLauncher =
        registerForActivityResult(
            new ActivityResultContracts.RequestPermission(),
            isGranted -> {
                PluginCall call = pendingNotificationPermissionCall;
                pendingNotificationPermissionCall = null;
                if (call != null) {
                    JSObject result = new JSObject();
                    result.put("granted", Boolean.TRUE.equals(isGranted) || hasNotificationPermission());
                    call.resolve(result);
                }
            }
        );

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenSecurityPlugin.class);
        registerPlugin(LocalNotificationsPlugin.class);
        registerPlugin(SecureCredentialsPlugin.class);
        registerPlugin(AppLockPlugin.class);
        super.onCreate(savedInstanceState);
        ensureMessageNotificationChannel();
        captureLaunchChatId(getIntent());

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    if (request == null) {
                        return;
                    }
                    runOnUiThread(() -> handleWebViewPermissionRequest(request));
                }

                @Override
                public void onPermissionRequestCanceled(PermissionRequest request) {
                    if (pendingWebViewPermissionRequest == request) {
                        pendingWebViewPermissionRequest = null;
                        pendingWebViewResources.clear();
                    }
                    super.onPermissionRequestCanceled(request);
                }
            });
        }
    }

    private String mapWebViewResourceToPermission(String resource) {
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
            return Manifest.permission.RECORD_AUDIO;
        }
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
            return Manifest.permission.CAMERA;
        }
        return null;
    }

    private void handleWebViewPermissionRequest(final PermissionRequest request) {
        if (isFinishing() || isDestroyed()) {
            return;
        }

        List<String> validResources = new ArrayList<>();
        List<String> missingPermissions = new ArrayList<>();

        String[] resources = request.getResources();
        if (resources != null) {
            for (String resource : resources) {
                String androidPermission = mapWebViewResourceToPermission(resource);
                if (androidPermission == null) {
                    continue;
                }
                validResources.add(resource);
                if (
                    ContextCompat.checkSelfPermission(this, androidPermission) !=
                    PackageManager.PERMISSION_GRANTED &&
                    !missingPermissions.contains(androidPermission)
                ) {
                    missingPermissions.add(androidPermission);
                }
            }
        }

        if (validResources.isEmpty()) {
            try {
                request.deny();
            } catch (IllegalStateException ignored) {
                // Ignore if request was already canceled
            }
            return;
        }

        if (missingPermissions.isEmpty()) {
            try {
                request.grant(validResources.toArray(new String[0]));
            } catch (IllegalStateException ignored) {
                // Ignore if request was already canceled
            }
            return;
        }

        if (pendingWebViewPermissionRequest != null) {
            try {
                pendingWebViewPermissionRequest.deny();
            } catch (IllegalStateException ignored) {
                // Ignore stale request
            }
        }
        pendingWebViewPermissionRequest = request;
        pendingWebViewResources = validResources;
        webViewPermissionLauncher.launch(missingPermissions.toArray(new String[0]));
    }

    public boolean hasMediaReadPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            return (
                ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) ==
                PackageManager.PERMISSION_GRANTED ||
                ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) ==
                PackageManager.PERMISSION_GRANTED
            );
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return (
                ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) ==
                PackageManager.PERMISSION_GRANTED
            );
        }
        return (
            ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    public void requestMediaReadPermissionIfNeeded() {
        if (hasMediaReadPermission()) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            mediaPermissionLauncher.launch(
                new String[] {
                    Manifest.permission.READ_MEDIA_IMAGES,
                    Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
                }
            );
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            mediaPermissionLauncher.launch(new String[] { Manifest.permission.READ_MEDIA_IMAGES });
        } else {
            mediaPermissionLauncher.launch(new String[] { Manifest.permission.READ_EXTERNAL_STORAGE });
        }
    }

    public boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return (
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            );
        }
        return true;
    }

    public void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission()) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
        }
    }

    public void requestNotificationPermissionWithCallback(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission()) {
            if (pendingNotificationPermissionCall != null) {
                JSObject fallback = new JSObject();
                fallback.put("granted", false);
                pendingNotificationPermissionCall.resolve(fallback);
            }
            pendingNotificationPermissionCall = call;
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
        } else {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
        }
    }

    private void captureLaunchChatId(Intent intent) {
        if (intent == null) {
            return;
        }
        String chatId = intent.getStringExtra(EXTRA_NOTIFICATION_CHAT_ID);
        if (chatId != null && !chatId.isEmpty()) {
            pendingLaunchChatId = chatId;
            intent.removeExtra(EXTRA_NOTIFICATION_CHAT_ID);
            return;
        }
        String fcmChatId = intent.getStringExtra("chatId");
        if (fcmChatId != null && !fcmChatId.isEmpty()) {
            pendingLaunchChatId = fcmChatId;
            intent.removeExtra("chatId");
        }
    }

    public String consumePendingLaunchChatId() {
        String chatId = pendingLaunchChatId;
        pendingLaunchChatId = null;
        return chatId;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent == null) {
            return;
        }
        String chatId = intent.getStringExtra(EXTRA_NOTIFICATION_CHAT_ID);
        if (chatId == null || chatId.isEmpty()) {
            chatId = intent.getStringExtra("chatId");
            if (chatId != null && !chatId.isEmpty()) {
                intent.removeExtra("chatId");
            }
        } else {
            intent.removeExtra(EXTRA_NOTIFICATION_CHAT_ID);
        }
        if (chatId != null && !chatId.isEmpty()) {
            LocalNotificationsPlugin plugin =
                localNotificationsPluginRef != null ? localNotificationsPluginRef.get() : null;
            if (plugin != null && plugin.hasTapListeners()) {
                plugin.emitNotificationTapped(chatId);
            } else {
                pendingLaunchChatId = chatId;
            }
        }
    }

    public void ensureMessageNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager notificationManager =
                (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager == null) {
                return;
            }
            // Kanal zaten oluşturulduysa Android'in ses/titreşim kanal ayarlarını sıfırlama
            if (notificationManager.getNotificationChannel(MESSAGE_CHANNEL_ID) != null) {
                return;
            }
            NotificationChannel channel = new NotificationChannel(
                MESSAGE_CHANNEL_ID,
                "Yeni Mesajlar",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Gelen anonim sohbet mesajları için bildirimler");
            Uri defaultSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            channel.setSound(defaultSoundUri, audioAttributes);
            channel.enableVibration(true);
            notificationManager.createNotificationChannel(channel);
        }
    }

    public boolean showNewMessageNotification(String chatId, String title, String body) {
        if (!hasNotificationPermission()) {
            return false;
        }
        ensureMessageNotificationChannel();

        Intent openChatIntent = new Intent(this, MainActivity.class);
        openChatIntent.setAction("com.fethiye.anonimsohbet.OPEN_CHAT_" + chatId);
        openChatIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openChatIntent.putExtra(EXTRA_NOTIFICATION_CHAT_ID, chatId);

        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            chatId.hashCode(),
            openChatIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        int smallIcon = getApplicationInfo().icon != 0
            ? getApplicationInfo().icon
            : R.mipmap.ic_launcher;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, MESSAGE_CHANNEL_ID)
            .setSmallIcon(smallIcon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pendingIntent);

        // Android 7.x cihazlarda sistemin varsayılan bildirim sesini ve titreşimini kullan
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            Uri defaultSoundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            builder.setSound(defaultSoundUri);
            builder.setDefaults(NotificationCompat.DEFAULT_VIBRATE | NotificationCompat.DEFAULT_LIGHTS);
        }

        try {
            NotificationManagerCompat.from(this).notify(chatId.hashCode(), builder.build());
            return true;
        } catch (SecurityException ex) {
            return false;
        }
    }

    public void cancelChatNotification(String chatId) {
        if (chatId == null || chatId.isEmpty()) {
            return;
        }
        NotificationManagerCompat manager = NotificationManagerCompat.from(this);
        manager.cancel(chatId.hashCode());
        manager.cancel(chatId, 0);
    }

    @Override
    public void onStop() {
        super.onStop();
        if (!isChangingConfigurations()) {
            AppLockPlugin plugin = appLockPluginRef != null ? appLockPluginRef.get() : null;
            if (plugin != null) {
                plugin.emitAppBackgrounded();
            }
        }
    }

    @Override
    public void onDestroy() {
        pendingWebViewPermissionRequest = null;
        pendingWebViewResources.clear();
        pendingNotificationPermissionCall = null;
        super.onDestroy();
    }

    @CapacitorPlugin(name = "ScreenSecurity")
    public static class ScreenSecurityPlugin extends Plugin {
        @PluginMethod
        public void setSecure(PluginCall call) {
            final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            if (getActivity() == null) {
                call.reject("Activity unavailable");
                return;
            }
            getActivity().runOnUiThread(() -> {
                try {
                    Window window = getActivity().getWindow();
                    if (window != null) {
                        if (enabled) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                        }
                    }
                    call.resolve();
                } catch (Exception ex) {
                    call.reject("Failed to update screen security flag", ex);
                }
            });
        }
    }

    @CapacitorPlugin(name = "LocalNotifications")
    public static class LocalNotificationsPlugin extends Plugin {
        @Override
        public void load() {
            super.load();
            localNotificationsPluginRef = new WeakReference<>(this);
        }

        public boolean hasTapListeners() {
            return hasListeners("notificationTapped");
        }

        public void emitNotificationTapped(String chatId) {
            JSObject data = new JSObject();
            data.put("chatId", chatId);
            notifyListeners("notificationTapped", data);
        }

        @PluginMethod
        public void ensureChannel(PluginCall call) {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).ensureMessageNotificationChannel();
            }
            call.resolve();
        }

        @PluginMethod
        public void checkPermission(PluginCall call) {
            boolean granted = true;
            if (getActivity() instanceof MainActivity) {
                granted = ((MainActivity) getActivity()).hasNotificationPermission();
            }
            JSObject result = new JSObject();
            result.put("granted", granted);
            call.resolve(result);
        }

        @PluginMethod
        public void requestPermission(PluginCall call) {
            if (!(getActivity() instanceof MainActivity)) {
                JSObject result = new JSObject();
                result.put("granted", false);
                call.resolve(result);
                return;
            }
            MainActivity activity = (MainActivity) getActivity();
            if (activity.hasNotificationPermission()) {
                JSObject result = new JSObject();
                result.put("granted", true);
                call.resolve(result);
                return;
            }
            activity.runOnUiThread(() -> activity.requestNotificationPermissionWithCallback(call));
        }

        @PluginMethod
        public void showMessageNotification(PluginCall call) {
            String chatId = call.getString("chatId", "");
            String title = call.getString("title", "Yeni Mesaj");
            String body = call.getString("body", "Yeni bir mesajınız var");
            if (chatId == null || chatId.isEmpty() || !(getActivity() instanceof MainActivity)) {
                JSObject result = new JSObject();
                result.put("shown", false);
                call.resolve(result);
                return;
            }
            MainActivity activity = (MainActivity) getActivity();
            activity.runOnUiThread(() -> {
                boolean shown = activity.showNewMessageNotification(chatId, title, body);
                JSObject result = new JSObject();
                result.put("shown", shown);
                call.resolve(result);
            });
        }

        @PluginMethod
        public void cancelChatNotification(PluginCall call) {
            String chatId = call.getString("chatId", "");
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).cancelChatNotification(chatId);
            }
            call.resolve();
        }

        @PluginMethod
        public void consumePendingChatOpen(PluginCall call) {
            String chatId = null;
            if (getActivity() instanceof MainActivity) {
                chatId = ((MainActivity) getActivity()).consumePendingLaunchChatId();
            }
            JSObject result = new JSObject();
            result.put("chatId", chatId);
            call.resolve(result);
        }
    }

    @CapacitorPlugin(name = "SecureCredentials")
    public static class SecureCredentialsPlugin extends Plugin {
        private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
        private static final String KEY_ALIAS = "fethiye_remember_me_aes_key";
        private static final String AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding";
        private static final String PREFS_NAME = "fethiye_secure_credentials";
        private static final String PREF_CIPHERTEXT = "enc_ciphertext";
        private static final String PREF_IV = "enc_iv";
        private static final int GCM_TAG_LENGTH_BITS = 128;

        private SharedPreferences getPrefs() {
            return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        }

        private SecretKey getOrCreateSecretKey() throws Exception {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);

            if (keyStore.containsAlias(KEY_ALIAS)) {
                KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
                if (entry instanceof KeyStore.SecretKeyEntry) {
                    return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
                }
            }

            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build();
            keyGenerator.init(spec);
            return keyGenerator.generateKey();
        }

        private SecretKey getExistingSecretKey() throws Exception {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);
            if (!keyStore.containsAlias(KEY_ALIAS)) {
                return null;
            }
            KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
            return null;
        }

        private void deleteStoredDataAndKey() {
            try {
                getPrefs().edit().clear().commit();
            } catch (Exception ignored) {
                // ignore preference cleanup failure
            }
            try {
                KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
                keyStore.load(null);
                if (keyStore.containsAlias(KEY_ALIAS)) {
                    keyStore.deleteEntry(KEY_ALIAS);
                }
            } catch (Exception ignored) {
                // ignore keystore cleanup failure
            }
        }

        @PluginMethod
        public synchronized void saveCredentials(PluginCall call) {
            String email = call.getString("email", "");
            String password = call.getString("password", "");
            if (email == null || email.trim().isEmpty() || password == null || password.isEmpty()) {
                JSObject result = new JSObject();
                result.put("saved", false);
                call.resolve(result);
                return;
            }

            try {
                JSONObject payload = new JSONObject();
                payload.put("email", email.trim());
                payload.put("password", password);
                byte[] plainBytes = payload.toString().getBytes(StandardCharsets.UTF_8);

                SecretKey secretKey = getOrCreateSecretKey();
                Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
                cipher.init(Cipher.ENCRYPT_MODE, secretKey);
                byte[] iv = cipher.getIV();
                byte[] encryptedBytes = cipher.doFinal(plainBytes);

                boolean committed = getPrefs()
                    .edit()
                    .putString(PREF_CIPHERTEXT, Base64.encodeToString(encryptedBytes, Base64.NO_WRAP))
                    .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                    .commit();

                JSObject result = new JSObject();
                result.put("saved", committed);
                call.resolve(result);
            } catch (Exception ex) {
                deleteStoredDataAndKey();
                call.reject("Kimlik bilgileri şifrelenerek kaydedilemedi", ex);
            }
        }

        @PluginMethod
        public synchronized void getCredentials(PluginCall call) {
            JSObject emptyResult = new JSObject();
            emptyResult.put("hasCredentials", false);

            try {
                SharedPreferences prefs = getPrefs();
                String cipherTextB64 = prefs.getString(PREF_CIPHERTEXT, null);
                String ivB64 = prefs.getString(PREF_IV, null);
                if (cipherTextB64 == null || ivB64 == null) {
                    call.resolve(emptyResult);
                    return;
                }

                SecretKey secretKey = getExistingSecretKey();
                if (secretKey == null) {
                    deleteStoredDataAndKey();
                    call.resolve(emptyResult);
                    return;
                }

                byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
                byte[] encryptedBytes = Base64.decode(cipherTextB64, Base64.NO_WRAP);

                Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
                cipher.init(Cipher.DECRYPT_MODE, secretKey, new GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv));
                byte[] decryptedBytes = cipher.doFinal(encryptedBytes);

                JSONObject payload = new JSONObject(new String(decryptedBytes, StandardCharsets.UTF_8));
                String email = payload.optString("email", "");
                String password = payload.optString("password", "");
                if (email.isEmpty() || password.isEmpty()) {
                    deleteStoredDataAndKey();
                    call.resolve(emptyResult);
                    return;
                }

                JSObject result = new JSObject();
                result.put("hasCredentials", true);
                result.put("email", email);
                result.put("password", password);
                call.resolve(result);
            } catch (Exception ex) {
                deleteStoredDataAndKey();
                call.resolve(emptyResult);
            }
        }

        @PluginMethod
        public synchronized void clearCredentials(PluginCall call) {
            deleteStoredDataAndKey();
            JSObject result = new JSObject();
            result.put("cleared", true);
            call.resolve(result);
        }
    }

    @CapacitorPlugin(name = "AppLock")
    public static class AppLockPlugin extends Plugin {
        private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
        private static final String KEY_ALIAS = "fethiye_app_lock_aes_key";
        private static final String AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding";
        private static final String PREFS_NAME = "fethiye_app_lock_store";
        private static final int GCM_TAG_LENGTH_BITS = 128;

        @Override
        public void load() {
            super.load();
            appLockPluginRef = new WeakReference<>(this);
        }

        public void emitAppBackgrounded() {
            if (hasListeners("appBackgrounded")) {
                notifyListeners("appBackgrounded", new JSObject());
            }
        }

        private SharedPreferences getPrefs() {
            return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        }

        private String buildUidKeyPrefix(String uid) {
            String safeUid = Base64.encodeToString(
                uid.trim().getBytes(StandardCharsets.UTF_8),
                Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING
            );
            return "lock_v1_" + safeUid;
        }

        private SecretKey getOrCreateSecretKey() throws Exception {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);

            if (keyStore.containsAlias(KEY_ALIAS)) {
                KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
                if (entry instanceof KeyStore.SecretKeyEntry) {
                    return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
                }
            }

            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build();
            keyGenerator.init(spec);
            return keyGenerator.generateKey();
        }

        private SecretKey getExistingSecretKey() throws Exception {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);
            if (!keyStore.containsAlias(KEY_ALIAS)) {
                return null;
            }
            KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
            return null;
        }

        @PluginMethod
        public synchronized void saveLockState(PluginCall call) {
            String uid = call.getString("uid", "");
            String payloadJson = call.getString("payloadJson", "");
            if (uid == null || uid.trim().isEmpty() || payloadJson == null || payloadJson.isEmpty()) {
                JSObject result = new JSObject();
                result.put("saved", false);
                call.resolve(result);
                return;
            }

            try {
                byte[] plainBytes = payloadJson.getBytes(StandardCharsets.UTF_8);
                SecretKey secretKey = getOrCreateSecretKey();
                Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
                cipher.init(Cipher.ENCRYPT_MODE, secretKey);
                byte[] iv = cipher.getIV();
                byte[] encryptedBytes = cipher.doFinal(plainBytes);

                String prefix = buildUidKeyPrefix(uid);
                boolean committed = getPrefs()
                    .edit()
                    .putString(prefix + "_ct", Base64.encodeToString(encryptedBytes, Base64.NO_WRAP))
                    .putString(prefix + "_iv", Base64.encodeToString(iv, Base64.NO_WRAP))
                    .commit();

                JSObject result = new JSObject();
                result.put("saved", committed);
                call.resolve(result);
            } catch (Exception ex) {
                call.reject("Uygulama kilidi verisi şifrelenerek kaydedilemedi", ex);
            }
        }

        @PluginMethod
        public synchronized void getLockState(PluginCall call) {
            JSObject emptyResult = new JSObject();
            emptyResult.put("found", false);

            String uid = call.getString("uid", "");
            if (uid == null || uid.trim().isEmpty()) {
                call.resolve(emptyResult);
                return;
            }

            try {
                String prefix = buildUidKeyPrefix(uid);
                SharedPreferences prefs = getPrefs();
                String cipherTextB64 = prefs.getString(prefix + "_ct", null);
                String ivB64 = prefs.getString(prefix + "_iv", null);
                if (cipherTextB64 == null || ivB64 == null) {
                    call.resolve(emptyResult);
                    return;
                }

                SecretKey secretKey = getExistingSecretKey();
                if (secretKey == null) {
                    call.resolve(emptyResult);
                    return;
                }

                byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
                byte[] encryptedBytes = Base64.decode(cipherTextB64, Base64.NO_WRAP);

                Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
                cipher.init(Cipher.DECRYPT_MODE, secretKey, new GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv));
                byte[] decryptedBytes = cipher.doFinal(encryptedBytes);
                String payloadJson = new String(decryptedBytes, StandardCharsets.UTF_8);

                JSObject result = new JSObject();
                result.put("found", true);
                result.put("payloadJson", payloadJson);
                call.resolve(result);
            } catch (Exception ex) {
                call.resolve(emptyResult);
            }
        }

        @PluginMethod
        public synchronized void clearLockState(PluginCall call) {
            String uid = call.getString("uid", "");
            if (uid != null && !uid.trim().isEmpty()) {
                String prefix = buildUidKeyPrefix(uid);
                getPrefs()
                    .edit()
                    .remove(prefix + "_ct")
                    .remove(prefix + "_iv")
                    .commit();
            }
            JSObject result = new JSObject();
            result.put("cleared", true);
            call.resolve(result);
        }
    }
}
