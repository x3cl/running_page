"""Provision the Mac runner's Keychain items in a local Terminal."""

import argparse
import base64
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
    parser.add_argument("account", choices=["cn", "global"])
    args = parser.parse_args()
    if sys.platform != "darwin" or not sys.stdin.isatty():
        parser.exit(1, "Open this command in a local Mac Terminal.\n")
    if args.account == "cn":
        key = getpass("Garmin China Personal API key: ").strip()
        if not key.startswith("GCDC_"):
            parser.exit(1, "Invalid Personal API key format.\n")
        store("running_page.garmin.cn.personal", key)
    else:
        import garth

        client = garth.Client()
        client.configure(domain="garmin.com", ssl_verify=True, telemetry_enabled=False)
        email = input("Garmin Global account email: ").strip()
        password = getpass("Garmin Global password: ")
        client.login(
            email, password, prompt_mfa=lambda: getpass("Garmin Global MFA code: ")
        )
        session = client.dumps()
        base64.b64decode(session, validate=True)
        store("running_page.garmin.global.session", session)
    print("Verified Keychain item.")


if __name__ == "__main__":
    main()
