# Security

What protects your errors, what doesn't, and how to report a problem.

## The file

Errors are stored as plain text, and they hold data of your customers. Only the user who runs Hematoma can read the file. Protect it, and every copy of it, like the rest of their data.

## The password

There is one for everybody. After 10 wrong ones within ten minutes, an address has to wait, and all addresses together can try 30 in a minute. For that, your proxy has to send `X-Forwarded-For`. A session in the browser ends after 30 days, or when the password changes.

Without a password only the same computer can connect, and a request that says it came through a proxy is refused.

## Keys and tokens

| What | Begins with | What it can do | Secret |
|---|---|---|---|
| Key of a project, in its DSN | | Send errors | No |
| Upload key | | Upload source maps | Yes |
| Code for an agent | `hmc_` | Be traded for a token, once, for an hour | Yes |
| Token of an agent | `hma_` | [Read and add, but not delete errors](/agents#what-an-agent-can-do) | Yes |

Of codes and tokens only the hashes are stored. You remove an agent in the dashboard under **Agents**. A new password doesn't do that.

## Text from strangers

The key of a project is public, so anybody can send an error, and its text can say anything. In the dashboard it can't run or load anything. In Slack and Discord it stands between code marks, where nothing is a link or a mention. For agents it stands [between marks that say it is data](/agents#text-from-strangers).

## TLS

Hematoma has none for its own dashboard, so [put a proxy in front of it](/docs/install#a-proxy-with-tls). What it sends itself, such as alerts and the `hematoma` command, goes over TLS 1.3 from Blood, which nobody has audited yet.

## Report a problem

Please use [a private advisory](https://github.com/imranbarbhuiya/hematoma/security/advisories/new) on GitHub.
