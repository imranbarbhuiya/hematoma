# MCP

Every Hematoma server is an MCP server too, at `/mcp`, with tools and events.

## Add it

You need a token. In the dashboard, open **Agents**: copying a line under **Connect by hand** puts a new one into it. A server without a password needs none, so leave the header out. For Cursor it goes into `~/.cursor/mcp.json`.

```sh title="Claude Code"
claude mcp add --transport http hematoma https://errors.example.com/mcp --header "Authorization: Bearer hma_…"
```

```toml title="Codex"
# In ~/.codex/config.toml, with the token in the environment variable HEMATOMA_TOKEN
[mcp_servers.hematoma]
url = "https://errors.example.com/mcp"
bearer_token_env_var = "HEMATOMA_TOKEN"
```

```json title="Cursor"
{
  "mcpServers": {
    "hematoma": {
      "url": "https://errors.example.com/mcp",
      "headers": { "Authorization": "Bearer hma_…" }
    }
  }
}
```

For everything else: the transport is streamable HTTP, and the header is `Authorization: Bearer hma_…`. Don't commit a file that has the token in it.

## Tools

| Tool | What it does |
|---|---|
| `list_projects` | The apps, with their DSN, key and repository |
| `create_project` | Adds an app and returns its DSN. Returns the one there is, if the name exists |
| `source_map_key` | What a build needs to upload source maps and debug files |
| `list_issues` | The issues with the latest errors first, 50 at a time. By project, words, state, environment, release or assignee |
| `get_issue` | An issue, what was done about it, and its newest error: the stack with source lines, the release, the request, and what happened just before |
| `get_error` | One error. With `raw`, all of it, exactly as it was sent |
| `find_errors` | The errors of one person, by their exact id or email address |
| `resolve_issue` | Once it is fixed. `in` says [in which release](/docs/issues#resolve): one that is known, `next` or `now` |
| `reopen_issue` | If it wasn't fixed, or should not be ignored any more |
| `ignore_issue` | For at most 168 hours or 10,000 more errors |
| `comment_issue` | Writes into the history of the issue, such as what the cause is |
| `assign_issue` | To a person by name, to `me` for who the agent works for, or to `nobody` |
| `link_issue` | To where the work goes on, such as a pull request |
| `add_alert` | Sends messages about issues to a webhook |
| `list_alerts` | Where messages go, and what went wrong with the last one |
| `delete_alert` | No more messages go there |

No tool deletes issues or projects. An agent sees the projects of [the person it works for](/docs/people#agents-belong-to-a-person).

`get_issue` leaves out who had the error, the headers and the variables. `get_error` with `raw` has them.

## Events

The server offers the events `issue.new`, `issue.came_back` and `issue.spiking`, for one project, one issue or all. An agent that supports MCP events subscribes to them and is woken by each one. They come by `events/stream`, or by `events/poll` for clients that ask from time to time. In Claude Code this is an experiment that you turn on:

```sh
CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1 claude
```

If your agent has no MCP events, [there are other ways](/agents/events).

## Versions

It speaks version 2026-07-28 of the protocol, and 2025-11-25 and 2025-06-18 for older clients. There are no sessions, so a restart of the server breaks nothing.
