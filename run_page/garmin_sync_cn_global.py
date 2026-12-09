"""Retired dual-account entry point. The Personal API supports activity reads."""

if __name__ == "__main__":
    raise SystemExit(
        "Use garmin_personal_sync.py --region cn for activity imports. "
        "Cross-account uploads are unavailable through the Personal API."
    )
