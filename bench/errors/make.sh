#!/usr/bin/env bash
# Writes node.jsonl and python.jsonl, COUNT errors each, next to this script. Needs Node 24 and Python 3.
set -euo pipefail
cd "$(dirname "$0")"
count=${1:-3000}

npm ci --silent
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install --quiet --requirement requirements.txt

wait_for() { until curl -s -o /dev/null "http://127.0.0.1:$1/names"; do sleep 0.1; done; }

node_errors() (
  sink=7931 shop=7932
  trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
  node sink.mjs $sink node.jsonl & sink_process=$!
  wait_for $sink
  DSN=http://key@127.0.0.1:$sink/1 PORT=$shop node shop.mjs 2>/dev/null & shop_process=$!
  wait_for $shop
  PORT=$shop N=$count node visitors.mjs
  kill $shop_process
  wait $shop_process
  curl -s http://127.0.0.1:$sink/stop
  wait $sink_process
)

python_errors() (
  sink=7933
  trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
  node sink.mjs $sink python.jsonl & sink_process=$!
  wait_for $sink
  DSN=http://key@127.0.0.1:$sink/2 N=$count .venv/bin/python billing.py 2>/dev/null
  curl -s http://127.0.0.1:$sink/stop
  wait $sink_process
)

node_errors & first=$!
python_errors & second=$!
wait $first
wait $second
wc -l node.jsonl python.jsonl
