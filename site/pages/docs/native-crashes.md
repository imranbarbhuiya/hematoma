# Native crashes

See functions, files and lines in crashes of iOS, macOS, Android and Linux apps.

A crash of a compiled app comes in as addresses, or with the short names that R8 gave to an Android app. What they mean is in files that your build writes next to the app. Upload these, and every frame shows the function, the file and the line, also for code that the compiler copied into other functions.

## What to upload

| App | File |
| --- | --- |
| iOS, macOS | `.dSYM` |
| Android, Kotlin and Java | `mapping.txt` of R8 or ProGuard |
| Android and Linux, C, C++ and Rust | The program or `.so` with its debug information |

Swift, Objective-C, C, C++ and Rust are read. Only 64-bit code is, and no Windows programs or minidumps. The 32-bit parts of an Android app are left out, and so is the source code that `--include-sources` sends along.

## Give your build a key

It is the same key as for [source maps](/docs/source-maps). Open the project in the dashboard, choose **Source maps and debug files** and make an upload key, or run `hematoma upload-key shop`. Then give your build what it shows:

```sh
export SENTRY_URL=https://errors.example.com
export SENTRY_AUTH_TOKEN=KEY
export SENTRY_ORG=hematoma SENTRY_PROJECT=1
```

## iOS, macOS and Linux

Run this after each build. It looks through the folder and uploads each file with debug information:

```sh
npx @sentry/cli debug-files upload PATH
```

For Xcode, PATH is the archive or its `dSYMs` folder. The build has to write them: set **Debug Information Format** to **DWARF with dSYM File**. On Linux, upload the program before you `strip` it. It needs a build id. If it has none, link it with `-Wl,--build-id`. Compressed debug information can’t be read, so link without `--compress-debug-sections`, and build without `-gsplit-dwarf`.

React Native and Expo upload their dSYMs in the release build by themselves if the SDK's build step gets these settings.

## Android

The Gradle plugin of the Sentry SDK uploads the mapping of R8 in each release build, and the native symbols if you set `uploadNativeSymbols`. It reads the settings above.

Without the plugin, put an id of your own into the manifest of the app, as the `meta-data` named `io.sentry.proguard-uuid`, and upload the mapping with the same one:

```sh
npx @sentry/cli upload-proguard --uuid UUID app/build/outputs/mapping/release/mapping.txt
```

Mappings need `sentry-cli` from version 3. Version 2 works with `SENTRY_EXPERIMENTAL_PROGUARD_CHUNK_UPLOAD=1`.

## Upload before you release

> **Do** upload the files first, and then release the app.

> **Don't** upload them after. A crash that comes before its file can be read later, but stays in an issue of its own.

Files are matched by the id that the compiler or the plugin gave the build, not by its version. So upload those of the very build that you release: another build of the same code has another id.

One file can be up to 1 GB, and a mapping up to 128 MB. Reading one takes about twice its size in memory, and a mapping about three times. What Hematoma keeps of it is far smaller.

## Check that it worked

The project in the dashboard lists the latest uploads, and what went wrong with one. If frames still show addresses, look whether

- the file is from the same build as the app that crashed,
- it has debug information. Without it, Hematoma knows only the functions, and the upload says that it has no lines,
- the frame is in your app. Those of the system have the names that the SDK could find.

Files go like [source maps](/docs/source-maps#how-long-they-stay) do: 90 days after the upload if no crash needed them.
