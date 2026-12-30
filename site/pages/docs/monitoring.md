# Watch the server

Hear of it when the disk is nearly full, a backup failed, or errors can't be saved.

## Warnings

Hematoma looks after itself and warns when

| Kind | What is wrong |
|---|---|
| `disk` | Its disk is nearly full: less than 5 % is free, or less than 1 GiB if that is less |
| `writes` | Nothing can be written |
| `refused` | Errors were turned away in the last hour |
| `limit` | A project sent [too many errors of one kind](/docs/sdks#too-many-errors), so some are only counted |
| `alert` | An alert could not be delivered for over an hour |
| `backup` | The last backup failed, or the last good one is more than two days old |

They are in three places:

- the page **Server** in the dashboard, with a mark at the top as long as there is one,
- every [alert](/docs/alerts) for all projects that an owner added in person, so one of them in Slack is enough,
- and `hematoma status`.

## By hand

```text
$ hematoma status
Version   0.5.0
Started   3d ago
Database  46 MB, and 87040 MB are free
Errors    5120 saved, 0 only counted, 0 refused since then
Backup    6h ago, 46 MB
```

`GET /v1/status` is the same as JSON. [The API](/api#see-how-it-is) has its fields.

## From outside

`GET /health` answers 200 as long as errors can be saved, and 503 when they can't. It needs no token, so any service that asks an address from time to time can use it. That also tells you when the whole computer is gone.

## Prometheus

`GET /metrics` has numbers for Prometheus. It needs the token of somebody who sees all projects:

```yaml
scrape_configs:
  - job_name: hematoma
    scheme: https
    authorization:
      credentials: hma_…
    static_configs:
      - targets: [errors.example.com]
```

| Name | What it is |
|---|---|
| `hematoma_info` | The version, as the label `version` |
| `hematoma_start_time_seconds` | When the server started |
| `hematoma_errors_total` | Errors by `result`: `saved`, `counted` or `refused` |
| `hematoma_http_responses_total` | Answers by the class of their `status` |
| `hematoma_commits_total` | Groups of changes that were written |
| `hematoma_last_commit_seconds` | How long the last one took |
| `hematoma_writable` | 1 if the database takes changes |
| `hematoma_waiting_bytes` | Errors and uploads that wait for the disk |
| `hematoma_database_bytes` | Size of the database |
| `hematoma_disk_free_bytes` | Free space on its disk |
| `hematoma_open_issues` | Issues that are neither resolved nor ignored |
| `hematoma_unsent_alerts` | Alerts with something that is not delivered yet |
| `hematoma_last_backup_timestamp_seconds` | The last good backup, or 0. Only with backups |
| `hematoma_warnings` | What is wrong now, by `kind` |
