# Backups and deleting

Let the server copy itself once a day, go back to a copy, and delete old errors.

## Once a day

Give the server a folder, and it puts a copy there once a day, while errors go on coming in:

```sh
hematoma --data hematoma.db --backups /mnt/backups
```

It checks each copy before it counts, and keeps the last seven, or as many as `--backup-keep` says. [The service for systemd](/docs/install#on-a-server-with-systemd) does this already.

> **Do** put them on another disk, or on S3. Then they also help when the disk breaks. For the service, mount that disk at `/var/lib/private/hematoma-backups`.

> **Don't** copy the file with `cp` while the server runs. The copy misses the newest errors, or can't be opened.

## With Docker

Give it a second volume:

```sh
docker run -d --name hematoma --restart unless-stopped -p 127.0.0.1:7718:7718 -v hematoma:/data -v hematoma-backups:/backups \
  -e HEMATOMA_PASSWORD='change-me' ghcr.io/imranbarbhuiya/hematoma --address 0.0.0.0 --backups /backups
```

## To S3

Amazon, Cloudflare R2, MinIO and everybody else who speaks S3 work, with a folder or without one. Set these in the environment of the server:

```ini
HEMATOMA_S3_URL=https://ENDPOINT/BUCKET/FOLDER
AWS_ACCESS_KEY_ID=…
AWS_SECRET_ACCESS_KEY=…
AWS_REGION=eu-central-1
```

The key has to be allowed to put and delete objects in that folder, and nothing more. Without a region it is `us-east-1`.

## One more now

Press **Back up now** on the page **Server**, or run:

```sh
hematoma backup
hematoma status
```

Both show when the last one was made. When one fails, or none was made for two days, there is [a warning](/docs/monitoring).

## Go back to a copy

A copy is a database like any other, called for example `hematoma-2027-01-31-030000.db`. Stop the server and write it over the old file. Here the old one is kept in `old`:

```sh
sudo systemctl stop hematoma
sudo sh -c 'cd /var/lib/hematoma && mkdir old && cp hematoma.db* old/ && rm -f hematoma.db-wal hematoma.db-shm &&
  cat ../hematoma-backups/hematoma-2027-01-31-030000.db > hematoma.db'
sudo systemctl start hematoma
```

## Delete an issue or a project

An owner can do both in the dashboard. It is for good. The errors of one person can't be deleted alone: delete the issue. Agents can't do either.

## Delete old errors

Start the server with `--keep 90` for 90 days. An error then goes up to a quarter of that time later, or up to a day with less than four days, because errors are stored in groups. Errors from before you turned it on, or lowered it, can take up to the whole time once more.

An issue goes with its last error. Until then its number of errors is how many there ever were.

## Make the file smaller

The file doesn't get smaller by itself, but new errors use the space again. Until then parts of deleted errors can still be in it. To clear them out, stop the server and run:

```sh
./hematoma --compact --data hematoma.db
```
