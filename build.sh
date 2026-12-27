#!/bin/bash
# Builds a signed APK without Gradle or the Android SDK.
# Needs: aapt2, dalvik-exchange, zipalign, apksigner (Ubuntu packages aapt,
# dalvik-exchange, zipalign, apksigner), a JDK, and ANDROID_JAR pointing to an
# API 36 android.jar or Robolectric's android-all jar from Maven Central.
# Ubuntu's aapt2 cannot read the newest resource tables: point ANDROID_RES_JAR to an
# older jar (android-all 14 or earlier) if linking fails.
# Signing: KEYSTORE and KEYSTORE_PASS_FILE. Usage: ./build.sh output.apk
set -euo pipefail
cd "$(dirname "$0")"
OUT=$(realpath -m "$1"); M=app/src/main; B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
field() { sed -n "s/.*$1 '\{0,1\}\([^']*\)'\{0,1\}$/\1/p" app/build.gradle | head -1; }
aapt2 compile --dir $M/res -o "$B/res.zip"
# Gradle takes the package from build.gradle; aapt2 wants it in the manifest.
sed "s|<manifest |<manifest package=\"$(field applicationId)\" |" $M/AndroidManifest.xml > "$B/AndroidManifest.xml"
aapt2 link -o "$B/app.apk" -I "${ANDROID_RES_JAR:-$ANDROID_JAR}" --manifest "$B/AndroidManifest.xml" -A $M/assets \
  --min-sdk-version "$(field minSdk)" --target-sdk-version "$(field targetSdk)" \
  --version-code "$(field versionCode)" --version-name "$(field versionName)" "$B/res.zip"
mkdir "$B/classes"
javac -nowarn --release 8 -classpath "$ANDROID_JAR" -d "$B/classes" $(find $M/java -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$B/classes.dex" "$B/classes"
(cd "$B" && zip -q app.apk classes.dex)
zipalign -f -p 4 "$B/app.apk" "$B/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass "file:$KEYSTORE_PASS_FILE" --min-sdk-version 26 --out "$OUT" "$B/aligned.apk"
