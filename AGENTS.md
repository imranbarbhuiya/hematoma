# Working on Hematoma

- `docs/design.md` is the contract. Change it together with the code.
- Blood is young, so never write it from memory: read `share/skill/SKILL.md` of the installed toolchain and look signatures up in `share/skill/std.sig` and `pkg.sig`.
- A trap stops the whole server. For anything an app sends, use `get_view`, `checked_add` and `?`, and `std.SecureMap` for its keys.
- Never publish a number without the command that produces it.
- A test must be able to fail: break the code once and see it.
- Errors hold personal data. Commit generated ones only as scripts, never as files, and never commit samples from elsewhere.

`blood check`, `blood lint`, then `bench/storage/errors/make.sh 300` and the measurement in `bench/storage`.
