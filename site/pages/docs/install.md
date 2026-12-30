# Install

Start Hematoma on your computer or on a server, with a password and a proxy in front.

## Start it

Hematoma is one program. It needs nothing else.

```sh title="Mac with Apple silicon"
curl -fsSL https://github.com/imranbarbhuiya/hematoma/releases/latest/download/hematoma-macos-arm64.tar.gz | tar -xz
./hematoma
```

```sh title="Linux, amd64"
curl -fsSL https://github.com/imranbarbhuiya/hematoma/releases/latest/download/hematoma-linux-amd64.tar.gz | tar -xz
./hematoma
```

```sh title="Linux, arm64"
curl -fsSL https://github.com/imranbarbhuiya/hematoma/releases/latest/download/hematoma-linux-arm64.tar.gz | tar -xz
./hematoma
```

It keeps the errors in `hematoma.db`, in the folder where you start it. Open http://127.0.0.1:7718 and add a project, or [let your agent do it](/agents).

## Docker

The image always needs a password. Put your own in place of `change-me`, which is too short to work:

```sh
docker run -d --name hematoma --restart unless-stopped -p 127.0.0.1:7718:7718 -v hematoma:/data -e HEMATOMA_PASSWORD='change-me' ghcr.io/imranbarbhuiya/hematoma
```

[Backups](/docs/backups#with-docker) need a second volume.

## On a server, with systemd

Put the program in `/usr/local/bin`, and the password in a file that only root can read:

```sh
sudo install hematoma /usr/local/bin/
echo "HEMATOMA_PASSWORD='change-me'" | sudo install -m 600 /dev/stdin /etc/hematoma.env
```

Save this as `/etc/systemd/system/hematoma.service`:

```ini
[Unit]
Description=Hematoma
After=network.target

[Service]
ExecStart=/usr/local/bin/hematoma --data /var/lib/hematoma/hematoma.db --backups /var/lib/hematoma-backups
EnvironmentFile=/etc/hematoma.env
DynamicUser=yes
StateDirectory=hematoma hematoma-backups
Restart=always

[Install]
WantedBy=multi-user.target
```

Then start it. It makes [a backup](/docs/backups) once a day:

```sh
sudo systemctl enable --now hematoma
```

## A proxy with TLS

Hematoma listens on 127.0.0.1:7718 and has no TLS of its own. Put a proxy in front of it to let others reach it. Caddy needs only this. nginx needs its settings, or you can't log in or upload source maps:

```nginx title="Caddy"
errors.example.com {
    reverse_proxy 127.0.0.1:7718
}
```

```nginx title="nginx"
location / {
    proxy_pass http://127.0.0.1:7718;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 2m;
}
```

Hematoma holds 1,024 connections at once, so let the proxy limit how many one address can have. Only a proxy on another computer needs `--address 0.0.0.0`.

The `hematoma` command on your computer needs TLS 1.3 at the proxy.

## The password

`HEMATOMA_PASSWORD` sets it. It needs at least 12 characters.

Whoever knows it is an owner, and [invites the others](/docs/people), who choose passwords of their own. Agents and scripts get [tokens](/agents#what-an-agent-can-do).

Without one, only the same computer can connect.

> **Do** set one when there is a proxy, also for a server that only listens on 127.0.0.1.

> **Don't** leave it out there. Whoever reaches the proxy may be let in.

## Options

| Option | What it does |
|---|---|
| `--data FILE` | Where the errors are kept. `./hematoma.db` without this |
| `--address IPV4` | Where it listens. `127.0.0.1` without this. Any other needs a password |
| `--port PORT` | `7718` without this |
| `--keep DAYS` | [Deletes errors that are older](/docs/backups#delete-old-errors). Without it they stay until you delete them |
| `--limit N` | Keeps at most so many errors of one issue in an hour, and only counts the rest. 10,000 without this, and 0 keeps all |
| `--backups FOLDER` | Puts [a copy](/docs/backups) there once a day |
| `--backup-keep N` | How many copies stay. 7 without this |
| `--compact` | Makes the file smaller after a lot was deleted. Stop the server first |
| `--version` | Prints the version |

[Backups to S3](/docs/backups#to-s3) are set in the environment. `GET /health` says [whether the server is well](/docs/monitoring).

## A new version

Make [a copy](/docs/backups#one-more-now) first. A new version may change the file when it starts, and then an older one can't open it any more. Then put the new program in place of the old one and start it again. [The changelog](/changelog) says what else to know.

## Build it yourself

With Node 24, Clang, and [Blood](https://github.com/anomalyco/blood) 0.0.26, in a copy of [the repository](https://github.com/imranbarbhuiya/hematoma):

```sh
blood pkg fetch
node build.mjs -o hematoma
wc -c hematoma
```

The Linux releases link musl statically. On Ubuntu 24.04 install `musl-dev clang-20 lld-20`, set `BLOOD_CC=/usr/bin/clang-20` and add `--target x86_64-unknown-linux-musl` or `--target aarch64-unknown-linux-musl` to the Node command.
