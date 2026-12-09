"""Provision the Mac runner's Keychain items in a local Terminal."""

import argparse
from getpass import getpass
import re
import subprocess
import sys


def store(service, value):
    # Both formats are opaque ASCII. Send over a local pipe, never a process argument.
    if not re.fullmatch(r"[a-zA-Z0-9./_+=-]+", value):
        raise ValueError("Unexpected credential format")
    command = f"add-generic-password -U -a running_page -s {service} -w {value}\n"
    subprocess.run(
        ["/usr/bin/security", "-i"],
        input=command,
        text=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    result = subprocess.run(
        [
            "/usr/bin/security",
            "find-generic-password",
            "-a",
            "running_page",
            "-s",
            service,
            "-w",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    if result.stdout.strip() != value:
        raise SystemExit("Keychain update could not be verified")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("account", choices=["cn"])
    parser.parse_args()
    if sys.platform != "darwin" or not sys.stdin.isatty():
        parser.exit(1, "Open this command in a local Mac Terminal.\n")
    key = getpass("Garmin China Personal API key: ").strip()
    if not key.startswith("GCDC_"):
        parser.exit(1, "Invalid Personal API key format.\n")
    store("running_page.garmin.cn.personal", key)
    print("Verified Keychain item.")


if __name__ == "__main__":
    main()
