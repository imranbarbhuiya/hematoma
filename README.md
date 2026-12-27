# Hematoma

An error tracker that keeps every error. It will be one program with one SQLite file, written in [Blood](https://github.com/anomalyco/blood), and your apps report to it with the Sentry SDKs they already have.

**Not usable yet.** So far this repository holds the measurement that decides whether the idea works. The plan is in [docs/design.md](docs/design.md).

## Does the idea work?

Errors of one kind are nearly the same text, so Hematoma stores each one as its difference from the first and packs them in groups. These are errors that the Sentry SDKs really send, from two small apps with 28 bugs between them, on an M2 Mac mini:

| Errors | Sent by the SDK | In the database | Smaller | Stored per second |
|---|---:|---:|---:|---:|
| Node, 3,000 | 8,872 B each | 876 B each | 10.1× | 8,966 |
| Node, 30,000 | 8,958 B each | 543 B each | 16.4× | 8,236 |
| Python, 3,000 | 7,635 B each | 419 B each | 18.2× | 14,408 |
| Python, 30,000 | 7,656 B each | 388 B each | 19.6× | 12,353 |

"In the database" is the whole file divided by the number of errors, indexes included. Every error is read back and compared byte for byte. It gets better with more errors of one kind, and is worse with few: 300 Node errors became 4.4 times smaller. The speed is that of the storage alone, 100 errors to a transaction, without a network in front of it.

The apps and their visitors are made up, so expect other numbers from yours. To repeat it, with Blood 0.0.25, Node 24 and Python 3:

```sh
bench/storage/errors/make.sh 30000
blood build bench/storage --release -o storage
./storage node.db bench/storage/errors/node.jsonl
./storage python.db bench/storage/errors/python.jsonl
```

For the rows of 3,000, take the first 3,000 lines of each file.

## Licence

[MIT](LICENSE). Hematoma is not connected to Sentry.
