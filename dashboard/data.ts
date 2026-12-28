import { CLIMBS, CLIMB_KINDS, getClimbCategory } from '../src/utils/climbing';
export const base = import.meta.env.BASE_URL;
export const coros = import.meta.env.VITE_DASHBOARD === 'coros';
export const brand = coros ? 'COROS 高驰' : 'Running Page';
export const live = coros
  ? import.meta.env.VITE_COROS_LIVE === '1'
  : import.meta.env.VITE_GARMIN_LIVE === '1';
export const sports = {
  run: { label: '路跑', color: '#3269fa' },
  trail: { label: '越野跑', color: '#12b89d' },
  indoor_run: { label: '室内跑', color: '#7654e3' },
  walk: { label: '步行', color: '#49a770' },
  cardio: { label: '室内有氧', color: '#cd579b' },
  hike: { label: '徒步', color: '#88bc35' },
  ...CLIMBS,
  archery: { label: '射箭', color: '#9a71f7' },
  ski: { label: '滑雪', color: '#57b7f7' },
  bike: { label: '骑行', color: '#ee649e' },
  swim: { label: '游泳', color: '#19a0ce' },
  strength: { label: '力量训练', color: '#ef765d' },
  water: { label: '水上运动', color: '#45b8db' },
  multi: { label: '综合运动', color: '#e28e16' },
  other: { label: '其他活动', color: '#9baac2' },
};
export type Sport = keyof typeof sports;
export const climbs = CLIMB_KINDS as Sport[];
export const isClimb = (key: Sport) => climbs.includes(key);
export const sportGroups = {
  climbs: { label: '攀岩', kinds: climbs },
  runs: {
    label: '跑步',
    kinds: (coros
      ? ['run', 'trail', 'indoor_run']
      : ['run', 'trail']) as Sport[],
  },
};
export type SportGroup = keyof typeof sportGroups;
export type Filter = Sport | 'all' | SportGroup;
export const isGroup = (k: string): k is SportGroup =>
  Object.hasOwn(sportGroups, k);
export const labelFor = (k: Filter) =>
  k === 'all'
    ? '全部运动'
    : isGroup(k)
      ? '全部' + sportGroups[k].label
      : sports[k].label;
export const fits = (r: Activity, k: Filter) =>
  k === 'all' ||
  (isGroup(k) ? sportGroups[k].kinds.includes(r.sport) : k === r.sport);
interface Raw {
  run_id: number;
  name: string;
  type: string;
  subtype: string;
  start_date_local: string;
  moving_time: string;
  distance: number;
  elevation_gain: number;
  average_heartrate?: number;
  summary_polyline?: string;
  hasRoute?: boolean;
}
function sportOf(r: Raw): Sport {
  const kind = getClimbCategory(r);
  if (kind) return kind;
  const t = r.type.toLowerCase();
  if (coros) {
    const sub = (r.subtype || '').toLowerCase();
    if (sub === 'trail' || sub === 'trail_running') return 'trail';
    if (sub === 'indoor_running' || t === 'indoor_running') return 'indoor_run';
    if (sub === 'strength' || /力量训练/.test(r.name)) return 'strength';
    if (t === 'walking') return 'walk';
    if (t === 'generic' && /有氧/.test(r.name)) return 'cardio';
  }
  if (
    /archery/i.test(t + ' ' + (r.subtype || '')) ||
    /射箭|\barcheryx?\b/i.test(r.name)
  )
    return 'archery';
  if (t === 'trail_running') return 'trail';
  if (['run', 'running', 'track_running'].includes(t)) return 'run';
  if (t === 'hiking') return 'hike';
  if (t.includes('skiing')) return 'ski';
  if (/bike|biking|cycling/.test(t)) return 'bike';
  if (t.includes('swim')) return 'swim';
  if (/rowing|paddle/.test(t)) return 'water';
  if (t === 'strength_training') return 'strength';
  if (t === 'multi_sport') return 'multi';
  return 'other';
}
function seconds(value: string) {
  const m = /^(?:(\d+) days?, )?(\d+):(\d+):([\d.]+)$/.exec(value);
  return m
    ? Number(m[1] || 0) * 86400 +
        Number(m[2]) * 3600 +
        Number(m[3]) * 60 +
        Number(m[4])
    : 0;
}
export const normalize = (rows: Raw[]) =>
  rows
    .map((r) => {
      const d = r.start_date_local;
      return {
        id: r.run_id,
        title: r.name,
        sport: sportOf(r),
        date: d.slice(0, 10),
        time: d.slice(11, 16),
        raw: r.type,
        year: d.slice(0, 4),
        month: d.slice(0, 7),
        km: r.distance / 1000,
        gain: r.elevation_gain || 0,
        sec: seconds(r.moving_time),
        hr: r.average_heartrate,
        route: r.summary_polyline,
        hasRoute: r.hasRoute || !!r.summary_polyline,
      };
    })
    .sort((a, b) => b.id - a.id)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
export type Activity = ReturnType<typeof normalize>[number];
export const num = (n: number, d = 0) =>
  n.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
export const pad = (n: number) => String(n).padStart(2, '0');
export function clock(sec: number, full = true) {
  const t = Math.round(sec);
  const a = [pad(Math.floor(t / 3600)), pad(Math.floor(t / 60) % 60)];
  if (full) a.push(pad(t % 60));
  return a.join(':');
}
export const shortDate = (d: string) =>
  Number(d.slice(5, 7)) + '月' + Number(d.slice(8)) + '日';
export const total = (rows: Activity[]) => {
  const sums = { km: 0, sec: 0, gain: 0, days: 0, count: rows.length };
  const days = new Set<string>();
  for (const row of rows) {
    sums.km += row.km;
    sums.gain += row.gain;
    sums.sec += row.sec;
    days.add(row.date);
  }
  sums.days = days.size;
  return sums;
};
export function groups(rows: Activity[]) {
  const bySport = new Map<Sport, Activity[]>();
  for (const r of rows) {
    if (!bySport.has(r.sport)) bySport.set(r.sport, []);
    bySport.get(r.sport)!.push(r);
  }
  return (Object.keys(sports) as Sport[])
    .filter((k) => bySport.has(k))
    .map((key) => ({ key, ...sports[key], ...total(bySport.get(key)!) }))
    .sort((a, b) => b.count - a.count);
}
export const where = (rows: Activity[], p: string) =>
  p ? rows.filter((a) => a.date.startsWith(p)) : rows;
export const periodLabel = (p: string) =>
  !p
    ? '全部时间'
    : p.slice(0, 4) + '年' + (p.length > 4 ? Number(p.slice(5)) + '月' : '');
export function prior(p: string) {
  const y = Number(p.slice(0, 4)),
    m = Number(p.slice(5));
  if (!p) return '-';
  return m ? (m === 1 ? y - 1 + '-12' : y + '-' + pad(m - 1)) : String(y - 1);
}
export const periodKeys = (rows: Activity[], monthly: boolean) => [
  ...new Set(rows.map((r) => (monthly ? r.month : r.year))),
];
export async function getArchive(): Promise<Raw[]> {
  const res = await fetch(base + 'activities.json', { cache: 'no-cache' });
  if (!res.ok) throw Error();
  const rows = await res.json();
  if (!Array.isArray(rows) || !rows.length) throw Error('Invalid archive');
  tracks.clear();
  return rows;
}
export async function refresh(archive: Raw[]) {
  const res = await fetch(
    base + (coros ? 'coros_recent.json' : 'garmin_recent.json'),
    {
      cache: 'no-cache',
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!res.ok) throw Error();
  const feed = await res.json();
  if (
    feed.schema_version !== 1 ||
    (!coros && !/^\d{4}-\d\d-\d\d$/.test(feed.since)) ||
    !Array.isArray(feed.activities)
  )
    throw Error();
  const rows = feed.activities as Raw[];
  if (
    !rows.every(
      (r) =>
        typeof r.start_date_local === 'string' &&
        (coros
          ? /^\d{4}-\d\d-\d\d /.test(r.start_date_local)
          : r.start_date_local >= feed.since) &&
        Number.isSafeInteger(r.run_id) &&
        typeof r.moving_time === 'string' &&
        typeof r.type === 'string' &&
        typeof r.name === 'string'
    )
  )
    throw Error();
  if (coros) {
    // New shapes arrive with the calendar. Older routes use the local archive.
    const saved = new Map(archive.map((row) => [row.run_id, row]));
    if (
      !rows.length ||
      new Set(rows.map((row) => row.run_id)).size !== rows.length
    )
      throw Error();
    return normalize(rows.map((row) => ({ ...saved.get(row.run_id), ...row })));
  }
  return normalize([
    ...archive.filter((r) => r.start_date_local < feed.since),
    ...rows,
  ]);
}
const tracks = new Map<string, Promise<Record<string, string>>>();
export async function routeOf(r: Activity) {
  if (r.route || !r.hasRoute) return r.route;
  if (!tracks.has(r.year))
    tracks.set(
      r.year,
      fetch(base + 'tracks/' + r.year + '.json', { cache: 'no-cache' })
        .then((res) => {
          if (!res.ok) throw Error();
          return res.json();
        })
        .catch((e) => {
          tracks.delete(r.year);
          throw e;
        })
    );
  return (await tracks.get(r.year))?.[r.id];
}
