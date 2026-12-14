"""Export a compact, LLM-friendly summary of recent Garmin activities."""

import argparse
import json
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path


def parse_moving_time_seconds(value: str | None) -> float:
    """Parse moving_time strings like '8:59:16.873000' or '0:41:17' into seconds."""
    if not value:
        return 0.0
    parts = value.split(":")
    if len(parts) != 3:
        return 0.0
    try:
        hours = int(parts[0])
        minutes = int(parts[1])
        seconds = float(parts[2])
        return hours * 3600 + minutes * 60 + seconds
    except ValueError:
        return 0.0


def format_duration(seconds: float) -> str:
    total_minutes = int(round(seconds / 60))
    hours, minutes = divmod(total_minutes, 60)
    if hours > 0:
        return f"{hours}h{minutes:02d}m"
    return f"{minutes}m"


def build_summary(activities: list[dict], days: int = 30) -> str:
    parsed = []
    for item in activities:
        dt_str = item.get("start_date_local") or item.get("start_date")
        if not dt_str:
            continue
        try:
            dt = datetime.strptime(dt_str[:19], "%Y-%m-%d %H:%M:%S")
        except ValueError:
            continue
        parsed.append((dt, item))

    parsed.sort(key=lambda x: x[0], reverse=True)
    if not parsed:
        return "# Garmin 运动摘要\n\n暂无活动记录。\n"

    latest_dt = parsed[0][0]
    cutoff_30d = latest_dt - timedelta(days=days)
    cutoff_7d = latest_dt - timedelta(days=7)

    recent_30d = [(dt, it) for dt, it in parsed if dt >= cutoff_30d]
    recent_7d = [(dt, it) for dt, it in parsed if dt >= cutoff_7d]

    def summarize_bucket(bucket: list[tuple[datetime, dict]]):
        by_type = defaultdict(
            lambda: {"count": 0, "sec": 0.0, "dist": 0.0, "hr_sum": 0.0, "hr_cnt": 0}
        )
        total_sec = 0.0
        total_dist = 0.0
        for _, it in bucket:
            t = it.get("type") or "other"
            sec = parse_moving_time_seconds(it.get("moving_time"))
            dist = float(it.get("distance") or 0.0)
            hr = it.get("average_heartrate")
            by_type[t]["count"] += 1
            by_type[t]["sec"] += sec
            by_type[t]["dist"] += dist
            if hr is not None:
                by_type[t]["hr_sum"] += float(hr)
                by_type[t]["hr_cnt"] += 1
            total_sec += sec
            total_dist += dist
        return by_type, total_sec, total_dist

    by_type_30, sec_30, dist_30 = summarize_bucket(recent_30d)
    by_type_7, sec_7, dist_7 = summarize_bucket(recent_7d)

    # Monthly summary for the last 6 months
    monthly = defaultdict(lambda: {"count": 0, "sec": 0.0, "dist": 0.0})
    for dt, it in parsed:
        ym = dt.strftime("%Y-%m")
        monthly[ym]["count"] += 1
        monthly[ym]["sec"] += parse_moving_time_seconds(it.get("moving_time"))
        monthly[ym]["dist"] += float(it.get("distance") or 0.0)
    recent_months = sorted(monthly.keys(), reverse=True)[:6]

    lines = [
        "# Garmin 运动记录摘要（自动同步）",
        f"- 最新活动时间: {latest_dt.strftime('%Y-%m-%d %H:%M:%S')}",
        f"- 历史总记录数: {len(parsed)} 条",
        "",
        f"## 近 7 天汇总（{cutoff_7d.strftime('%Y-%m-%d')} ~ {latest_dt.strftime('%Y-%m-%d')}）",
        f"- 总计: {len(recent_7d)} 次 | {sec_7 / 3600:.1f} 小时 | {dist_7 / 1000:.1f} km",
    ]
    for t, st in sorted(by_type_7.items(), key=lambda x: x[1]["sec"], reverse=True):
        hr_str = (
            f" | 均心率 {st['hr_sum'] / st['hr_cnt']:.0f} bpm" if st["hr_cnt"] else ""
        )
        lines.append(
            f"  - {t}: {st['count']} 次 | {st['sec'] / 3600:.1f}h | {st['dist'] / 1000:.1f} km{hr_str}"
        )

    lines.extend(
        [
            "",
            f"## 近 {days} 天汇总（{cutoff_30d.strftime('%Y-%m-%d')} ~ {latest_dt.strftime('%Y-%m-%d')}）",
            f"- 总计: {len(recent_30d)} 次 | {sec_30 / 3600:.1f} 小时 | {dist_30 / 1000:.1f} km",
        ]
    )
    for t, st in sorted(by_type_30.items(), key=lambda x: x[1]["sec"], reverse=True):
        hr_str = (
            f" | 均心率 {st['hr_sum'] / st['hr_cnt']:.0f} bpm" if st["hr_cnt"] else ""
        )
        lines.append(
            f"  - {t}: {st['count']} 次 | {st['sec'] / 3600:.1f}h | {st['dist'] / 1000:.1f} km{hr_str}"
        )

    lines.extend(["", "## 近 6 个月月度负荷"])
    for ym in recent_months:
        st = monthly[ym]
        lines.append(
            f"- {ym}: {st['count']} 次 | {st['sec'] / 3600:.1f} 小时 | {st['dist'] / 1000:.1f} km"
        )

    lines.extend(["", f"## 近 {days} 天活动明细"])
    for dt, it in recent_30d:
        t = it.get("type") or "other"
        name = (it.get("name") or "").strip() or t
        dist_km = float(it.get("distance") or 0.0) / 1000.0
        dur = format_duration(parse_moving_time_seconds(it.get("moving_time")))
        hr = it.get("average_heartrate")
        elev = it.get("elevation_gain")
        parts = [dt.strftime("%Y-%m-%d %H:%M"), t, name, f"{dist_km:.2f}km", dur]
        if hr is not None:
            parts.append(f"HR {float(hr):.0f}")
        if elev is not None and float(elev) > 0:
            parts.append(f"爬升 {float(elev):.0f}m")
        lines.append("- " + " | ".join(parts))

    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export recent Garmin activities summary."
    )
    parser.add_argument(
        "--input",
        default="src/static/activities.json",
        help="Input activities.json path",
    )
    parser.add_argument(
        "--output", default="public/garmin_summary.txt", help="Output summary file path"
    )
    parser.add_argument(
        "--days", type=int, default=30, help="Number of recent days to include"
    )
    args = parser.parse_args()

    input_path = Path(args.input)
    output_path = Path(args.output)
    activities = json.loads(input_path.read_text(encoding="utf-8"))
    summary = build_summary(activities, days=args.days)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(summary, encoding="utf-8")
    print(f"Wrote {output_path} ({len(summary)} bytes)")


if __name__ == "__main__":
    main()
