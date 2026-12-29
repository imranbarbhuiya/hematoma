# Install Hematoma

You are a coding agent, and the user asked you to install Hematoma, an error tracker, and maybe to set it up in their project. It is one program that keeps everything in one SQLite file. Do the steps in order.

## 1. Ask where it should run

Ask the user, unless they said so already:

- **On this computer,** to try it, or for an app that runs only here.
- **On a server** that they can reach with `ssh`. An app that others use needs this, because it has to reach Hematoma. Ask for the domain it should have, such as `errors.example.com`, and whether its DNS points there already.

Look whether it is there first: `curl -sS http://127.0.0.1:7718/agents.md` on that computer answers with a page that begins with "# Set up Hematoma". Then go on with step 4.

## 2. Make a password

It needs at least twelve characters. Make a random one in the file where the server reads it, and don't print it. Tell the user where that file is, because they log in with it.

```sh
umask 077
echo "HEMATOMA_PASSWORD=$(openssl rand -hex 16)" > hematoma.env
```

## 3. Start it

**With Docker,** on any system:

```sh
docker run -d --name hematoma --restart unless-stopped -p 127.0.0.1:7718:7718 \
  -v hematoma:/data --env-file hematoma.env ghcr.io/imranbarbhuiya/hematoma
```

**On Linux with systemd:** get the program for the processor, which is `hematoma-linux-amd64.tar.gz` or `hematoma-linux-arm64.tar.gz`. Then follow "Run it on a server" in the [README](https://github.com/imranbarbhuiya/hematoma/blob/main/README.md#run-it-on-a-server). It has the unit, and the password file is `/etc/hematoma.env`.

```sh
curl -fsSL https://github.com/imranbarbhuiya/hematoma/releases/latest/download/hematoma-linux-amd64.tar.gz | tar -xz hematoma
```

**On a Mac with Apple silicon, without Docker:**

```sh
mkdir -p ~/.local/bin ~/.local/share/hematoma
export PATH="$HOME/.local/bin:$PATH"
curl -fsSL https://github.com/imranbarbhuiya/hematoma/releases/latest/download/hematoma-macos-arm64.tar.gz | tar -xz -C ~/.local/bin hematoma
mv hematoma.env ~/.local/share/hematoma/env
cat > ~/Library/LaunchAgents/hematoma.plist <<END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>hematoma</string>
  <key>ProgramArguments</key><array><string>/bin/sh</string><string>-c</string>
    <string>cd "$HOME/.local/share/hematoma" &amp;&amp; set -a &amp;&amp; . ./env &amp;&amp; exec "$HOME/.local/bin/hematoma"</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>$HOME/.local/share/hematoma/log</string>
</dict></plist>
END
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/hematoma.plist
```

Turn on the daily backups too, as "Backups" in the README says. The service has them on. With Docker, add the second volume and the options. On a Mac, add `--backups "$HOME/.local/share/hematoma/backups"` in the plist. If the user has another disk or S3 storage, offer to use that.

If another program has port 7718, choose a free one with `--port`, or with `-p` for Docker, and use it from here on.

Then look: `curl -sS http://127.0.0.1:7718/agents.md` answers.

**On a server** it also needs a proxy with TLS in front of it. If there is one already, add Hematoma to it, and change nothing else there. If there is none, Caddy is the least work. The README has the settings for Caddy and for nginx. Then `https://errors.example.com/agents.md` answers from outside, and names that address.

## 4. Connect

The `hematoma` command is the same program as the server. On the computer where the project is, get it as in step 3 if it isn't there, and trade the password for a token of your own. The file with the password is `hematoma.env` from step 2, or `~/.local/share/hematoma/env` on a Mac without Docker:

```sh
set -a; . ./hematoma.env; set +a
hematoma connect ADDRESS --name "NAME OF THE AGENT AND THE COMPUTER"
```

`ADDRESS` is `http://127.0.0.1:7718`, or `https://errors.example.com` for a server. If the password is on a server, don't copy it: ask the user to open the address, log in and copy the prompt that the dashboard shows. It has a code for you.

## 5. Set up the project

Read `ADDRESS/agents.md` and follow it from step 2 on. It has everything for the project: the SDK, a test error, source maps, alerts, and how you wake up for new errors.

## 6. Tell the user

Say where Hematoma runs, where its password is, how to stop it, and where its data is: the Docker volume `hematoma`, `/var/lib/hematoma` or `~/.local/share/hematoma`. Say where the backups are. If others should get in, the user invites them under **People** in the dashboard.
