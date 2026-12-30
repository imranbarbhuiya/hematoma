# Send errors

Give a Sentry SDK the DSN of your project, or send JSON from anything else.

## With a Sentry SDK

Hematoma takes what the Sentry SDKs send. If your app has one already, give it the DSN that your project shows, and change nothing else.

If it has none, install the one for your language and start it as early as the app starts:

```js title="Node"
// npm install @sentry/node
import * as Sentry from '@sentry/node'

Sentry.init({
  dsn: 'https://KEY@errors.example.com/1',
  release: '1.4.2',
  environment: 'production',
})
```

```python title="Python"
# pip install sentry-sdk
import sentry_sdk

sentry_sdk.init(
    dsn="https://KEY@errors.example.com/1",
    release="1.4.2",
    environment="production",
)
```

| Language | Package |
|---|---|
| Node, Bun | `@sentry/node`, `@sentry/bun` |
| Browser | `@sentry/browser`, `@sentry/react`, `@sentry/vue`, `@sentry/svelte` |
| Web frameworks | `@sentry/nextjs`, `@sentry/nuxt`, `@sentry/astro` |
| Python | `sentry-sdk` |
| Ruby | `sentry-ruby` |
| PHP | `sentry/sentry` |
| Go | `github.com/getsentry/sentry-go` |

Each release of Hematoma is tested with real errors of the SDKs for Node and Python. The others send the same format. If one of them doesn't work, [open an issue](https://github.com/imranbarbhuiya/hematoma/issues).

Leave tracing, profiling, session replay and logs off. Hematoma keeps errors only and leaves out the rest.

## Release and environment

Set both. `release` is the version or the commit that runs, and `environment` is where, such as `production`. Then

- a fix [knows its release](/docs/issues#resolve): errors of old copies of your app don't open the issue again,
- each issue shows which releases and environments have it,
- and you can filter by them.

Versions such as `1.4.2` or `shop@1.4.2` are compared by their numbers. For others, such as commits, the one that came later is newer. Your deploy can [tell the server](/docs/issues#releases) before the first error does.

## The DSN

The DSN is no secret. It can only send errors.

## With JSON

Anything that can send HTTP can report an error. Every field is optional, and it can have others:

```sh
curl https://errors.example.com/v1/errors -H 'Authorization: Bearer KEY' \
  -d '{"type":"Oops","message":"It broke","stack":"","user":"kim@example.com","release":"1.4.2"}'
```

`KEY` is the key of the project, which is also in its DSN.

| Field | What Hematoma does with it |
|---|---|
| `type` | The title of the issue |
| `message` | Shown below the title. It is the title if there is no `type` |
| `stack` | A text. It decides, with `type`, which errors are one issue |
| `group` | Errors with the same one are one issue, whatever else they have |
| `user` | An id or an email address, or an object with `id` and `email`. You can [search for it](#find-the-errors-of-a-person) |
| `release`, `environment` | [Where the error came from](#release-and-environment) |
| `level` | `error` without this |
| `event_id` | 32 hex digits. An error that is sent twice with the same one is stored once |

The answer is `{"id":"…"}`, and then the error is on the disk. An error can be at most 1 MiB. [The API](/api#send-an-error) has the other answers.

## From a web page

Browsers may send errors from any site. If your pages have a `Content-Security-Policy`, add the address of your server to its `connect-src`, or the browser blocks the errors. For minified code, upload [source maps](/docs/source-maps).

## From a phone or a compiled app

The Sentry SDKs for iOS, Android, React Native and native code send their crashes too. Upload what the compiler wrote about the build, or you see addresses instead of functions: [Native crashes](/docs/native-crashes).

## What becomes one issue

Errors are one issue when these match:

1. What the app chose: `fingerprint` of the Sentry SDKs, or `group`.
2. Otherwise the types of all its exceptions, and the file, function and source line of the app's own frames. Line numbers are left out, so moved code stays one issue. So is how deep a recursion went.
3. Without a stack, the message, with every word that has a digit in it left out.

If two issues have the same cause, you can [merge them](/docs/issues#merge). A resolved issue opens again [when the fix does not hold](/docs/issues#resolve).

## Find the errors of a person

Set the user in your SDK, with an `id` or an `email`. When they write to you, type one of these into the search of the dashboard, or run:

```sh
hematoma find kim@example.com
```

It has to be the exact id or address.

## Too many errors

Every error is kept, with one exception: an app that crashes in a loop. In an hour it keeps at most

- 10,000 errors of one issue, or what `--limit` says,
- 500 new issues of one project,
- 256 MiB of one project.

Errors over the first or the last of these are only counted, and those over the second share one issue. They still get a 200, or the SDK would send them again.
