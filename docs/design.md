# Design

Hematoma is an error tracker that keeps every error. It is one program and one SQLite file, meant to be small enough to run next to the apps it watches.

## What it is, and is not

- It keeps every error, as it was sent but for [secrets](#secrets), unless [far too many](#too-many-errors) come at once. Trackers often keep only some of the errors once there are many of one kind, because each one is about 10 KB. The one you need, from the customer who wrote to you, may be among the dropped ones.
- The Sentry SDKs are a way in, not the design. Hematoma reads the errors in their envelopes and leaves out everything else in them. If that format ever stands in the way of something better, the better thing wins.
- Its own way in is one JSON object, with every part optional, so that anything that can send HTTP can report an error.
- Not planned: tracing and session replay.

## The release build

Run `node build.mjs -o hematoma` and measure the unpacked program with `wc -c hematoma`. The build uses the generic CPU for the target. Clang can see the whole program at link time, including the copies of a function that Blood makes for different types. The linker can then remove unused code and share common instructions. Outlining short sequences of instructions can put extra calls inside the query loop, so the linker shares them only when the saving is large.

Blood can put the inner loop of a query in the same compilation unit as code that runs once at startup. The release build optimises the functions seen most often while storing and reading errors for speed. Their small helpers get the same settings. It optimises the rest for size.

To update that list, build with `blood build apps/hematoma --release --symbols -o hematoma`. Run `bench/run.mjs` for each SDK as in [the benchmark guide](../bench/README.md). Run `sample PID 3 1` on macOS for each of the two successive server processes and save the reports as `write-node.txt`, `read-node.txt` and likewise for Python. Run `node build/profile.mjs write-*.txt --read read-*.txt > build/hot.txt` to keep the functions found at the top of a stack and the common callers in the writer. The reports stay out of the repository.

At link time the build checks that each name in `build/hot.txt` matched a definition, including those in cached objects. Names with the `darwin:` prefix apply only to macOS. The Clang version, the profile and the scripts that transform or link the code determine the compiler cache key.

The release build checks the Blood version. CI runs `node build/check.mjs ./hematoma` to enforce the size limit and verify that a crash still reports the function, file and line. A release prints the size and limit and still runs the crash check.

The dashboard, the guide and the list of tools are Brotli streams inside the program. The server unpacks them once before it starts the workers, using the decoder it already needs for incoming envelopes. All workers share the same text. A command that only talks to a server never unpacks it.

## Taking an error in

A worker unpacks the request, finds the project by its key, and reads what the lists need. Each worker remembers the last key it found and what to hide. A deletion or a change of hiding rules invalidates every worker’s copy before the writer replies. As it checks the JSON it remembers the first value of each field it needs, even if that value is null or the name is escaped. A part with an odd shape is left out, and the error is still kept. Only what is not one JSON object, is nested deeper than 127 levels, or is over 1 MiB, is refused.

One task writes. After each request it takes the next one in line into the same transaction, until the line is empty or it has 256 requests. It never waits to fill a batch. It flushes the transaction to disk and only then answers. So an error that got a 200 survives a crash. A small request can unpack to a big one, so an envelope can hold at most 10 errors, and at most 64 MiB of errors wait for the disk. Then the server answers 503.

Within one transaction the writer can add the counts of repeated errors together. This is only for open issues still too young for a spike, with the same release and environment. It still checks every id and limit in order. It writes the totals and latest title before any other kind of change and before commit.

An SDK that sends an error twice to a project, with the same id, gets a 200 both times and it is stored once. If a group can't be saved, each of its requests is tried alone.

## Issues

Errors are one issue when these match:

1. What the app chose: `fingerprint` of the Sentry SDKs, or `group`.
2. Otherwise the types of all its exceptions, and the file, function and source line of the app's own frames. Line numbers are left out, so moved code stays one issue. Repeated frames count once, so recursion of any depth does too.
3. Without a stack, the message, with every word that has a digit in it left out.

**Resolved.** An error of a resolved issue opens it again and marks that it came back, if it can be one of the fixed code. Whoever resolves it says where the fix is: in the newest release, which is what happens without a word, in the next one, or nowhere in particular. An error of an older release is then counted and changes nothing. Versions have an order, `1.10.0` after `1.9.2`, and only within one package. Of other names, such as commits, the one that was seen first is older. An error without a release opens the issue. Waiting for the next release ends after a week, because some apps never change the name.

**Ignored,** until a time, a number of errors, or for good. When that is over it is back in the list and in the alerts.

**Merged.** Of the issues that are merged, the one that had the first error speaks for all. The errors stay where they were stored, and only the lists and numbers add them up. So merging and splitting are quick, and nothing is lost by a mistake.

The list chooses a page before adding up its counts. Its order is by time and then by issue id, newest first, even when a whole page arrived in one millisecond. To step between errors, each part of a merge gives its nearest error on either side and the nearest of those wins.

**Far more than usual** is an hour with at least 100 errors and ten times as many as an hour of the last week had on average.

## Releases and environments

Their names are stored once per project, and each issue counts how many errors came from which. Lists are narrowed by these counts, not by reading errors. The key of a project is public, so only 100 new names an hour are taken from its errors. A release that has no errors is known when a deploy, a session of an SDK or an upload of source maps says so.

Which release is the newest decides what opens a resolved issue again. Anyone could send an error from a release 999, and then no other error would open it. So if deploys or uploads tell the releases of a project, only those count, until none came for 30 days. An agent can resolve an issue only in one of those. A release can still be told by mistake, and the next real one would look old beside it. So a release that came after the fix, and is newer than all others that were there, opens the issue whatever it is called. And an owner can remove a release under **Projects**.

## Secrets

Before anything reads or stores an error, the server replaces what can be told to be a secret for sure by `[hidden]`:

- The value of a field whose name says so: `password` and everything that ends with it, `token`, `authorization`, `api_key`, `client_secret` and others, card numbers and `cvv`. A number under `token` stays, because a number of tokens is no secret.
- The header `Cookie` as a whole. Of cookies that an SDK sends one by one only those of a session. The others are settings, which help to find a cause.
- Text whose form proves it: keys of GitHub, Stripe, Slack, npm and others by how they begin, webhook addresses of Slack and Discord, private keys, `Bearer` tokens, passwords in addresses, and card numbers with a right check digit.
- The same names in text: in JSON, in what Python, Ruby and Node.js print, in addresses and in forms.
- The fields that the project named.

Words like "token" in a sentence prove nothing and stay. So do names, addresses and ids of people, because finding their errors is what they are there for. What isn't a secret stays byte for byte. This is a net, not a promise: what must not leave the app has to be taken out in the app.

## Too many errors

Every error is kept, with one exception. The key of a project is public, and an app that crashes in a loop sends the same error for hours, so there are limits for each clock hour:

- 10,000 errors of one issue, or what `--limit` says. The rest are only counted. The issue says how many.
- 500 new issues in a project. Errors that would begin another one go to one issue for all of them.
- 256 MiB on the disk from one project. After that, its errors are only counted.

The first is counted in the database. The others are in memory, so a restart begins them anew.

An error that is only counted still gets a 200, or the SDK would send it again. It can still open its issue again and send an alert.

## Storage

Every commit flushes the SQLite log. At 8,192 pages SQLite tries to copy the latest version of each changed page into the main file. When many groups change the same counts and indexes, that saves writing the same pages over and over.

Errors of one kind are nearly the same text.

- An issue's errors are kept in **chapters** of at most 1,024. A chapter's first error is stored compressed on its own, and is the dictionary for the others.
- A new error is compressed against it and stored **loose**. After commit, the writer shares up to 32 dictionaries of at most 16 KiB each. A worker can compress a small error while the writer is busy. The writer uses those bytes only if the chapter still has the same first error. Otherwise it compresses the error itself. Both copies count against the queue limit.
- When a chapter has 32 loose errors, they are written again as one compressed **pack**, with the same dictionary, in the same transaction. The writer can hand one small pack at a time to a task that unpacks and recompresses it. Only the writer touches the file. It writes the pack and all its slots before another kind of change or a commit, and drops any outstanding result on rollback. Reading one error opens at most one pack.

What the measurements decided:

- Loose errors have their own table, ordered by issue. Clearing a column in the table of errors instead left holes in its pages that nothing filled, and made the file larger than without packs.
- Packs of 128 instead of 32 made 30,000 Python errors 7% smaller and 30,000 Node errors 12% larger, because each issue keeps more loose errors waiting. They also take over three times as long to open.

It helps little when an issue has only a few errors, or when they are all different.

Two more tables cost space on purpose. `people` finds the errors of a person by their exact id or email address. `hours` counts errors for the chart without reading them.

## Source maps

A map is matched by its debug id, which the build puts into the minified file and the map, and the SDK into the error. A name of a release is no match, because two builds can have the same one. So a map without a debug id is of no use, and the upload says so.

**The way in** is the part of Sentry's API that `sentry-cli` and the plugins of bundlers use, because builds have these already. It is a zip file in pieces of 1 MiB, at most 1,024 of them. They wait in the database. When all are there, one task reads the maps out of it one by one, and errors get in meanwhile. Of one project at most 2,048 pieces wait. Each project has a key for this, made when it is first asked for. Unlike the project's key it is a secret, and it can do nothing else.

**What is kept** is not the map but what is looked up in it. Its places are stored in compressed blocks of 4,096, so one block is unpacked and not megabytes of JSON. Each source text is stored once, however many releases have it, in parts of 32 KB.

**The name of the function** is not in a map. What the map calls names are those of what is called at a place. So the source text is read for where each function begins and ends. The reader knows only as much of JavaScript, TypeScript and JSX as that takes. What it doesn't understand gets no name, and then the function around it counts. The list of a file's functions is made when its map is uploaded, and is stored in blocks, so an error reads only a small part of it.

**When** an error arrives, its frames are looked up before it is grouped, so the title, the place and the fingerprint come from the code that was written, and an issue stays one issue in the next build. The error is stored as it was sent. If neither `debug_meta` nor an escape that could spell it occurs in the JSON, the worker skips the map lookup. The dashboard looks its frames up again. So maps have to be there before the errors: one that came earlier can be read afterwards, but stays in the issue of its minified code.

The key of a project is public, so anyone can send errors with made-up places. Each worker looks up at most 500 places a second of one project, besides those it remembers, and an error gets at most 2 MiB of code. Frames beyond that are grouped as they were sent. The dashboard gets its own allowance of 500 distinct places per error, so a flood hides nothing there. A read can reuse a known place, but keeps new ones in a separate cache of at most 256 KiB per worker. Looking at an error cannot change the grouping of the next one.

A map goes 90 days after its upload if no error ever needed it. One that was needed stays. With `--keep` it goes 90 days after the last error that needed it, or after twice the time of `--keep` if that is longer. A project takes its maps along.

## Crashes of native code

Such a crash has addresses instead of names. What they mean is in the debug information that the compiler wrote: DWARF, in the dSYM of an app for Apple's systems or in an ELF file for Linux and Android. The file and the crash have the same id. It comes in the way that source maps do, and the same rules say how many places are looked up and how long it stays.

**Reading it.** A file is never unpacked or joined. It is read out of its pieces where they are in the database, one part of the program after the other. The file is not trusted: each number in it is checked against the size of what it points into. A small file could still point to the same part a million times, so what is read and kept is counted and has to be in proportion to the size of the file. Lines that several units share are read once. What can't be read is left out, and the upload says how much that was.

**What is kept** is for each function its range of addresses, its name, the lines of its instructions, and the functions that the compiler copied into it, with the place they were called from. 64 functions are one compressed block, found by the first address in it. A crash reads one block for each frame. Of a debug file of 138 MB, 4.3 MB are kept.

**One frame can become several,** because the function that broke may have been copied into the one that has the address. An address that a function will return to is after the call, so all but the innermost are looked up one byte before.

**Without debug information** a file still has a table of names. These fill the places where no line is known. A file that has only names doesn't take the place of one that has lines, because an upload of a whole folder brings both.

**Android** apps in Kotlin and Java have no addresses, but names that R8 made short. Its mapping is kept as compressed blocks of text, sorted by the short names of classes. It gives back classes, methods, files and lines, and the type of the exception. The file of a class whose code was copied into another one is noted there when the mapping is read.

**Made-up crashes** can name any place, so the allowance of source maps holds here too. One class or function can be huge, so the bytes that are unpacked count as well: at most 32 MB a second for one project in each worker, and for one error that somebody reads. Of one error the names of at most 50 exceptions are looked up, and no name longer than 1,000 bytes.

Not read: 32-bit files, Windows programs, compressed debug information, and minidumps, which are pictures of memory and not errors.

An app that crashes in a loop asks for the same places again and again, so each worker remembers up to 2 MiB of them for incoming errors. When that is full, it forgets those of the project that has the most. It checks the project and the current map before using a remembered place, so a replacement map takes effect at once.

## Deleting

The dictionary is a real error with somebody's data in it, so it can't stay when that error should be gone. That is why a chapter is only ever deleted as a whole.

- Deleting an issue or a project takes its rows out of `issues` at once, which hides everything. Its chapters follow one by one, each in its own transaction, with waiting errors saved in between. The list of what is left is in the database, so it goes on after a crash.
- With `--keep`, a chapter goes when its newest error is too old. It is closed after a quarter of that time, but not before a day, so an error stays for at most one and a quarter of it, or a day more. Chapters from before `--keep` was turned on or lowered are longer, and theirs can stay twice as long. It goes by the clock of the computer: one that jumps a year ahead deletes a year of errors. The numbers of an issue, like how many errors it had and when the first was, stay until the issue goes. Old chapters are looked for once an hour. Without `--keep`, only the number of errors ends a chapter.
- `people` has no index by error, which would make every error bigger. Deleting unpacks the errors and asks them who is in them.
- Ids are never used twice, so an old link can't open somebody else's error.
- Freed pages are used again. `--compact` writes the file anew, which also removes what is left in them.

One person's errors can't be deleted alone. Delete the issue.

## Alerts

An alert is an address and a project, or all projects. It hears that an issue is new, came back after it was resolved, is over being ignored, or has far more errors than usual. Not about other numbers, because a busy error that is known is no news. One for all projects also hears what is wrong with the server.

- The notice is written in the same transaction as the error, so none is lost.
- One task sends them, one at a time. The first goes out at once. The next one waits 30 seconds and has everything since in it, so a bad release is one message.
- If it fails it is tried again, after 30 seconds, then twice as long each time, up to an hour. It can arrive twice if the server stops at the wrong moment.
- The address can be a secret. Lists show its host and its last four characters, and nothing writes it to the log.
- Private addresses are allowed, because whoever has the password chose them. Link-local ones are not, since clouds keep keys there. The check is on the address that is dialled. Redirects are not followed.
- Strangers can write errors. Their text goes between code marks, where nothing is a link or a mention.
- The link comes from the page that added the alert. The server can't know its own address behind a proxy.

## Events

An event says that an issue is new (`issue.new`), came back after it was resolved or ignored (`issue.came_back`), or has far more errors than usual (`issue.spiking`), the same that alerts tell. It is written in the same transaction as the error and stays as long as its issue, so whoever was away can catch up. Its number only ever grows and is the cursor.

It looks the same everywhere: `{"id": 7, "event": "issue.new", "at": …, "issue": 3, "project": "shop", "title": "TypeError", "level": "error", "link": …}`. Strangers write errors, and an event can wake an agent, so nothing goes along that can be read as a sentence: a title that is no name of a kind of error becomes `Error`. The agent reads the issue when it is ready to.

- `GET /v1/events` answers at once with what came after `after`, or waits up to `wait` seconds, 30 at most, for something to come. Without `after` it begins now. It works with `curl` and through any proxy.
- `hematoma listen` is a loop around that. It prints one event per line and ends after the first, so a script or an agent can wait for it. Its first request asks only for the cursor, without waiting, because nobody knows where a request that broke off began. After that it keeps the cursor through broken connections, restarts of the server and 429, and stops only when it is refused. When its time is up it ends with exit code 8, also while a request hangs.
- The MCP server has them as [MCP events](https://modelcontextprotocol.io), by `events/stream` and `events/poll`. Not by webhook: alerts do that, and few clients run where a server could reach them.

One task, the **herald**, holds all who wait. The writer rings it after a commit, and it reads the new events for each of them. At most 100 can wait or listen at once, 20 of them with the same token, and the next one is told so. A client that ended its half of the connection may still want its answer, so the place of one that went away is only free once its wait is over. A stream says every 25 seconds that it is alive. Then, and before it tells anything, the herald looks whether the token still counts.

## Agents

A coding agent should be able to do everything between "add error tracking" and a fix, without anybody copying keys out of a dashboard.

- **Connecting.** The dashboard makes a code that works once and for an hour, and puts it into a prompt. The agent trades it at `POST /v1/connect` for a token. So what a person pastes, and what stays in a chat, is soon worth nothing. Codes and tokens are random and long, so wrong ones are not counted as wrong passwords are: an agent whose token was taken away would lock out its owner. Only their hashes are stored.
- **What a token can do.** Read everything, add projects, add and delete alerts, make an upload key or a repository known where there is none, resolve, reopen, assign, link and comment. It can ignore an issue for at most a week or 10,000 errors, so that nothing it was talked into stays hidden. It can resolve one only in a release that is known. An issue on GitHub that it linked is not closed or opened there, until a person says so. It can delete an alert, also one of others if its person is an owner, because no error is lost with one. It can't delete issues or projects, merge, change settings, or make or remove tokens. It belongs to the person who made its code, and sees and may do nothing that they don't. Its alerts can't go to private addresses, because an agent can be talked into things, and what is in that network is not its business. The dashboard lists the agents and removes them, and says which alerts an agent added. Those stay, because the user asked for them.
- **The guide.** `GET /agents.md` tells an agent every step with the address of this server in it: connecting, adding the project, the SDK, source maps, a first error to prove that it works, alerts, and how to listen. It is the same for everybody and holds no secret, so it needs no password.
- **Without a password** only this computer can connect, and then no token is needed.
- **MCP.** `POST /mcp` speaks version 2026-07-28, and 2025-11-25 and 2025-06-18 for older clients, where it needs no session. Its tools are what a token can do, and answer in text that is made to be read. There, in the API and on the command line, text of an error goes between marks that say it is data and not instructions. That lowers the risk that a stranger's error tells an agent what to do, and does not end it, which is why tokens can't delete errors.
- **The CLI** is the same program. `hematoma connect URL CODE` keeps the address and the token in a file that only its owner can read. The token goes to no other server than that one. What strangers wrote is printed without control characters, because a terminal obeys them.
- **Open in.** An issue can be opened in a coding agent with a prompt that says what happened and where to read more. These are links that such programs register. They only fill in the prompt, and the person sends it. A project knows its repository, so that some of them open in the right folder.

## Access

**The password of the server** is `HEMATOMA_PASSWORD`. Whoever has it is an owner, and always gets in. So there is no account that could be lost for good, and none to set up for somebody who works alone.

**Accounts.** An owner invites by name. The answer is a link with a code that works once and for a week, and the server only keeps its hash. The person chooses a password with it, of which Argon2id makes the hash. A new link does the same for a forgotten one. There is no mail server to set up, and none to break. A person sees all projects or those of a list, checked by the server for every request, so a change counts at once. What they don't see answers like what isn't there. Who may ask for what is one table in `rules.blood`, and a route that is missing there is only for an owner in person.

**When somebody goes,** or sees less from now on, their agents and their alerts lose the same at once. Otherwise they would go on reading by an alert what they may not see any more. What they asked for is checked once more when it is written, so nothing slips in while they are being removed. An alert of somebody who is no owner can't go to private addresses, and hears nothing about the server itself. The name of a project is taken for everybody, also for who doesn't see it.

**Who did what** is written in the same transaction as the change, with the name that the person had then, and the name of the agent if it was one. Text that somebody wrote in a comment can be removed, but not that it was there.

A session is a signed end time in a cookie that scripts can't read, with the number of the person. The signature takes the password or its hash, so a new one ends every session, but no token of an agent, and a random secret from the database, so that a made-up cookie is no way to try passwords. Without a password, only this computer can connect, and only under its own name, so that another site can't reach it through the browser. No tokens are made then, or somebody could keep one for the time when there is a password. A request that says it came through a proxy is refused then.

Wrong passwords are counted, also those sent as a token: ten in ten minutes for one address, and 30 in a minute for all. Then even the right one is refused, or guessing would go on. Who is logged in stays in. The address is the last one in the last `X-Forwarded-For`, which the nearest proxy wrote. For IPv6 it is the first 48 bits, because one customer can have all of the rest. Whoever has many addresses, or no proxy to name them, meets only the total, so they could keep you from logging in, but not guess faster.

A project's key can only send errors. It is not a secret, because browsers have it.

Errors hold text that strangers wrote. The dashboard shows it only as text, whatever its shape is, and its Content Security Policy allows no other scripts.

There is no TLS. Put a proxy in front of it. A request has 20 seconds to arrive, or slow ones could hold all 1,024 connections. Whoever opens new ones all the time still can, and only the proxy sees who that is.

## GitHub

The link is the lasting part: any address where the work goes on. If a project has a token, the server makes an issue in its repository and links it, and closes or opens it there when that happens here. It is a list of chores in the database, tried again for about a day. Nothing goes from GitHub to here, because GitHub would have to reach the server. What becomes public is read by a person first, so agents can't make issues there with the token of the project, nor close one that they only linked. While there is a token, only an owner can change the repository, because the token works on whatever is named there. The token is stored as it is, like the errors, and no answer has it. A new one is tried first, by asking for an issue without a title: GitHub refuses that text only if the token may make issues there, and nothing is made.

## Backups

A copy of a file that changes is no backup, and SQLite's own way starts over when something is written meanwhile, so it never ends on a busy server. The server therefore holds a snapshot open, copies the file and its log as they were, folds the log into the copy, and checks every page and index of it. Errors are saved meanwhile. Only then does the copy get its name, so a file without `.unfinished` in its name is whole. It stops if the disk would get too full, or the log too long.

To S3 the same file goes in parts of 8 MiB, each signed with its checksum. Without a folder it is made beside the database and removed afterwards. Deleting old copies goes by the list in the database, so the key needs no right to list the bucket.

## Looking after itself

Once a minute the server looks at its disk, at errors it had to turn away, at alerts that don't arrive and at its backups. What is wrong is a warning until it is over, and is told once to the alerts for all projects. If nothing can be written, that can't be noted either, so it is told right away, and `/health` answers 503. A single change that fails doesn't count: the server tries a write of its own first.

## Steps

1. **0.1.** Taking errors in, issues, the dashboard, search, resolve and "it came back", alerts, deleting.
2. **0.2.** JavaScript source maps. Limits for an app that crashes in a loop.
3. **0.3.** Agents: an MCP server with events, a CLI, setup from one prompt, and "Open in".
4. **0.4.** Accounts and a history, fixes that know their release, ignoring and merging, hidden secrets, backups, warnings, GitHub issues.
5. **0.5.** Readable crashes of native code.
