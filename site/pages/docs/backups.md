# Backups and deleting

Copy one file while the server runs, go back to a copy, and delete old errors.

## Make a copy

The errors are in one SQLite file. Copy it with `sqlite3`, and the server can go on running:

```sh
sudo sqlite3 /var/lib/hematoma/hematoma.db "VACUUM INTO '/root/hematoma-$(date +%F).db'"
```

With Docker:

```sh
docker run --rm -v hematoma:/data -v "$PWD":/backup alpine sh -c \
  "apk add -q sqlite && sqlite3 /data/hematoma.db \"VACUUM INTO '/backup/hematoma-$(date +%F).db'\""
```

> **Do** copy with `VACUUM INTO`, as above. It works while the server runs.

> **Don't** use `cp` while it runs, because it misses the newest errors. Don't use `.backup` either, because it may never finish on a busy server.

## Go back to a copy

Stop the server first:

```sh
sudo systemctl stop hematoma
sudo sqlite3 /var/lib/hematoma/hematoma.db ".restore /root/hematoma-2027-01-31.db"
sudo systemctl start hematoma
```

## Delete an issue or a project

You can do both in the dashboard. It is for good. The errors of one person can't be deleted alone: delete the issue. Agents can't delete anything.

## Delete old errors

Start the server with `--keep 90` for 90 days. An error then goes up to a quarter of that time later, or up to a day with less than four days, because errors are stored in groups. Errors from before you turned it on, or lowered it, can take up to the whole time once more.

An issue goes with its last error. Until then its number of errors is how many there ever were.

## Make the file smaller

The file doesn't get smaller by itself, but new errors use the space again. Until then parts of deleted errors can still be in it. To clear them out, stop the server and run:

```sh
./hematoma --compact --data hematoma.db
```
