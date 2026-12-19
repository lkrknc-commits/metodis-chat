# PhoneIdentity (Capacitor Android eklentisi)

Uygulama tarafında `PhoneIdentity.getSimNumbers()` ve `PhoneIdentity.getPhoneNumberHint()` çağrılır
(`phone_verify.js` içinde `Capacitor.registerPlugin("PhoneIdentity")`).

## Kurulum (yeni APK gerekir)
1. `android/app/src/main/java/com/metodis/chat/phone/PhoneIdentityPlugin.java` dosyasını projeye kopyala.
2. `cap sync android` sonrası `android/app/src/main/java/com/metodis/chat/MainActivity.java` içine:
   ```java
   import com.metodis.chat.phone.PhoneIdentityPlugin;
   @Override public void onCreate(android.os.Bundle b) {
     super.onCreate(b);
     registerPlugin(PhoneIdentityPlugin.class);
   }
   ```
3. `android/app/build.gradle` → dependencies:
   ```gradle
   implementation 'com.google.android.gms:play-services-identity:18.0.1'
   ```
4. `android/app/src/main/AndroidManifest.xml` → izinler:
   ```xml
   <uses-permission android:name="android.permission.READ_PHONE_NUMBERS"/>
   <uses-permission android:name="android.permission.READ_PHONE_STATE"/>
   ```
5. `npx cap sync android` ve APK derle.

## Notlar
- SIM'den numara yalnız operatör izin veriyorsa gelir; gelmezse `phone_verify.js` otomatik
  olarak Phone Number Hint'e, o da olmazsa elle giriş ekranına düşer (elle giriş "manual" işaretlenir).
- İzin reddedilmişse eklenti boş liste döndürür, uygulama çökmez.
- Web'de bu eklenti yoktur; web'de QR + elle giriş yolu kullanılır.
