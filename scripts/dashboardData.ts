import { readFileSync, statSync } from 'node:fs';
import type { Plugin } from 'vite';

// Only read the archive that the existing public activity workflow maintains.
// Keep the overview small and fetch route geometry one year at a time.
const source = 'src/static/activities.json';

function archiveFiles() {
  const rows = JSON.parse(readFileSync(source, 'utf8'));
  if (!Array.isArray(rows) || !rows.length)
    throw Error('Missing activity archive');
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
    generateBundle() {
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
