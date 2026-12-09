"""Encrypted credentials and coverage dates for the NAS weekly transfer."""

from datetime import date, timedelta
from getpass import getpass
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import NamedTemporaryFile

IDENTITY = "running_page NAS weekly relay"


def gpg(directory, args, data=None):
    home = directory / "gnupg"
    home.mkdir(mode=0o700, exist_ok=True)
    result = subprocess.run(
        ["/usr/bin/gpg", "--homedir", str(home), "--batch", "--no-tty", *args],
        input=data,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    if result.returncode:
        raise RuntimeError("NAS credential store operation failed")
    return result.stdout


def ensure_recipient(directory):
    if not gpg(directory, ["--with-colons", "--list-secret-keys"]).strip():
        gpg(
            directory,
            [
                "--pinentry-mode",
                "loopback",
                "--passphrase",
                "",
                "--quick-gen-key",
                IDENTITY,
                "rsa3072",
                "encr",
                "0",
            ],
        )


def write_envelope(directory, name, fields):
    ensure_recipient(directory)
    encrypted = gpg(
        directory,
        ["--trust-model", "always", "--encrypt", "--recipient", IDENTITY],
        json.dumps(fields).encode(),
    )
    if not encrypted:
        raise RuntimeError("Empty encrypted envelope")
    with NamedTemporaryFile(dir=directory, delete=False) as temp:
        try:
            temp.write(encrypted)
            temp.flush()
            os.fsync(temp.fileno())
            os.replace(temp.name, directory / name)
        finally:
            Path(temp.name).unlink(missing_ok=True)


def save(directory, key, session):
    write_envelope(directory, "weekly.gpg", {"cn": key, "global": session})


def staged_key(directory):
    path = directory / "cn.gpg"
    if not path.is_file():
        return None
    return json.loads(gpg(directory, ["--decrypt", str(path)]))["cn"]


def stage_cn(directory):
    if (directory / "weekly.gpg").exists():
        raise SystemExit("A complete weekly authorization already exists.")
    key = (
        getpass("Garmin China Personal API key: ")
        if sys.stdin.isatty()
        else sys.stdin.readline()
    ).strip()
    if not key.startswith("GCDC_") or len(key) < 55 or any(c.isspace() for c in key):
        raise SystemExit("Invalid China Personal API key format")
    write_envelope(directory, "cn.gpg", {"cn": key})
    if staged_key(directory) != key:
        raise RuntimeError("China key verification failed")
    print("China key encrypted and verified on NAS.")


def load(directory):
    envelope = directory / "weekly.gpg"
    if not envelope.is_file():
        raise SystemExit(
            "Waiting for NAS authorization: run relay --setup-weekly over SSH."
        )
    return json.loads(gpg(directory, ["--decrypt", str(envelope)]))


def setup(directory):
    if not sys.stdin.isatty():
        raise SystemExit("Run relay --setup-weekly in an SSH terminal.")
    import garth

    key = staged_key(directory) or getpass("Garmin China Personal API key: ").strip()
    if not key.startswith("GCDC_") or any(c.isspace() for c in key):
        raise SystemExit("Invalid China Personal API key format")
    destination = garth.Client()
    destination.configure(
        domain="garmin.com", ssl_verify=True, retries=0, telemetry_enabled=False
    )
    destination.sess.trust_env = False
    email = input("Garmin Global email: ").strip()
    password = getpass("Garmin Global password: ")
    if not email or not password:
        raise SystemExit("Global account authorization is required.")
    destination.login(
        email, password, prompt_mfa=lambda: getpass("Garmin Global MFA code: ")
    )
    session = destination.dumps()
    save(directory, key, session)
    if load(directory) != {"cn": key, "global": session}:
        raise RuntimeError("Credential verification failed")
    (directory / "cn.gpg").unlink(missing_ok=True)
    print("NAS credentials saved. The next scheduled transfer will use them.")


def windows(db, today):
    db.execute(
        "CREATE TABLE IF NOT EXISTS weekly_progress (id INTEGER PRIMARY KEY CHECK(id=1), day TEXT NOT NULL)"
    )
    last = db.execute("SELECT day FROM weekly_progress WHERE id=1").fetchone()
    start = today - timedelta(days=7)
    if last:
        start = min(start, date.fromisoformat(last[0]))
    while start <= today:
        stop = min(today, start + timedelta(days=7))
        yield start, stop
        with db:
            db.execute(
                "INSERT OR REPLACE INTO weekly_progress VALUES (1, ?)", (str(stop),)
            )
        start = stop + timedelta(days=1)
