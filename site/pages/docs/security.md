# Security

What protects your errors, what doesn't, and how to report a problem.

## The file

Errors are stored as plain text, and they hold data of your customers. Passwords, tokens and card numbers are [hidden before they are stored](/docs/hidden-data). Only the user who runs Hematoma can read the file. Protect it, and every copy of it, like the rest of their data.

## Passwords

Everybody has [an account](/docs/people) with a password of their own, of at least 12 characters. The server keeps only its Argon2id hash. The password of the server, `HEMATOMA_PASSWORD`, is that of an owner.

After 10 wrong ones within ten minutes, an address has to wait, and all addresses together can try 30 in a minute. For that, your proxy has to send `X-Forwarded-For`. A session in the browser ends after 30 days, or when the password changes.

Without a password for the server only the same computer can connect, and a request that says it came through a proxy is refused.

## Who sees what

Somebody who isn't an owner sees the projects that an owner gave them, and so do their agents. The rest answers as if it was not there. Only an owner in person deletes issues and projects. [The log](/docs/people#the-log) has what everybody did.

## Keys and tokens

| What | Begins with | What it can do | Secret |
|---|---|---|---|
| Key of a project, in its DSN | | Send errors | No |
| Upload key | | Upload source maps and debug files | Yes |
| Link of an invitation | `hmi_` | Set the password of one person, once, for a week | Yes |
| Code for an agent | `hmc_` | Be traded for a token, once, for an hour | Yes |
| Token of an agent | `hma_` | [What its person can do](/agents#what-an-agent-can-do), but not delete errors | Yes |

Of these, only the hashes of codes, links and tokens are stored. You remove an agent in the dashboard under **Agents**. A new password doesn't do that, but removing its person does.

The token for GitHub of a project is in the file as it is, because Hematoma has to use it. Give it [one repository and one permission](/docs/issues#github).

## Text from strangers

The key of a project is public, so anybody can send an error, and its text can say anything. In the dashboard it can't run or load anything. In Slack and Discord it stands between code marks, where nothing is a link or a mention. For agents it stands [between marks that say it is data](/agents#text-from-strangers).

## TLS

Hematoma has none for its own dashboard, so [put a proxy in front of it](/docs/install#a-proxy-with-tls). What it sends itself, such as alerts and the `hematoma` command, goes over TLS 1.3. The dashboard has a `Content-Security-Policy`, and loads nothing from other hosts.

## Report a problem

Please use [a private advisory](https://github.com/imranbarbhuiya/hematoma/security/advisories/new) on GitHub.
