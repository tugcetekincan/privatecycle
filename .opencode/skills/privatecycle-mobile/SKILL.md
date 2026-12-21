---
name: PrivateCycle Mobile
description: Build, install, drive and screenshot PrivateCycle on a real Android device or emulator — adb, Expo dev builds, Maestro flows, and the cases where web verification is not enough (share sheet, file system, permissions, safe areas). Use when a change is native-only or web verification passed but the device behavior must be confirmed.
---

# PrivateCycle on Android

The web harness verifies logic and layout fast. Use this lane when the change
touches native behavior: share sheet, document picker, file system backups,
splash/icons, permissions, haptics, safe-area/notch, performance, or anything
the user reported "only on the phone".

## Environment (this machine)

On the Linux host the Android SDK is at `$HOME/Android/Sdk` and the
`privatecycle` AVD is already installed:

```sh
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
adb version
```

On the Mac host the SDK lives at
`/opt/homebrew/share/android-commandlinetools`, Maestro is at
`~/.maestro/bin/maestro`, Node 22 is at `/opt/homebrew/opt/node@22/bin`, and
there is **no local AVD** — use a physical device over USB or wireless
debugging.

```sh
# Mac
export ANDROID_HOME="/opt/homebrew/share/android-commandlinetools"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
```

## Physical device (USB or wireless debugging)

```sh
adb devices                     # confirm the device is authorized
adb -s <serial> shell getprop ro.product.model
```

Wireless (Android 11+): enable Developer options → Wireless debugging →
`adb pair <ip:pair-port>` then `adb connect <ip>:<port>`.

## Build and install

The app can exist in **three identities** (defined in `app.config.js`); each
has its own applicationId and data sandbox, so they coexist on one device:

| | Stable app | Dev (local) | Nightly (CI) |
| --- | --- | --- | --- |
| applicationId | `com.ncan.privatecycle` | `com.ncan.privatecycle.dev` | `com.ncan.privatecycle.nightly` |
| Label / scheme | PrivateCycle / `myapp` | PrivateCycle Dev / `privatecycle-dev` | PrivateCycle Nightly / `privatecycle-nightly` |
| Icon | cream/teal Tidemark | cream/teal Tidemark (same artwork) | dark teal Tidemark + amber marker |
| Signed with | release key (CI) | debug key | release key (CI) |
| JS source | embedded | Metro (dev client) | embedded |
| How to get it | newest production release | `npm run android:dev` | newest nightly prerelease |

Local dev builds:

```sh
npm run prebuild:android:dev   # once, and after native config/dependency changes
npm run android:dev            # build + install + start Metro (dev client)
```

For testing features against imported real data **without a local build**,
download `Privatecycle-X.Y.Z-nightly-<sha>.apk` from the newest nightly
prerelease (rebuilt on every push to `main`; the tag carries the UTC date, one
release per commit). In the current app use Settings → Backup & Restore →
**Save a backup file** → choose a folder, then import it in the nightly app
via Settings → Restore from a file. Older releases may still use the share
sheet → Files. On the emulator `adb push backup.json /sdcard/Download/` also
works.

- `android:dev` refuses to run when `android/` was generated for another
  package; regenerate with `prebuild:android:dev` first — never let a dev
  build install over the production package.
- Day-to-day JS-only changes: keep Metro running (`npm run dev`) and reload
  the dev app; no rebuild needed.
- Emulator ABI only (faster):
  `ORG_GRADLE_PROJECT_reactNativeArchitectures=x86_64 npm run android:dev`.
- Switching back to the base identity locally:
  `npm run prebuild:android` then `npm run android` (or plain
  `npx expo run:android` after regenerating).
- Release sanity check: pushes publish only a nightly prerelease (`ci.yml`);
  **Actions → Publish new version** builds only production and publishes its
  versioned release (`publish.yml`). Both use `build-android.yml`; don't
  reproduce that locally unless debugging CI.

Launcher artwork is generated from `assets/images/tidemark/*.svg` using
`npm run icons:generate`. Commit the generated PNGs with the source edit.
Check `APP_VARIANT=nightly npx expo config --type public` selects the nightly
icon and its adaptive foreground/background/monochrome layers. Production
uses the base `app.json` paths; dev reuses the same production Tidemark
artwork. For icon verification, inspect the generated `mipmap-*` resources and
the installed launcher icon; a matching SVG preview alone does not prove the
APK uses it.

## Screenshots and inspection

```sh
mkdir -p artifacts/screenshots
adb exec-out screencap -p > artifacts/screenshots/android-$(date +%H%M%S).png
adb logcat -d | tail -100            # app logs
```

At runtime, open the in-app Developer section (Settings) to seed/reset demo
data on device; the `?seed` URL mechanism is web-only.

## Notifications

Local notifications are scheduled by `expo-notifications`; there is no push
backend. After changing the plugin or dependency, rebuild the dev app:

```sh
npm run prebuild:android:dev
npm run android:dev
```

Then Settings → Notifications → **Send test notification**. It should arrive
in about 5 seconds. Check the Android 13+ permission prompt on first enable,
that the master switch turns off and cancels pending notifications, and that a
tap opens Calendar or Insights. Disable battery optimization if the emulator
delays a scheduled reminder; delivery is best-effort.

Timezone: reminders use live `Intl` helpers, not Hermes's cached `Date` zone.
After changing the device timezone, reopen the app (or leave it open for up to
60 seconds) and confirm the reminder still targets the chosen local time. A
zone change while the app is closed can leave the next Android reminder at the
old local time until it is opened (see AGENTS.md).

## Maestro flows

`maestro/smoke.yaml` covers launch → Calendar day-modal entry → Overview → Insights → Settings → back to calendar,
targeting the dev variant. Validated on the `privatecycle` AVD via
`npm run e2e:mobile` (≈1 min). `maestro/private-calendar.yaml` stops and
relaunches the app, then covers the private calendar: PIN setup or unlock with
`1234`, a private entry with the native keyboard, PIN change, lock and re-unlock.
It leaves the calendar open for the FLAG_SECURE check below.
`maestro/polish.yaml` seeds the dev sandbox and captures light/dark screens,
notification setup/test delivery, the Backup & Restore card, the Automatic
backups sheet/frequency dialog, and cancels both the native folder picker
(Save a backup file) and document picker (Restore from a file) to confirm
quiet cancellation. Start it in light mode. `maestro/large-text.yaml` captures
the main screens, entry sheet and dialog with enlarged Android text.
`maestro/notification-permission.yaml` resets notification permission in the
dev sandbox, asserts the real Android permission prompt, and checks delivery
and tap routing. Normal Maestro launches grant permissions automatically, so
use this explicit flow to verify the prompt. Run with:

```sh
npm run e2e:mobile                      # = ~/.maestro/bin/maestro test maestro/
~/.maestro/bin/maestro hierarchy        # inspect the view tree if selectors fail
```

For enlarged text, record `adb shell settings get system font_scale`, set it
to `1.3` with `adb shell settings put system font_scale 1.3`, run
`maestro test maestro/large-text.yaml`, then restore the recorded value.

Notes:
- The smoke/private flows dismiss the dev client's one-time "Continue"
  onboarding overlay and wait up to 90 s for the JS bundle after a cold start.
- Keep app modules unchanged while a native flow is running: Fast Refresh can
  reset navigation halfway through an otherwise valid test.
- Flows select by `id:`, which maps to React Native `testID` on Android. Keep
  testIDs stable (see the `privatecycle-verify` skill for the naming scheme).
- Long screens need `scrollUntilVisible` before tapping elements below the
  fold; `day-modal-save` and `day-modal-symptom-*` are examples.
- `takeScreenshot:` writes to `~/.maestro/tests/<timestamp>/<flow>/takeScreenshot/`.
  Copy the file into `artifacts/screenshots/` when you need it as evidence.
- First build on a fresh checkout takes ~20 min (`npx expo run:android
  --variant release --no-bundler`); later builds are incremental. Use
  `ORG_GRADLE_PROJECT_reactNativeArchitectures=x86_64` to build only the
  emulator ABI.
- The private calendar blocks screenshots and the recents preview on native
  (`expo-screen-capture` + FLAG_SECURE). To check it, leave the calendar open
  after `maestro/private-calendar.yaml`, run
  `adb exec-out screencap -p > artifacts/screenshots/private-secure.png`, and
  inspect the file: the app area should be black/blank. Web has no equivalent,
  and the web smoke deliberately skips this check.

## Emulator (only on a KVM-capable machine)

The AVD `privatecycle` is prepared once the system image is installed. Boot it
headless with `npm run emulator:start` (alias: `bash scripts/android-emulator.sh`);
it refuses to run without KVM access and waits for `sys.boot_completed`.
Override the name with `AVD_NAME=...`.

Raw commands, for reference:

```sh
sdkmanager --install "emulator" "system-images;android-35;google_apis;x86_64"
avdmanager create avd -n privatecycle -k "system-images;android-35;google_apis;x86_64" -d pixel_6
emulator -avd privatecycle -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect &
adb wait-for-device
```

Headless screenshots then work through the same adb commands.

## Comparing with web

Keep a web screenshot and a device screenshot side by side when verifying UI
changes: react-native-web differences (fonts, shadows, pickers) are expected,
but layout breakage and logic differences are real bugs.
