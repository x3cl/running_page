"""Import original activity files using the Garmin Connect Personal API."""

import argparse
from getpass import getpass
from io import BytesIO
import json
import os
from pathlib import Path
import re
import shutil
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

import httpx

from config import FOLDER_DICT, JSON_FILE, SQL_FILE

HOSTS = {
    "cn": "https://personal.connectapi.garmin.cn",
    "global": "https://personal.connectapi.garmin.com",
}
TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
PAGE_SIZE = 100
MAX_FILE_SIZE = 128 * 1024 * 1024


def save_original(activity_id, data, folders):
    # Ignore archive paths. The local name is derived solely from the activity ID.
    with ZipFile(BytesIO(data)) as archive:
        tracks = [
            member
            for member in archive.infolist()
            if not member.is_dir()
            and Path(member.filename).suffix.lower()[1:] in folders
        ]
        if len(tracks) != 1 or not 0 < tracks[0].file_size <= MAX_FILE_SIZE:
            raise ValueError(f"Unsupported activity archive for {activity_id}")
        member = tracks[0]
        suffix = Path(member.filename).suffix.lower()
        dest = Path(folders[suffix[1:]]) / (activity_id + suffix)
        dest.parent.mkdir(exist_ok=True, parents=True)
        with (
            archive.open(member) as src,
            NamedTemporaryFile(dir=dest.parent, delete=False) as tmp,
        ):
            try:
                shutil.copyfileobj(src, tmp)
                tmp.flush()
                try:
                    os.link(tmp.name, dest)
                except FileExistsError:
                    pass
            finally:
                os.unlink(tmp.name)


def import_files(client, key, folders, only_run=False):
    response = client.post(TOKEN_PATH, headers={"Authorization": "ApiKey " + key})
    response.raise_for_status()
    token = response.text.strip()
    if not token or any(c.isspace() for c in token):
        raise ValueError("Invalid Personal API token response")
    client.headers["Authorization"] = "Bearer " + token
    known = set()
    for directory in folders.values():
        for path in Path(directory).glob("*"):
            if (
                path.suffix.lower()[1:] in folders
                and path.is_file()
                and path.stat().st_size
            ):
                known.add(path.stem.split("_")[0])
    offset = 0
    titles = {}
    while True:
        params = {"start": offset, "limit": PAGE_SIZE}
        if only_run:
            params["activityType"] = "running"
        response = client.get(
            "/activitylist-service/activities/search/activities", params=params
        )
        response.raise_for_status()
        page = response.json()
        if not isinstance(page, list):
            raise ValueError("Invalid activity list")
        if not page:
            return titles
        previous = len(titles)
        for activity in page:
            activity_id = str(activity["activityId"])
            if not re.fullmatch(r"[1-9][0-9]*", activity_id):
                raise ValueError("Invalid activity ID")
            titles[activity_id] = activity.get("activityName") or activity_id
            if activity_id in known:
                continue
            with client.stream(
                "GET", f"/download-service/files/activity/{activity_id}"
            ) as download:
                download.raise_for_status()
                data = bytearray()
                for chunk in download.iter_bytes(chunk_size=65536):
                    if len(data) + len(chunk) > MAX_FILE_SIZE:
                        raise ValueError(
                            f"Activity archive too large for {activity_id}"
                        )
                    data.extend(chunk)
            save_original(activity_id, data, folders)
            known.add(activity_id)
        if len(titles) == previous:
            raise ValueError("Activity pagination did not advance")
        offset += len(page)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--region", required=True, choices=HOSTS)
    parser.add_argument("--only-run", action="store_true")
    args = parser.parse_args()
    key = os.environ.pop("GARMIN_PERSONAL_API_KEY", "")
    if not key and os.isatty(0):
        key = getpass("Garmin Personal API key: ")
    if not key.startswith("GCDC_") or any(c.isspace() for c in key):
        parser.exit(1, "A Garmin Personal API key is required.\n")

    from generator import Generator

    with httpx.Client(
        base_url=HOSTS[args.region], timeout=60, follow_redirects=False
    ) as client:
        titles = import_files(client, key, FOLDER_DICT, args.only_run)
    generator = Generator(SQL_FILE)
    for suffix, directory in FOLDER_DICT.items():
        if Path(directory).is_dir():
            generator.sync_from_data_dir(
                directory, file_suffix=suffix, activity_title_dict=titles
            )
    # Publish the completed index in one rename so readers never see partial JSON.
    index = Path(JSON_FILE)
    with NamedTemporaryFile(
        "w", encoding="utf-8", dir=index.parent, delete=False
    ) as tmp:
        try:
            json.dump(generator.load(), tmp)
            tmp.flush()
            os.chmod(
                tmp.name, index.stat().st_mode & 0o777 if index.exists() else 0o644
            )
            os.replace(tmp.name, index)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


if __name__ == "__main__":
    main()
