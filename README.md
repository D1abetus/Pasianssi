# Pasianssi / Solitaire (Android)

Klondike (draw 1 or 3), Spider (1, 2 or 4 suits) and FreeCell, in Finnish and English.
No ads. The network is used only when the user checks for updates in settings. Android 8.0 or later.

- `app/src/main/assets/engine.js` game rules and hints, no user interface
- `app/src/main/assets/app.js`, `style.css`, `i18n.js` user interface and texts
- `app/src/main/java/.../MainActivity.java` Android shell: WebView, storage, back button
- `app/src/main/java/.../Updater.java` finds the newest GitHub release and installs its APK
- `HINT_COOLDOWN` in `app.js` sets the wait between hints, in seconds

- `web/` browser version: the game in a phone frame. `web/build.sh OUTDIR` writes it

Test the rules: `node test/engine.test.js`

Build: `./build.sh out.apk` (requirements are at the top of the script). `build.gradle` is
there for opening the project in Android Studio; that route has not been tried yet.

The app looks for updates only when the button in settings is pressed. It finds a published release (not a draft)
whose tag is the version number, such as `2.0`, and which has the APK attached. The repository has to be public.

To publish a version: build and sign it, copy the APK to `release/Pasianssi.apk` and push to `main`.
`.github/workflows/release.yml` then checks the version and the signature and makes the GitHub release.

Updates install over the old version only when signed with the same key (kept outside this repository) and
when `versionCode` in `app/build.gradle` has gone up. Keep the key private.
