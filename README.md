# Hematoma

An error tracker that keeps every error. It is one program of 6 MB with one SQLite file, written in [Blood](https://github.com/anomalyco/blood).

**Early.** It takes errors in, groups them into issues, and shows them in a dashboard. There is no release yet, no alerts, no source maps, and no way to delete errors. [docs/design.md](docs/design.md) has the plan.

## Try it

With [Blood](https://github.com/anomalyco/blood) 0.0.25:

```sh
blood build apps/hematoma --release -o hematoma
./hematoma
```

Open http://127.0.0.1:7718 and add a project. Then either:

- **An app with a Sentry SDK:** give it the DSN that the project shows. Nothing else changes.
- **Anything else:** send JSON. Every field is optional, and it can have others.

  ```sh
  curl http://127.0.0.1:7718/v1/errors -H 'Authorization: Bearer KEY' \
    -d '{"type":"Oops","message":"It broke","stack":"","user":"kim@example.com","release":"1.4.2"}'
  ```

To let others reach it, set a password, choose an address, and put a proxy with TLS in front of it:

```sh
HEMATOMA_PASSWORD='at least twelve characters' ./hematoma --address 0.0.0.0 --port 7718 --data /var/lib/hematoma.db
```

## What you get

- **Every error, exactly as it was sent.** An error that was answered with 200 is on the disk.
- **Issues that stay together.** Another line number, another customer or another depth of recursion does not make a new issue.
- **Search by person.** Type the id or email address of the customer who wrote to you, and get their errors.
- **"It came back."** A resolved issue opens again with its next error.
- **A colour for how fresh it is.** Each issue has a bruise: red within the hour, then violet, blue, green, and yellow after a month. The bigger, the more errors.

## How small, and how fast

Errors of one kind are nearly the same text, so each is stored as its difference from the first, and they are packed in groups. These are errors that the Sentry SDKs really send, from two small apps with 28 bugs between them, sent over HTTP on an M2 Mac mini:

| Errors | Sent by the SDK | In the file | Smaller | Stored per second |
|---|---:|---:|---:|---:|
| Node, 3,000 | 8,941 B each | 994 B each | 9.0× | 3,563 |
| Node, 30,000 | 8,983 B each | 622 B each | 14.5× | 3,291 |
| Python, 3,000 | 7,705 B each | 457 B each | 16.8× | 4,917 |
| Python, 30,000 | 7,697 B each | 410 B each | 18.8× | 3,776 |

"In the file" is the whole file divided by the number of errors, indexes included. Every error is read back and compared byte for byte. With few errors of a kind there is less to save: 300 Node errors became 3.9 times smaller. The apps and their visitors are made up, so expect other numbers from yours. To repeat it, with Node 24 and Python 3:

```sh
bench/errors/make.sh 30000
node bench/run.mjs ./hematoma bench/errors/node.jsonl
node bench/run.mjs ./hematoma bench/errors/python.jsonl
```

For the rows of 3,000, take the first 3,000 lines of each file.

## Licence

[MIT](LICENSE). Hematoma is not connected to Sentry.
