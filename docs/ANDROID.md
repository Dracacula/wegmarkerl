# The Android app

One app, two places for trips:

- **On this device** (the default): the complete server runs inside the app. No account, no sign-in, no internet needed. One person.
- **On a server**: the app opens your own Wegmarkerl server, its sign-in page included.

The two places are separate. Switching deletes nothing, and trips can be copied from the device to the server.

Needs Android 10 or newer on a 64-bit ARM device. The internet is still needed for map areas not seen before, place search, routes and weather.

## How it is built

| Part | What it does |
| --- | --- |
| `android/Wegmarkerl.Mobile` | Everything that needs no Android: starts the server, backup and restore, checks a server address, copies trips, finds and downloads updates, answers the web pages (`AppBridge`). Plain .NET, tested by `android/Wegmarkerl.Mobile.Tests`. |
| `android/Wegmarkerl.Android` | The shell: one activity with a web view, file dialogs, downloads, location, Android's installer, icon and splash screen. |
| `frontend/src/lib/androidApp.ts` | The web side of `AppBridge`. |

- The app runs the same `Wegmarkerl.API` as the container, in **single-user mode** (`Wegmarkerl:SingleUser`), on a `127.x.y.1` address, with SQLite. Every request needs a cookie with a key that is new on each start, so other apps on the device cannot read the trips. Every port has a loopback address of its own, because the web view sends cookies to all ports of a host.
- `frontend/dist` is packed into the APK and unpacked once per version.
- **What a connected server may do:** its pages come from somewhere else, so `AppBridge` lets them show the app's state, open one of the app's own pages, start an update and open a PDF or picture they bring along. Backup, restore, copying and switching work only from pages the app itself brings. Keep it that way when you add a request.
- **A server's session stays with that server:** requests that carry its cookie use `AppHttp.CreateSignedIn`, which follows no redirect.
- Unencrypted `http://` is allowed for addresses in the home network only (`ServerAddress`).
- **Keyboard:** the shell leaves room for the system bars only and hands the rest of the insets on, so the web view scrolls to the field and the page keeps its size, as in Chrome. Web views before version 139 cannot do that; there the page gets smaller.
- **Backup file:** it holds the database, the uploads and the keys that protect stored settings, so whoever has the file can read saved API keys too. After a restore the earlier data is deleted only when the app has started with the backup; if it cannot start, the earlier trips come back.
- **Copying trips to a server** uses the trip ZIP export and import. Packing lists and the journal book's cover are not part of it.
- **Signing in with Google** as the identity provider of a server is not tested in the app. Google generally refuses sign-in inside a web view.
- Maps seen once stay available offline through `frontend/public/map-cache-sw.js`. Google tiles are left out, because they may not be stored.

### Two databases, two sets of migrations

PostgreSQL migrations live in `Wegmarkerl.DataAccess`, SQLite migrations in `Wegmarkerl.DataAccess.Sqlite`. **Every model change needs both**, otherwise the app loses access to the trips on the device after an update. `SqliteMigrationTests` fails when one is missing. The commands are in [`AGENTS.md`](../AGENTS.md#database-migrations). A migration that also changes data needs the same change in both.

### ASP.NET Core on Android

Microsoft ships no ASP.NET Core package for Android. The project uses the libraries of the Linux package, whose code is not tied to a processor, and lets the trimmer drop their precompiled parts (`UseAspNetCoreForLinux` in the project file). This works but is not officially supported. After an update of the .NET SDK, start the app once on a device or emulator before a release; a build alone does not prove it.

## Build it

You need .NET 10, a JDK 21 (`JAVA_HOME`), the Android SDK with `platforms;android-36` and `build-tools;36.0.0` (`ANDROID_HOME`), and once `dotnet workload install android`.

```bash
npm --prefix frontend ci
scripts/build-android.sh                               # APK in android/dist/ (takes a few minutes: the app is compiled ahead of time)
PHONE_PROCESSORS=android-x64 scripts/build-android.sh  # for an emulator on a PC
bash scripts/gate.sh --android                         # tests, without Android tools
```

Add `-p:InspectableWebView=true` to look into the web view with Chrome (`chrome://inspect`). Never publish such a build.

Every pull request and every push to `main` builds the APK too: open the run under **Actions** and download `wegmarkerl-android`.

## Signing and releases

Android installs an update only when it is signed with the same key as the installed app. **Keep the key and its passwords safe and backed up.** If they are lost, nobody can update: everyone has to save a backup, remove the app and install it again.

1. Create the key once, outside the repository:
   ```bash
   keytool -genkeypair -keystore wegmarkerl.keystore -storetype PKCS12 -alias wegmarkerl \
     -keyalg RSA -keysize 4096 -validity 18250 -dname "CN=Wegmarkerl"
   ```
2. Add the repository secrets `ANDROID_KEYSTORE_BASE64` (`base64 -w0 wegmarkerl.keystore`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`.

A pushed version tag then builds the signed APK and attaches two files to the GitHub release:

- `wegmarkerl-<version>.apk`
- `wegmarkerl-android.json`: version, address, size and SHA-256 of the APK. Installed apps read this file from the newest release, download the APK, compare the checksum and hand it to Android, which asks the person.

Only the release job sees the key, and it gets the web part ready-made from a job without secrets, so no npm package runs next to the key. Without the secrets it fails instead of publishing an app.

The APKs from pull requests and pushes have a throwaway debug signature. They are good for trying out, but cannot be updated and cannot be installed over the released app: save a backup and remove the installed app first.

Android's version number is computed from the tag: `(major × 10000 + minor × 100 + patch) × 1000 + commits since the tag`. Minor and patch numbers must stay below 100, and a tag must be plain `vX.Y.Z` without a suffix such as `-rc1`.
