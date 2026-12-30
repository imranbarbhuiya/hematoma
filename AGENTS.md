# Working on Hematoma

- `docs/design.md` is the contract. Change it together with the code.
- Blood is young, so never write it from memory: read `share/skill/SKILL.md` of the installed toolchain and look signatures up in `share/skill/std.sig` and `pkg.sig`.
- A trap stops the whole server. For anything an app sends, use `get_view`, `checked_add` and `?`, and `std.SecureMap` for its keys.
- An odd part of an error is left out. The error is never refused for it.
- Never publish a number without the command that produces it.
- A test must be able to fail: break the code once and see it.
- A new route needs a line in `rules.blood`. Without one only an owner in person has it.
- Errors hold personal data. Commit generated ones only as scripts, never as files, and never commit samples from elsewhere.

- A change of the tables, or of what `people` finds in an error, needs a new `FORMAT`.
- To release: set the version in `main.blood` and both `package.blood`, write `CHANGELOG.md`, and push the tag. The release stays a draft until you publish it.

`pkg/core` reads, groups, stores and deletes errors. `apps/hematoma` is the server. After a change in `apps/hematoma/web` or `apps/hematoma/tools.json`, run `node apps/hematoma/embed.mjs`.

`site` is the website. `npm ci --prefix site`, then `node site/build.mjs URL` makes `site/dist`, and `node site/serve.mjs` shows it. `npm run deploy --prefix site` builds it for https://hematoma.parbez.me, checks it and puts it there. The home page has its text twice: `home.mjs` for people and `pages/index.md` for agents. After a change of the API, a command, a tool or the text of errors, `site/check.mjs` says what the website has wrong.

```sh
blood check && blood lint && blood test pkg/ apps/
node build.mjs -o hematoma
node build/check.mjs ./hematoma
node --test-force-exit apps/hematoma/tests/http.mjs ./hematoma
node --test-force-exit apps/hematoma/tests/agents.mjs ./hematoma
node --test-force-exit apps/hematoma/tests/cli.mjs ./hematoma
node --test-force-exit apps/hematoma/tests/people.mjs ./hematoma
node --test-force-exit apps/hematoma/tests/guard.mjs ./hematoma
node --test-force-exit site/check.mjs ./hematoma
```
