import { readFileSync, statSync } from 'node:fs';
import type { Plugin } from 'vite';
import { garminPairs } from '../dashboard/activityRules';

// Select one of the two public archives at build time.
// Keep the overview small and fetch route geometry one year at a time.
const coros = process.env.VITE_DASHBOARD === 'coros';
const source = coros ? 'src/static/coros.json' : 'src/static/activities.json';

function archiveFiles() {
  const rows = JSON.parse(readFileSync(source, 'utf8'));
  if (!Array.isArray(rows) || !rows.length)
    throw Error('Missing activity archive');
  // Keep only the verified GPS links needed after paths are split into
  // yearly files. No geometry downloads are required to calculate totals.
  const matchingTracks = new Map<number, number>();
  if (!coros) {
    for (const { fit, summary, match } of garminPairs(rows)) {
      if (match === 'track') matchingTracks.set(fit.run_id, summary.run_id);
    }
  }
  const years = new Map<string, Record<number, string>>();
  const activities = rows.map((row) => {
    const {
      run_id,
      name,
      type,
      subtype,
      start_date_local,
      moving_time,
      distance,
      elevation_gain,
      average_heartrate,
      summary_polyline,
    } = row;
    if (
      !Number.isSafeInteger(run_id) ||
      !/^\d{4}-\d{2}-\d{2}/.test(start_date_local)
    )
      throw Error('Invalid public activity');
    const year = start_date_local.slice(0, 4);
    if (summary_polyline) {
      if (!years.has(year)) years.set(year, {});
      years.get(year)![run_id] = summary_polyline;
    }
    return {
      run_id,
      name,
      type,
      subtype,
      start_date_local,
      moving_time,
      distance,
      elevation_gain,
      average_heartrate,
      hasRoute: !!summary_polyline,
      matchingTrack: matchingTracks.get(run_id),
    };
  });
  const files = new Map([['activities.json', JSON.stringify(activities)]]);
  for (const [year, routes] of years) {
    files.set('tracks/' + year + '.json', JSON.stringify(routes));
  }
  return files;
}

export function dashboardData(): Plugin {
  return {
    name: 'dashboard-data',
    transformIndexHtml(html) {
      return coros
        ? html.replace('运动总览 · Running Page', '运动总览 · COROS 高驰')
        : html;
    },
    generateBundle() {
      // The nested site shares artwork, never the Garmin public data files.
      if (coros) {
        for (const fileName of [
          'ama-dablam.jpg',
          'annapurna-sunrise.jpg',
          'himalaya.jpg',
          'inter.woff2',
          'mark.svg',
          'licenses/credits.txt',
          'licenses/inter.txt',
        ]) {
          this.emitFile({
            type: 'asset',
            fileName,
            source: readFileSync('public/' + fileName),
          });
        }
      }
      // Existing annual and summary bookmarks should open the equivalent view.
      for (const page of ['annual', 'summary']) {
        this.emitFile({
          type: 'asset',
          fileName: page + '/index.html',
          source: `<!doctype html><meta charset="utf-8"><title>Running Page</title>
<script>
const q = new URLSearchParams(location.search)
q.set('view', '${page === 'annual' ? 'home' : 'history'}')
if (!q.has('year') && !q.has('period')) q.set('period', '${page === 'annual' ? 'year' : 'all'}')
location.replace('../?' + q + location.hash)
</script><a href="../">运动总览</a>`,
        });
      }
      for (const [fileName, data] of archiveFiles()) {
        this.emitFile({ type: 'asset', fileName, source: data });
      }
    },
    configureServer(server) {
      let cache: ReturnType<typeof archiveFiles> | undefined;
      let version = 0;
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0];
        const { base } = server.config;
        if (!path?.startsWith(base)) return next();
        const file = path.slice(base.length);
        if (!/^(activities|tracks\/\d{4})\.json$/.test(file)) return next();
        const modified = statSync(source).mtimeMs;
        if (!cache || version !== modified) {
          cache = archiveFiles();
          version = modified;
        }
        res.setHeader('Content-Type', 'application/json');
        if (!cache.has(file)) res.statusCode = 404;
        res.end(cache.get(file) || '{}');
      });
    },
  };
}
