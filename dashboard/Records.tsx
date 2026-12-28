import { useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Search,
  Filter as FilterIcon,
  ArrowRight,
  ArrowUpRight,
  MapPin,
  Heart,
  SearchX,
} from 'lucide-react';
import {
  type Activity,
  type Filter,
  type Sport,
  groups,
  shortDate,
  clock,
  num,
  total,
  sports,
  fits,
  labelFor,
  periodKeys,
  where,
  sportGroups,
} from './data';
import { RouteArt } from './Detail';
import { Badge, SportMark } from './Sports';

type Open = (r: Activity) => void;
function RecordLine({ row: r, open }: { row: Activity; open: Open }) {
  return (
    <button className="record-line" onClick={() => open(r)}>
      <div className="rec-title">
        <Badge kind={r.sport} />
        <div>
          <b>{r.title || sports[r.sport].label}</b>
          <span>
            {sports[r.sport].label} <i>·</i> {r.date}
            <i className="rec-time"> {r.time}</i>
          </span>
        </div>
      </div>
      <span className="rec-dist">
        {r.km > 0 ? (
          <>
            {num(r.km, 2)} <small>km</small>
          </>
        ) : (
          <span className="muted">—</span>
        )}
      </span>
      <span>{r.sec ? clock(r.sec) : '—'}</span>
      <span className="rec-alt">{r.gain ? num(r.gain) + ' m' : '—'}</span>
      <span className="rec-hr">
        {r.hr ? (
          <>
            <Heart size={14} />
            {num(r.hr)}
          </>
        ) : (
          '—'
        )}
      </span>
      <ChevronRight size={17} />
    </button>
  );
}
export function Recent({
  rows,
  more,
  open,
}: {
  rows: Activity[];
  more: () => void;
  open: Open;
}) {
  return (
    <section className="panel recent">
      <div className="panel-head">
        <h2>最近活动</h2>
        <button className="go" onClick={more}>
          查看全部 <ArrowRight size={15} />
        </button>
      </div>
      {rows.slice(0, 4).map((r) => (
        <RecordLine key={r.id} row={r} open={open} />
      ))}
    </section>
  );
}
function WallCard({ r, open }: { r: Activity; open: Open }) {
  return (
    <button className="wall-card" onClick={() => open(r)}>
      <div className="drawing">
        <RouteArt row={r} mini />
      </div>
      <div className="wall-detail">
        <div>
          <SportMark kind={r.sport} size={18} />
          <b>{sports[r.sport].label}</b>
        </div>
        <span>{shortDate(r.date)}</span>
      </div>
      <div className="wall-detail">
        <span>
          {r.km > 0 ? num(r.km, 2) + ' km' : r.date.slice(0, 4) + '年'}
        </span>
        <span>{r.sec ? clock(r.sec) : '未记录时长'}</span>
      </div>
    </button>
  );
}
export function Records({
  rows,
  wall,
  open,
  filter,
  setFilter,
}: {
  rows: Activity[];
  wall: boolean;
  open: Open;
  filter: Filter;
  setFilter: (k: Filter) => void;
}) {
  const [q, setQ] = useState(''),
    [count, limit] = useState(24),
    [gps, setGps] = useState(false);
  const [sort, setSort] = useState('date');
  const valid = rows.filter(
    (r) =>
      fits(r, filter) &&
      (!gps || r.hasRoute) &&
      [r.title, r.raw, r.date, sports[r.sport].label]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase())
  );
  if (sort === 'old') valid.reverse();
  if (sort === 'km' || sort === 'gain' || sort === 'sec')
    valid.sort((a, b) => b[sort] - a[sort]);
  const options: Filter[] = [
    'all',
    'climbs',
    ...sportGroups.climbs.kinds,
    'runs',
    ...sportGroups.runs.kinds,
  ];
  for (const { key } of groups(rows)) {
    if (!options.includes(key)) options.push(key);
  }
  if (!options.includes(filter)) options.push(filter);
  const stats = total(valid);
  return (
    <section className={'records ' + (wall ? 'wall' : 'list')}>
      <div className="tools">
        <label className="field search">
          <Search size={17} />
          <input
            type="search"
            aria-label="搜索活动"
            value={q}
            placeholder="搜索名称、项目或日期"
            onChange={(e) => {
              setQ(e.target.value);
              limit(24);
            }}
          />
        </label>
        <label className="field">
          <FilterIcon size={15} />
          <select
            aria-label="运动类型"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as Filter);
              limit(24);
            }}
          >
            {options.map((k) => (
              <option key={k} value={k}>
                {labelFor(k)} ({rows.filter((r) => fits(r, k)).length})
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
        <label className="field">
          <select
            value={sort}
            aria-label="排序方式"
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="date">最新优先</option>
            <option value="old">最早优先</option>
            <option value="km">距离最长</option>
            <option value="sec">时长最长</option>
            <option value="gain">爬升最多</option>
          </select>
          <ChevronDown size={15} />
        </label>
        {wall && (
          <button
            className="gps"
            aria-pressed={gps}
            onClick={() => setGps(!gps)}
          >
            <MapPin size={15} />
            仅看 GPS
          </button>
        )}
      </div>
      <div className="results">
        <b>{num(stats.count)} 项活动</b>
        <span>{num(stats.km, 2)} km</span>
        <span>{clock(stats.sec)}</span>
        <span>{num(stats.gain)} m 爬升</span>
      </div>
      {valid.length ? (
        <div className={wall ? 'tile-grid' : 'panel full-list'}>
          {!wall && (
            <div className="record-header">
              <span>活动</span>
              <span>里程</span>
              <span>时长</span>
              <span className="rec-alt">爬升</span>
              <span className="rec-hr">平均心率</span>
            </div>
          )}
          {valid
            .slice(0, count)
            .map((r) =>
              wall ? (
                <WallCard key={r.id} r={r} open={open} />
              ) : (
                <RecordLine key={r.id} row={r} open={open} />
              )
            )}
        </div>
      ) : (
        <div className="empty panel">
          <SearchX size={30} />
          <p>没有符合条件的活动</p>
          <button
            className="go"
            onClick={() => {
              setQ('');
              setFilter('all');
              setGps(false);
            }}
          >
            清除筛选
          </button>
        </div>
      )}
      {valid.length > count && (
        <button className="load" onClick={() => limit(count + 24)}>
          加载更多 <ChevronDown size={17} />
        </button>
      )}
    </section>
  );
}
export function History({
  all,
  choose,
}: {
  all: Activity[];
  choose: (p: string, k: Filter) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const records = all.filter((r) => fits(r, filter));
  const years = periodKeys(records, false).map((y) => ({
    y,
    ...total(where(records, y)),
  }));
  const max = Math.max(1, ...years.map((y) => y.count));
  const stats = total(records);
  return (
    <section className="panel hist">
      <div className="panel-head">
        <h2>按年统计</h2>
        <label className="field">
          <FilterIcon size={15} />
          <select
            aria-label="运动类型"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
          >
            {(
              [
                'all',
                'climbs',
                'runs',
                ...(Object.keys(sports) as Sport[]),
              ] as Filter[]
            ).map((k) => (
              <option key={k} value={k}>
                {labelFor(k)}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div className="results">
        <b>共 {num(stats.count)} 次</b>
        <span>{num(stats.km, 2)} km</span>
        <span>{clock(stats.sec)}</span>
        <span>{num(stats.gain)} m 爬升</span>
      </div>
      <div className="hist-head hist-row">
        <span>年份</span>
        <span>活动次数</span>
        <span>里程 (km)</span>
        <span>时长</span>
        <span>爬升 (m)</span>
      </div>
      {years.map((s) => (
        <button
          key={s.y}
          className="hist-row"
          onClick={() => choose(s.y, filter)}
          title={'查看' + s.y + (filter === 'all' ? '年总览' : '年活动')}
        >
          <b>{s.y}</b>
          <span className="hist-n">
            <i>
              <i style={{ width: (s.count / max) * 100 + '%' }} />
            </i>
            {s.count}
          </span>
          <span>{num(s.km, 2)}</span>
          <span>{clock(s.sec)}</span>
          <span>{num(s.gain)}</span>
          <ArrowUpRight size={16} />
        </button>
      ))}
    </section>
  );
}
