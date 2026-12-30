# Command line

The program that runs the server is also the command that asks it.

## Connect

```sh
hematoma connect https://errors.example.com hmc_…
```

The code comes from the dashboard, under **Agents**. The command trades it for a token and saves it in `~/.config/hematoma/server.json`, which only you can read. Every other command uses it. `--name` says who this is in the list of agents.

- **With the password of the server:** set `HEMATOMA_PASSWORD` and leave the code out.
- **A server without a password:** leave the code out.
- **In a script or a build:** set `HEMATOMA_URL` and `HEMATOMA_TOKEN`. They win over what is saved.

## Commands

| Command | What it does |
|---|---|
| `hematoma projects` | Lists the projects with their id and DSN |
| `hematoma project NAME` | Adds a project, or finds it, and prints its DSN. `--repo` says which repository it is |
| `hematoma issues` | Lists open issues, or those that are `--resolved` or `--ignored`. `--project NAME`, `--environment NAME`, `--release VERSION`, `--assignee WHO` and `--words WORDS` choose some. `WHO` can be `me` or `nobody` |
| `hematoma issue ID` | An issue, what was done about it, and its newest error, as text |
| `hematoma error ID` | One error, as text |
| `hematoma find WHO` | The errors of a person, by exact id or email address. Also one error, by the id that its SDK gave it |
| `hematoma resolve ID` | [Resolves an issue](/docs/issues#resolve), and says what opens it again. `--in` names a release, `next` or `now` |
| `hematoma ignore ID` | [Ignores it](/docs/issues#ignore) `--for` a time such as `3d`, or for so many more `--errors` |
| `hematoma reopen ID` | Opens it again |
| `hematoma assign ID WHO` | Says who takes care of it. `me` and `nobody` work too |
| `hematoma comment ID TEXT` | Writes into its history |
| `hematoma link ID URL` | Links it to where the work goes on, such as a pull request |
| `hematoma release VERSION` | Tells the server about [a release](/docs/issues#releases) of `--project NAME` |
| `hematoma upload-key PROJECT` | Prints what a build needs to upload [source maps](/docs/source-maps) and [debug files](/docs/native-crashes) |
| `hematoma alert URL` | Adds an [alert](/docs/alerts). `--project NAME`, or all |
| `hematoma alerts` | Lists the alerts with their id |
| `hematoma delete-alert ID` | Deletes an alert |
| `hematoma status` | [How the server is](/docs/monitoring), for who sees all projects |
| `hematoma backup` | Starts [a backup](/docs/backups). With the password only |
| `hematoma listen` | Waits for an event |

Those that list or show something take `--json`, and then print what [the API](/api) answers.

## Listen

```sh
hematoma listen --project shop --event new --timeout 30m
```

| Option | What it does |
|---|---|
| `--project NAME` | Only this project |
| `--event new`, `--event came_back`, `--event spiking` | Only this kind |
| `--issue ID` | Only this issue, for example to hear whether a fix holds |
| `--count N` | Ends after so many events. After 1 without this |
| `--follow` | Never ends |
| `--timeout TIME` | Gives up after `30s`, `30m` or `2h`, with exit code 8 |
| `--after ID` | Begins after the event with this id. 0 is all there are |

Events go to the output, one line of JSON each. Everything else goes to the error output.

## Exit codes

| Code | What it means |
|---|---|
| 0 | Done |
| 1 | It didn't work, and one sentence says why |
| 8 | The time of `--timeout` was up |
| 130 | You pressed Ctrl+C |
