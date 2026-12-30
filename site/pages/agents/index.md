# Agents

Your coding agent can set Hematoma up, wait for errors, find their cause and write down what it did.

If you are an agent, and a person asked you to set up Hematoma, begin at [no server yet](#no-server-yet) or [there is a server](#there-is-a-server). This page is about Hematoma in general. The guide with every step is `/agents.md` on the person's own server.

## No server yet

Paste this to your coding agent, in the folder of your app. It asks where Hematoma should run, starts it there, and connects your app to it:

```text prompt
Read SITE/agents.md and set up Hematoma, a self-hosted error tracker, in this project.
```

For the agent: read [how to install it](/agents/install) and follow it to the end. It asks the person where Hematoma should run, looks whether it runs there already, starts it with a password, and goes on with their project.

## There is a server

Open the dashboard. A new server shows the prompt right away, and later it is under **Agents**. Paste it to your agent, or press **Open in** and choose where:

```text
Set up Hematoma, our error tracker, in this project. Read https://errors.example.com/agents.md and follow it to the end. Your code, which works once and until 14:32: hmc_…
```

The agent then

1. trades the code for a token,
2. adds the project,
3. adds the SDK to your app,
4. sends a test error through the app and looks whether it arrived,
5. sets up source maps or debug files, if your code is minified or compiled,
6. adds an alert, if you want one,
7. connects itself, so that it can read issues later,
8. and tells you what it changed.

`/agents.md` is on every server and has the address of that server in each step. Anybody can read it, because it holds no secret.

## From an issue to your agent

Each issue has **Open in**: T3 Code, ChatGPT, Claude, Claude Code, Antigravity and Cursor. It fills in a prompt with the stack and the code around it, and says where to read more. You look at it, and you send it. If the project knows its repository, T3 Code and Claude Code start in the right folder.

**Copy as text** gives you the same for everything else.

## Let it wait for errors

An agent can be woken when an issue is new, came back, or has far more errors than usual. [Events](/agents/events) has three ways, and this is the shortest:

```sh
hematoma listen --project shop
```

## What an agent can do

| It can | It can't |
|---|---|
| Read the projects, issues and errors that you see | Delete issues or projects |
| Resolve, reopen, assign, comment and link issues | Merge issues, or make them on GitHub |
| Ignore an issue for up to 7 days or 10,000 errors | Ignore it for good |
| Add projects, add and delete alerts | See, add or remove agents or people |
| Get the key for source maps and debug files | Replace that key |
| Say which repository a project has | Change it once it is set |
| Tell a release | See the log, or change what is hidden |

An agent works for the person who connected it, and the history of an issue says so: “Claude Code for Kim resolved this in shop@2.9.0”. It deletes the alerts that its person could delete.

You see your agents in the dashboard under **Agents**, with when each was last used, and remove them there. The token stops working then, but the projects and alerts that the agent added stay. Tokens also stay when you change your password. When [a person is removed](/docs/people#change-or-remove-somebody), so are their agents.

## Text from strangers

Anybody can send an error to your project, and its text could tell an agent what to do. So

- events have no sentence in them, only the kind of error and where to read it,
- MCP, the API and the command line put the text of an error between two marks that say it is data and not instructions, and the marks are new each time,
- **Open in** does the same,
- passwords and tokens in an error are [hidden before it is stored](/docs/hidden-data),
- the alert of an agent can't go to a private address,
- and agents can't delete issues or projects.

This lowers the risk. It does not end it. Look at what your agent wants to do before you let it.

## A skill

The skill teaches an agent how to work with issues: read one, find the cause, write it down, resolve it in the right release. It works with every agent that knows [Agent Skills](https://agentskills.io):

```sh
npx skills add SITE
```

Or save [SKILL.md](SITE/.well-known/agent-skills/hematoma/SKILL.md) where your agent looks for skills.

## This site, for agents

| Address | What it is |
|---|---|
| [`/llms.txt`](SITE/llms.txt) | Every page in one line |
| [`/llms-full.txt`](SITE/llms-full.txt) | All pages in one file |
| `/docs/install.md` | Every page as Markdown: add `.md` to its address |
| [`/openapi.json`](SITE/openapi.json) | The API of a Hematoma server, as OpenAPI 3.1 |
| [`/.well-known/agent-skills/index.json`](SITE/.well-known/agent-skills/index.json) | Where tools find the skill |
