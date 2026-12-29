# Alerts

Get a message when an issue is new, comes back, or suddenly has far more errors than usual.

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

An owner and their agents can delete any. Everybody else, and their agents, those that they added.

## When a message comes

| Reason | When |
|---|---|
| New | No issue like it was there before |
| Came back | It was resolved, and an error shows that the fix does not hold. Or it was [ignored](/docs/issues#ignore), and that is over |
| Far more than usual | In this hour it has at least 100 errors, and ten times as many as in an hour of the last week. At most once a day for each issue |

An alert for all projects that an owner added in person also says when [something is wrong with the server](/docs/monitoring), such as a full disk.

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
  ],
  "warnings": []
}
```

- `kind` is `new`, `came_back` or `spiking`. One that is no longer ignored is `came_back` too.
- `total` is how many issues there are. `issues` has the latest of them.
- `trial` is `true` for a test, and then `issues` is empty.
- `warnings` is about the server, each with `kind`, `about`, `text` and `since`.
- Most chat servers can show `text`.

To wake a coding agent, use [events](/agents/events) instead. They need no address that Hematoma can reach.

## What to know

Messages go out over TLS 1.3. They hold the title and the message of the error, without [what is hidden](/docs/hidden-data).

Only an owner in person can add an address in a private network. The dashboard says who added which. When you remove a person, their alerts end.

A webhook address can be a secret, so the dashboard shows only its host and its last four characters.
