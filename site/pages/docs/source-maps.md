# Source maps

See the code you wrote in errors of minified JavaScript.

With source maps, every frame shows the file, the function and the lines around it. An issue also stays one issue from build to build.

## Give your build a key

Open the project in the dashboard, choose **Source maps and debug files** and make an upload key. Or run:

```sh
hematoma upload-key shop
```

Both give you what your build needs:

```sh
export SENTRY_URL=https://errors.example.com
export SENTRY_AUTH_TOKEN=KEY
export SENTRY_ORG=hematoma SENTRY_PROJECT=1
```

This key is a secret, but all it can do is upload source maps and the files of [native crashes](/docs/native-crashes).

## With a plugin

The plugins of the Sentry SDKs for Vite, webpack, esbuild and others read these settings and upload to Hematoma. There is nothing else to set.

## Without a plugin

Run this after each build, and deploy the files that `inject` changed:

```sh
npx @sentry/cli sourcemaps inject dist
npx @sentry/cli sourcemaps upload dist
```

It works with `sentry-cli` from version 2.

## Upload before you deploy

> **Do** upload the maps first, and then the release.

> **Don't** upload them after. An error that comes before its map can be read later, but stays in an issue of its own.

Maps are matched by the debug id that `inject` or the plugin adds, not by the name of the release. If the upload names a release, Hematoma [knows of it](/docs/issues#releases) from then on. One map can be up to 128 MB, and reading it takes about two and a half times that in memory.

## Check that it worked

The project in the dashboard lists the latest uploads. Each says how many maps it had, or what went wrong. If frames still show minified code, look whether

- the files that you deployed are the ones that `inject` changed,
- the upload was there before the error,
- the maps have a debug id. The upload says so if they don't.

## How long they stay

A map goes 90 days after its upload if no error ever needed it. One that was needed stays. With `--keep`, it goes 90 days after the last error that needed it, or after twice the time of `--keep` if that is longer.
