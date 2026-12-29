# People

Give everybody an account of their own, and choose which projects they see.

## Invite somebody

Open **People** in the dashboard, type a name, choose what they see, and send them the link yourself. It works once, for a week. They choose their own password, and are in. No mail server is needed.

Whoever knows `HEMATOMA_PASSWORD` is an owner, and invites the first people. Invite yourself first, as an owner, so that your name is on what you do. The password of the server goes on working, for when nobody else can get in.

A server without a password has no accounts, because only the same computer can reach it.

## Who may do what

| | Owner | Everybody else | An agent |
|---|---|---|---|
| Sees | All projects | All projects, or those you give them | What its person sees |
| Resolves, ignores, assigns, links and comments | Yes | Yes | Yes, but ignores only for a time |
| Merges issues and makes them on GitHub | Yes | Yes | No |
| Adds projects and alerts | Yes | Yes, alerts for all projects only if they see all | The same |
| Deletes alerts | Any | Their own, and those of their agents | Those that its person can |
| Connects agents | Yes | Their own | No |
| Deletes issues and projects | Yes | No | No |
| Invites people, reads the log, makes backups | Yes | No | No |

Who doesn't see a project doesn't learn that it exists: its issues answer 404.

## Agents belong to a person

An agent works for who connected it. It sees the same projects, and the history says so: “Claude Code for Kim resolved this in shop@2.9.0”. [What an agent can do](/agents#what-an-agent-can-do) has the rest.

## Change or remove somebody

Both are under **People**, and count at once. When you remove somebody, they and their agents are signed out, and their alerts end. What they wrote stays, with their name.

## A lost password

Under **People**, **New link** makes another link for somebody who is there already. They choose a new password with it. Their agents stay connected.

Everybody changes their own password under **Account**. That ends their other sessions.

## The log

Every issue has a history of its own: the comments, and who resolved, ignored, merged or assigned it. The page **Log** has the same for the whole server, with sign-ins, new people, agents, alerts and settings. Only owners see it.
