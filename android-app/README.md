# Little Ear — Android APK Project

This directory wraps the offline **Little Ear** web app (`index.html`, `dsp.js`, `model_weights.js`, `classifier.js`, `i18n.js`, `app.js`, `styles.css`) into a standalone Android APK (`com.littleear.cryanalyzer`) for phones and tablets (`minSdk 24` / Android 7.0+, `targetSdk 34`).

## Included Native Android Features
- **Offline Secure WebView (`WebViewAssetLoader`)**: Serves `assets/www/` over `https://appassets.androidplatform.net/...` so live microphone `getUserMedia`, `AudioWorklet`, and `localStorage` work 100% offline.
- **Runtime Microphone Permission**: Requests `RECORD_AUDIO` on first mic tap and grants WebView audio capture automatically.
- **Audio File Picker**: Supports uploading `.wav`, `.mp3`, `.m4a`, `.ogg`, and `.webm` files from the phone/tablet.
- **Native Android Text-to-Speech (`or-IN` / `en-IN`)**: Bridges `🔊 Read aloud / ଶୁଣନ୍ତୁ` to Android's system TTS engine so Odia and English voice readout work even when WebView `speechSynthesis` is unavailable.
- **WAV Export to Downloads**: `⬇ Save WAV` writes recorded audio directly to the Android `Downloads` folder.

---

## How to Get the Installable `.apk` File

### Option A — Build in the Cloud via GitHub Actions (No Android Studio needed on your Mac)
1. Initialize git in `/Users/apple/.gemini/antigravity/scratch/little-ear` and push to a GitHub repository:
   ```sh
   cd /Users/apple/.gemini/antigravity/scratch/little-ear
   git init
   git add .
   git commit -m "Little Ear Android APK"
   git branch -M main
   git remote add origin <YOUR_GITHUB_REPO_URL>
   git push -u origin main
   ```
2. Open your repository on GitHub → click the **Actions** tab → click **Build Little Ear Android APK**.
3. Once it finishes (~2 minutes), scroll down to **Artifacts** and download **`LittleEar-debug-apk`**.
4. Unzip it to get `app-debug.apk`, copy it to your Android phone or tablet (via USB, Google Drive, or WhatsApp), and tap to install (enable *"Install unknown apps"* when prompted).

### Option B — Build Locally with Android Studio
1. Install **Android Studio** on your Mac.
2. Choose **Open** and select `/Users/apple/.gemini/antigravity/scratch/little-ear/android-app`.
3. Wait for Gradle sync to finish, then click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Find the APK at `android-app/app/build/outputs/apk/debug/app-debug.apk`.
