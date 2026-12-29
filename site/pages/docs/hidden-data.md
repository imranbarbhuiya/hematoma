# Hidden data

Passwords, tokens and card numbers are replaced by `[hidden]` before an error is stored.

Only what can be told for sure is hidden: a field with a known name, or text whose form proves what it is. Everything else stays as it was sent.

## By the name of a field

The case, and `-`, `_`, `.` and spaces in a name, make no difference: `api_key` is the same as `apiKey`.

| What | Names |
|---|---|
| Passwords | Every name that ends with `password`, `passwd` or `passphrase`, such as `DB_PASSWORD` |
| Keys | `secret`, `client_secret`, `private_key`, `api_key`, `x-api-key`, `access_key`, `aws_secret_access_key`, `credentials` |
| Tokens | `token`, `access_token`, `refresh_token`, `id_token`, `csrf_token`, `authorization` |
| Sessions | `cookie`, `set-cookie`, `session_id`, `PHPSESSID` |
| Cards and people | `card_number`, `credit_card`, `cvv`, `cvc`, `ssn` |

This counts everywhere in the error: in the request and its headers, in variables, in the address, and in JSON inside of a text. Where cookies come one by one, only those of a session are hidden. A number of tokens is no secret, so numbers stay, except for passwords and the last row.

## By its form

In any text, also in the message:

- keys that say what they are, such as those that begin with `ghp_`, `github_pat_`, `glpat-`, `sk_live_`, `xoxb-`, `npm_` or `AIza`,
- JSON Web Tokens, private keys, and what follows `Bearer`,
- the password in an address such as `postgres://user:password@host`,
- webhook addresses of Slack and Discord,
- card numbers whose check digit is right.

## Your own names

Open a project under **Projects** and add the names of fields that hold something private in your app, such as `iban`. A project can have 100. There you can also turn the usual ones off. Both count for errors from then on, and only an owner can change them.

## What stays

The `id`, the `email` and the `username` of the user stay, because you [search by them](/docs/sdks#find-the-errors-of-a-person). So does anything whose name and form say nothing.

What must never leave your app has to be taken out there. The Sentry SDKs call `beforeSend` for each error:

```js title="Node"
Sentry.init({
  dsn: 'https://KEY@errors.example.com/1',
  beforeSend(event) {
    delete event.request?.data
    return event
  },
})
```

```python title="Python"
def before_send(event, hint):
    event.get("request", {}).pop("data", None)
    return event

sentry_sdk.init(dsn="https://KEY@errors.example.com/1", before_send=before_send)
```
