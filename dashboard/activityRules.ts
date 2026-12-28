import polyline from '@mapbox/polyline';

export interface Raw {
  run_id: number;
  name: string;
  type: string;
  subtype?: string;
  start_date_local: string;
  moving_time: string;
  distance: number;
  elevation_gain: number;
  average_heartrate?: number | null;
  summary_polyline?: string;
  hasRoute?: boolean;
  matchingTrack?: number;
  routeId?: number;
  routeYear?: string;
}

function seconds(value: string) {
  const m = /^(?:(\d+) days?, )?(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(value);
  return m
    ? Number(m[1] || 0) * 86400 +
        Number(m[2]) * 3600 +
        Number(m[3]) * 60 +
        Number(m[4])
    : undefined;
}

// Only zero values qualify. A valid measurement in either field is independent
// of the other field, and a malformed time is not a recorded zero.
export function metrics(row: Raw, sport: string) {
  const sec = seconds(row.moving_time);
  const outdoor = sport === 'outdoor_climbing';
  const estimatedGain = outdoor && row.elevation_gain === 0;
  const estimatedTime = outdoor && sec === 0;
  return {
    gain: estimatedGain ? 100 : row.elevation_gain || 0,
    sec: estimatedTime ? 5 * 3600 : sec || 0,
    estimatedGain,
    estimatedTime,
  };
}

const hasTrack = (r: Raw) => !!(r.hasRoute || r.summary_polyline);

// The two historical Garmin exports use different sample rates. Compare
// ordered GPS points to within one polyline unit, not just route endpoints.
function sameTrack(a: Raw, b: Raw) {
  if (a.matchingTrack === b.run_id && hasTrack(a) && hasTrack(b)) return true;
  if (!a.summary_polyline || !b.summary_polyline) return false;
  const [short, long] = [a, b]
    .map((row) => polyline.decode(row.summary_polyline!))
    .sort((x, y) => x.length - y.length);
  if (short.length < 5 || new Set(short.map(([x, y]) => x + ',' + y)).size < 5)
    return false;
  let next = 0;
  let matched = 0;
  const step = Math.ceil(short.length / 40);
  for (let i = 0; i < short.length; i += step) {
    const [lat, lng] = short[i];
    for (let j = next; j < long.length; j++) {
      if (
        Math.abs(lat - long[j][0]) <= 0.0000101 &&
        Math.abs(lng - long[j][1]) <= 0.0000101
      ) {
        matched++;
        next = j + 1;
        break;
      }
    }
  }
  return matched >= Math.ceil(short.length / step) * 0.9;
}

// Compare only the two encodings of the same user's activity. The FIT
// export has a subtype. The summary has the more specific Garmin sport.
const rank = { metrics: 0, track: 1, swim: 2 };
type Match = keyof typeof rank;
function evidence(fit: Raw, summary: Raw, gap: number): Match | undefined {
  if (fit.name !== summary.name) return;
  const sameHR =
    (fit.average_heartrate || 0) === (summary.average_heartrate || 0);
  const exact = fit.distance === summary.distance && sameHR;
  // Repeated, round-number workouts need corroborating evidence.
  if (exact && gap <= 3600 && (!Number.isInteger(fit.distance) || gap <= 60))
    return 'metrics';
  // Allow clock offsets on otherwise identical tracks, and partial exports
  // only when the activities started within 15 minutes of each other.
  if ((exact || gap <= 900) && sameTrack(fit, summary)) return 'track';
  // Some legacy swim summaries were labelled Run and recorded no GPS.
  if (
    gap <= 60 &&
    fit.type === 'swimming' &&
    /游泳|swim/i.test(fit.name) &&
    (summary.type.includes('swim') || summary.type === 'Run') &&
    (!hasTrack(fit) || !hasTrack(summary)) &&
    fit.average_heartrate &&
    sameHR &&
    Math.min(
      seconds(fit.moving_time) || 0,
      seconds(summary.moving_time) || 0
    ) >= 300
  )
    return 'swim';
}

export function garminPairs(rows: Raw[]) {
  const ordered = rows
    .filter((r) => r.distance > 0)
    .map((row) => ({
      row,
      // Compare the local calendar timestamps independently of browser timezone.
      start: Date.parse(row.start_date_local.replace(' ', 'T') + 'Z') / 1000,
    }))
    .filter(({ start }) => Number.isFinite(start))
    .sort((a, b) => a.start - b.start || a.row.run_id - b.row.run_id);
  const candidates: { fit: Raw; summary: Raw; match: Match; gap: number }[] =
    [];
  for (let i = 0; i < ordered.length; i++) {
    const { row: a, start } = ordered[i];
    for (let j = i + 1; j < ordered.length; j++) {
      const { row: b, start: end } = ordered[j];
      const gap = end - start;
      if (gap > 86400) break;
      if (!!a.subtype === !!b.subtype) continue;
      const [fit, summary] = a.subtype ? [a, b] : [b, a];
      const match = evidence(fit, summary, gap);
      if (match) candidates.push({ fit, summary, match, gap });
    }
  }
  // Resolve conflicting matches one to one, independent of feed order.
  const used = new Set<number>();
  return candidates
    .sort((a, b) => rank[a.match] - rank[b.match] || a.gap - b.gap)
    .filter(({ fit, summary }) => {
      if (used.has(fit.run_id) || used.has(summary.run_id)) return false;
      used.add(fit.run_id);
      used.add(summary.run_id);
      return true;
    });
}

function withTrack(keep: Raw, other: Raw): Raw {
  if (hasTrack(keep) || !hasTrack(other)) return keep;
  return {
    ...keep,
    hasRoute: true,
    summary_polyline: other.summary_polyline,
    routeId: other.routeId ?? other.run_id,
    routeYear: other.routeYear ?? other.start_date_local.slice(0, 4),
  };
}

// No shared cache or cross-account index. De-duplicate before adding estimates.
export function deduplicate(rows: Raw[], account: 'garmin' | 'coros') {
  const byId = new Map<number, Raw>();
  for (const row of rows) {
    const existing = byId.get(row.run_id);
    byId.set(row.run_id, existing ? withTrack(existing, row) : row);
  }
  const signatures = new Map<string, number>();
  for (const row of byId.values()) {
    const signature = JSON.stringify([
      row.start_date_local,
      row.name,
      row.type,
      row.subtype || '',
      row.distance,
      row.moving_time,
      row.elevation_gain,
      row.average_heartrate,
    ]);
    const id = signatures.get(signature);
    if (id === undefined) {
      signatures.set(signature, row.run_id);
    } else {
      byId.set(id, withTrack(byId.get(id)!, row));
      byId.delete(row.run_id);
    }
  }
  if (account === 'garmin') {
    for (const { fit, summary, match } of garminPairs([...byId.values()])) {
      const [keep, other] =
        match === 'swim' && summary.type === 'Run'
          ? [fit, summary]
          : [summary, fit];
      byId.set(keep.run_id, withTrack(keep, other));
      byId.delete(other.run_id);
    }
  }
  return [...byId.values()];
}
