"""A small Flask billing service with twelve bugs, reporting them with the Sentry SDK. SINK=PORT N=COUNT python billing.py"""

import datetime
import json
import logging
import os
import random
import secrets
import uuid

import sentry_sdk
from flask import Flask, request
from sentry_sdk.integrations.dedupe import DedupeIntegration

sentry_sdk.init(
    dsn=f"http://key@127.0.0.1:{os.environ['SINK']}/2",
    release="billing@2.0.1",
    environment="production",
    # It would drop an error that repeats the one before it.
    disabled_integrations=[DedupeIntegration()],
    transport_queue_size=9000,
)
app = Flask(__name__)
log = logging.getLogger("billing")
log.setLevel(logging.INFO)


class Declined(Exception):
    pass


def invoice():
    lines = [{"qty": random.randrange(1, 9), "price": random.randrange(1, 999), "per": 0} for _ in range(random.randrange(1, 6))]
    return sum(line["qty"] * line["price"] / line["per"] for line in lines)


def exchange_rate():
    return {"EUR": 1.0, "USD": 1.08}[random.choice(["GBP", "INR", "JPY"])]


def customer():
    number = random.randrange(90000)
    try:
        return {}[number]
    except KeyError as error:
        raise LookupError(f"customer {number} is gone") from error


def due_date():
    return datetime.datetime.strptime(f"2026-13-{random.randrange(10, 28)}", "%Y-%m-%d")


def settings():
    return json.loads('{"a":%d,' % random.randrange(9999))


def email():
    return None.email


def charge():
    raise Declined(f"card ch_{secrets.token_hex(9)} declined")


def quantity():
    return int(f"12,{random.randrange(999)}")


def third_line():
    return [1, 2, 3][random.randrange(3, 99)]


def upstream():
    raise TimeoutError(f"upstream took {random.randrange(3000, 9000)} ms")


def document():
    return open(f"/var/lib/billing/{uuid.uuid4()}.pdf")


def label():
    return "ünï".encode("ascii")


BUGS = [invoice, exchange_rate, customer, due_date, settings, email, charge, quantity, third_line, upstream, document, label]


def add_route(bug):
    def view(id):
        user = request.args["u"]
        sentry_sdk.set_user({"id": user, "username": f"u{user}"})
        sentry_sdk.set_tag("region", random.choice(["eu", "us", "ap"]))
        for _ in range(random.randrange(2, 20)):
            what = random.choice(["select from invoices", "cache miss", "lock taken", "pdf rendered"])
            log.info("%s %s in %d ms", what, secrets.token_hex(4), random.randrange(400))
        return str(bug())

    app.add_url_rule(f"/v1/{bug.__name__}/<id>", bug.__name__, view, methods=["POST"])


for bug in BUGS:
    add_route(bug)

client = app.test_client()
for _ in range(int(os.environ["N"])):
    # The first ones come up most, as with real bugs.
    bug = BUGS[int(len(BUGS) * random.random() ** 2.2)]
    client.post(
        f"/v1/{bug.__name__}/{random.randrange(10**6)}?u={random.randrange(4000)}",
        json={"amount": random.randrange(9999), "note": secrets.token_hex(6)},
        headers={
            "User-Agent": random.choice(["python-requests/2.32", "Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0"]),
            "X-Request-Id": str(uuid.uuid4()),
        },
    )
sentry_sdk.flush(30)
