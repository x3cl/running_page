import activities from '@/static/activities.json';

export async function loadGarminActivities() {
  const response = await fetch(import.meta.env.BASE_URL + 'garmin_recent.json', {
    cache: 'no-cache',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) return;
  const feed = await response.json();
  if (feed.schema_version !== 1 || feed.since !== '2026-12-01' || !Array.isArray(feed.activities)) return;
  const recent = feed.activities as typeof activities;
  if (!recent.every((row) => typeof row.start_date_local === 'string' &&
      row.start_date_local.slice(0, 10) >= feed.since && Number.isSafeInteger(row.run_id))) return;
  const history = activities.filter((row) => row.start_date_local.slice(0, 10) < feed.since);
  activities.splice(0, activities.length, ...history, ...recent);
}
