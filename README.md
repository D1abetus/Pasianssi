# Pasianssi / Solitaire (Android)

Klondike (draw 1 or 3), Spider (1, 2 or 4 suits) and FreeCell, in Finnish and English.
No ads, no network permission. Android 8.0 or later.

- `app/src/main/assets/engine.js` game rules and hints, no user interface
- `app/src/main/assets/app.js`, `style.css`, `i18n.js` user interface and texts
- `app/src/main/java/.../MainActivity.java` Android shell: WebView, storage, back button
- `HINT_COOLDOWN` in `app.js` sets the wait between hints, in seconds

- `web/` browser version: the game in a phone frame. `web/build.sh OUTDIR` writes it

Test the rules: `node test/engine.test.js`

Build: `./build.sh out.apk` (requirements are at the top of the script). `build.gradle` is
there for opening the project in Android Studio; that route has not been tried yet.

Updates install over the old version only when signed with the same key (kept outside this repository) and
when `versionCode` in `app/build.gradle` has gone up. Keep the key private.
