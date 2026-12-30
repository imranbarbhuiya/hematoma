# Measuring Hematoma

Use an idle machine, Node 24, Python 3 and a C compiler. Build each revision with Blood 0.0.25 and keep the two executables. Run the scripts from the root of the newer checkout. Generate the errors once so that both programs see the same bytes.

```sh
# Run this in each checkout, naming the outputs before and after.
blood pkg fetch
if test -f build.mjs; then
  node build.mjs -o hematoma
else
  BLOOD_CPU=generic MACOSX_DEPLOYMENT_TARGET=15.0 blood build apps/hematoma --release -o hematoma
fi
wc -c ./before ./after

bench/errors/make.sh 30000
for sdk in node python; do
  head -3000 bench/errors/$sdk.jsonl > bench/errors/$sdk-small.jsonl
done
```

For each workload, alternate the executables three times. Compare the middle result of each column. A slow readback can take longer than sending all the errors.

## Storing and reading

```sh
for round in 1 2 3; do
  for binary in ./before ./after; do
    for sdk in node-small python-small node python; do
      echo "$round $binary $sdk"
      node bench/run.mjs "$binary" "bench/errors/$sdk.jsonl" 64
    done
  done
done
```

Each run starts empty. The client sends one SDK error per HTTP envelope. It stops the server, measures the entire database and restarts the server to read every error by id. Each answer must match one of the remaining inputs byte for byte.

## Latency and CPU under load

```sh
for round in 1 2 3; do
  for binary in ./before ./after sink; do
    for sdk in node python; do
      echo "$round $binary $sdk"
      node bench/load.mjs "$binary" "bench/errors/$sdk.jsonl" 64
    done
  done
done
```

The driver compiles [load.c](load.c) and builds the requests before it starts the clock. Each sender waits for the full answer on its own connection. The median and p99 include the wait for a durable HTTP acknowledgement. With `sink`, the same senders talk to a local HTTP server that consumes each body and replies immediately. This measures how much faster the client could go.

For Hematoma the driver also checks the ids, kills the server and counts the recovered rows. CPU is process time per error in microseconds. RSS is resident memory just after the last answer. Its growth per error divides the change since project creation by the number of errors. This includes caches and allocator retention. It cannot tell how much memory was allocated and freed along the way.

Set `COMMITS=1` to include the difference in the commit counter. To see where more senders stop helping, vary the last argument. Raise the open-file limit if necessary.

```sh
ulimit -n 2048
head -10000 bench/errors/node.jsonl > bench/errors/node-medium.jsonl
for round in 1 2 3; do
  for senders in 32 64 128 256; do
    for binary in ./before ./after; do
      COMMITS=1 node bench/load.mjs "$binary" bench/errors/node-medium.jsonl "$senders"
    done
  done
done
```

## Large files, source maps and upgrades

```sh
node bench/large.mjs ./before ./after
for round in 1 2 3; do
  node bench/maps.mjs ./before
  node bench/maps.mjs ./after
done
node bench/upgrade.mjs ./previous ./after
HEMATOMA_PREVIOUS=./previous node --test-force-exit --test-name-pattern='concurrent envelopes|survives kill' apps/hematoma/tests/http.mjs ./after
```

- `large.mjs` writes a project through the server and copies its issues, people, labels and packed and loose errors to make a million errors across 10,000 issues. It takes three turns per binary on copies of the same file with a warm OS cache. Startup ends at the first successful health check. The first page measures the dashboard's initial API calls through JSON decoding. Browser painting is outside the timer. Each warm endpoint gets 31 requests per turn.
- `maps.mjs` times upload through readiness, ingestion and fetching errors with eight mapped frames. It checks the issue counts, the sent frames, and the original functions and source lines.
- For `previous`, use the executable from `v0.4.0`. The upgrade check continues two copies of its file with the same events. It checks redaction, bytes, order, grouping, issue state, counts and SQLite integrity after a forced stop.

## Sampling a running writer on macOS

Use a build with symbols only for the profile. Attach to the server started by the load driver. Keep the unsampled release build for timing.

```sh
blood build apps/hematoma --release --symbols -o profiled
node bench/load.mjs ./profiled bench/errors/node.jsonl 64 &
driver=$!
until server=$(pgrep -P "$driver" -x profiled); do
  kill -0 "$driver" || break
  sleep 0.05
done
if [ -n "$server" ]; then
  sleep 0.45
  sample "$server" 3 1 -file writer.txt
fi
wait "$driver"
```
