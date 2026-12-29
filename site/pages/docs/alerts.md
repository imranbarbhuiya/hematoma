# Alerts

Get a message when an issue is new, or comes back after you resolved it.

## Add one

In the dashboard, open **Alerts** and paste a webhook address. Or run:

```sh
hematoma alert https://hooks.slack.com/services/… --project shop
```

Without `--project` it hears about all projects. A test arrives right away.

For Slack, make an [incoming webhook](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/). In Discord, it is in the settings of a channel, under Integrations.

## Delete one

In the dashboard, under **Alerts**. Or find its id and run:

```sh
hematoma alerts
hematoma delete-alert 2
```

Your agent can do that too, with any alert.

## When a message comes

There are two reasons: an issue is new, or it came back after it was resolved. There is none for numbers, because a busy error that you know is no news.

The first message goes out at once. The next one waits 30 seconds and has everything since in it, so a bad release is one message. If the receiver is down, Hematoma tries again after 30 seconds, then twice as long each time, up to an hour.

## To anything else

Any other address gets this as a `POST`:

```json
{
  "text": "**New in shop** https://errors.example.com/#/issues/3\n```\nTypeError: Cannot read properties of undefined (reading 'percent')\ntotalOf in src/cart.ts\n```\n",
  "trial": false,
  "total": 1,
  "issues": [
    {
      "id": 3,
      "kind": "new",
      "project": "shop",
      "title": "TypeError",
      "message": "Cannot read properties of undefined (reading 'percent')",
      "place": "totalOf in src/cart.ts",
      "count": 1,
      "link": "https://errors.example.com/#/issues/3"
    }
  ]
}
```

- `kind` is `new` or `came_back`.
- `total` is how many issues there are. `issues` has the latest of them.
- `trial` is `true` for a test, and then `issues` is empty.
- Most chat servers can show `text`.

To wake a coding agent, use [events](/agents/events) instead. They need no address that Hematoma can reach.

## What to know

Messages go out over TLS 1.3 from Blood, the language that Hematoma is written in, which nobody has audited yet. They hold the text of the error. If that matters to you, send them to a proxy on your own network over `http`.

Your agent can add alerts, but not to an address in a private network. The dashboard says which ones an agent added.

A webhook address can be a secret, so the dashboard shows only its host and its last four characters.
