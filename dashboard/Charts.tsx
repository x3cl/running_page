import { useState, useRef, useLayoutEffect } from 'react';
import { ArrowUpRight, ChevronRight, Maximize2 } from 'lucide-react';
import {
  type Activity,
  type Filter,
  type Sport,
  type SportGroup,
  sportGroups,
  groups,
  total,
  num,
  clock,
  pad,
  sports,
  periodKeys,
} from './data';
import { SportMark } from './Sports';

const metrics = {
  km: ['里程', 'km'],
  sec: ['时长', 'h'],
  gain: ['爬升', 'm'],
  count: ['次数', '次'],
};
type Metric = keyof typeof metrics;
function graphSteps(max: number, metric: Metric) {
  const div = 4,
    raw = max / div || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step =
    ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * power >= raw) ??
      10) * power;
  return metric === 'count' || metric === 'gain' ? Math.ceil(step) : step;
}
function xyzPath(
  data: number[],
  x: (i: number) => number,
  y: (n: number) => number
) {
  // Cubic Hermite segments with bounded, same-sign slopes keep local extrema exact.
  const p = data.map((n, i) => [x(i), y(n)]);
  const slopes = p.slice(1).map((point, i) => point[1] - p[i][1]);
  const tangents = p.map((_, i) => {
    const a = slopes[i - 1],
      b = slopes[i];
    return i === 0
      ? b
      : i === p.length - 1
        ? a
        : a * b <= 0
          ? 0
          : (2 * a * b) / (a + b);
  });
  let path = 'M' + p[0].join(',');
  for (let i = 1; i < p.length; i++) {
    const [xx, yy] = p[i],
      [lx, ly] = p[i - 1],
      d = (xx - lx) / 3;
    path +=
      ' C' +
      [
        lx + d,
        ly + tangents[i - 1] / 3,
        xx - d,
        yy - tangents[i] / 3,
        xx,
        yy,
      ].join(' ');
  }
  return path;
}
type ListAction = (k: Filter) => void;
export function Trend({ rows, period }: { rows: Activity[]; period: string }) {
  const [metric, setMetric] = useState<Metric>('km');
  const [active, setActive] = useState<number | null>(null);
  const [{ width, height: H }, setSize] = useState({ width: 624, height: 216 });
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const obs = new ResizeObserver(([entry]) =>
      setSize({
        width: Math.max(200, entry.contentRect.width),
        height: Math.round(entry.contentRect.height),
      })
    );
    obs.observe(el.current!);
    return () => obs.disconnect();
  }, []);
  const month = period.length > 4,
    year = period.length === 4;
  const keys = month
    ? Array.from(
        {
          length: new Date(+period.slice(0, 4), +period.slice(5), 0).getDate(),
        },
        (_, i) => period + '-' + pad(i + 1)
      )
    : year
      ? Array.from({ length: 12 }, (_, i) => period + '-' + pad(i + 1))
      : periodKeys(rows, false).reverse();
  const labels = keys.map((k) =>
    month ? Number(k.slice(8)) + '日' : year ? Number(k.slice(5)) + '月' : k
  );
  const totals = keys.map((k) =>
    total(rows.filter((r) => r.date.startsWith(k)))
  );
  const values = totals.map((t) =>
    metric === 'sec' ? t.sec / 3600 : t[metric]
  );
  const peak = Math.max(0, ...values),
    peakAt = values.indexOf(peak),
    a = active !== null && active < keys.length ? active : peakAt;
  const step = graphSteps(peak, metric),
    ymax = step * 4;
  const bottom = H - 29,
    top = 22,
    left = ymax >= 100000 ? 59 : ymax >= 1000 || step % 1 > 0 ? 48 : 32,
    right = width - 14;
  const x = (i: number) =>
    left + ((right - left) * i) / Math.max(1, values.length - 1);
  const y = (n: number) => bottom - ((bottom - top) * n) / ymax;
  const line = xyzPath(values, x, y);
  const digits = (n: number) =>
    Number.isInteger(n) ? num(n) : String(+n.toFixed(4));
  const showLabel = (i: number) =>
    month
      ? i === 0 ||
        ((i + 1) % (width < 420 ? 7 : 5) === 0 && i < keys.length - 4) ||
        i === keys.length - 1
      : i %
          Math.ceil(
            ((width < 420 ? 42 : 36) * keys.length) / (right - left)
          ) ===
        0;
  const format = (i: number) =>
    metric === 'sec'
      ? clock(totals[i].sec)
      : num(values[i], metric === 'km' ? 2 : 0) + ' ' + metrics[metric][1];
  const bubble = a >= 0 && (active !== null || peak > 0);
  return (
    <section className="panel trend">
      <div className="panel-head">
        <h2>运动趋势</h2>
        <div className="segments sm">
          {(Object.keys(metrics) as Metric[]).map((k) => (
            <button
              key={k}
              aria-pressed={k === metric}
              onClick={() => {
                setMetric(k);
                setActive(null);
              }}
            >
              {metrics[k][0]}
            </button>
          ))}
        </div>
      </div>
      <div
        className="chart"
        ref={el}
        onPointerLeave={() => setActive(null)}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') {
            const xp = e.clientX - e.currentTarget.getBoundingClientRect().left;
            setActive(
              Math.min(
                keys.length - 1,
                Math.max(
                  0,
                  Math.round(((xp - left) / (right - left)) * (keys.length - 1))
                )
              )
            );
          }
        }}
        onClick={(e) => {
          const xp = e.clientX - e.currentTarget.getBoundingClientRect().left;
          setActive(
            Math.min(
              keys.length - 1,
              Math.max(
                0,
                Math.round(((xp - left) / (right - left)) * (keys.length - 1))
              )
            )
          );
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            setActive(
              Math.max(
                0,
                Math.min(keys.length - 1, a + (e.key === 'ArrowRight' ? 1 : -1))
              )
            );
          }
          if (e.key === 'Escape') setActive(null);
        }}
        tabIndex={0}
        role="slider"
        aria-label={metrics[metric][0] + '趋势'}
        aria-valuemin={1}
        aria-valuemax={keys.length}
        aria-valuenow={a + 1}
        aria-valuetext={labels[a] + ' ' + format(a)}
      >
        <svg
          width="100%"
          height={H}
          viewBox={'0 0 ' + width + ' ' + H}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--blue)" stopOpacity=".31" />
              <stop offset="1" stopColor="var(--blue)" stopOpacity=".035" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <text x="0" y={y(step * i) + 4}>
                {digits(step * i)}
              </text>
              <path
                d={'M' + left + ' ' + y(step * i) + ' H' + right}
                stroke="var(--line)"
                strokeDasharray={i ? '4 4' : 'none'}
              />
            </g>
          ))}
          {labels.map(
            (t, i) =>
              showLabel(i) && (
                <text key={i} x={x(i)} y={H - 4} textAnchor="middle">
                  {t}
                </text>
              )
          )}
          <path
            d={
              line +
              ' L' +
              right +
              ' ' +
              bottom +
              ' L' +
              left +
              ' ' +
              bottom +
              ' Z'
            }
            fill="url(#area)"
          />
          <path
            d={line}
            fill="none"
            stroke="var(--blue)"
            strokeWidth="2.75"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {bubble && (
            <g>
              <line
                stroke="var(--blue)"
                strokeWidth="1.3"
                opacity=".62"
                x1={x(a)}
                y1={y(values[a])}
                x2={x(a)}
                y2={bottom}
                strokeDasharray="3 4"
              />
              <circle
                cx={x(a)}
                cy={y(values[a])}
                r={10}
                fill="var(--blue)"
                opacity=".14"
              />
              <circle
                cx={x(a)}
                cy={y(values[a])}
                r="5.5"
                fill="var(--blue)"
                stroke="var(--card)"
                strokeWidth="2.6"
              />
            </g>
          )}
        </svg>
        {bubble && (
          <div
            className="bubble"
            style={{
              left: Math.min(
                width - 71,
                Math.max(left + (active === null ? 48 : 70), x(a))
              ),
              top: y(values[a]) - 13,
            }}
          >
            {active !== null && <span>{labels[a]}</span>}
            {format(a)}
          </div>
        )}
      </div>
    </section>
  );
}
export function Distribution({
  rows,
  period,
  open,
  show,
  highlight,
}: {
  rows: Activity[];
  period: string;
  open: () => void;
  show: ListAction;
  highlight: (sports: Sport[]) => void;
}) {
  const [hover, setHover] = useState(-1);
  const items = groups(rows);
  const cutoff = period.length === 7 ? 0 : 10;
  const shown = items.filter((item) => item.count > cutoff);
  const remaining = rows.length - shown.reduce((n, item) => n + item.count, 0);
  const pieces = remaining
    ? [
        ...shown,
        { label: '其余运动', color: '#a9b7ce', count: remaining, key: null },
      ]
    : shown;
  const onlyRest = shown.length === 0 && remaining > 0;
  function point(index: number) {
    setHover(index);
    const item = pieces[index];
    highlight(
      !item || onlyRest
        ? []
        : item.key
          ? [item.key]
          : items.filter((x) => x.count <= cutoff).map((x) => x.key)
    );
  }
  const selected = pieces[hover];
  const share = (n: number) =>
    ((n * 100) / rows.length).toFixed(1).replace(/\.0$/, '') + '%';
  let offset = 0;
  const separators: number[] = [];
  const gap = pieces.length > 1 ? Math.min(0.009, 0.05 / pieces.length) : 0;
  return (
    <section className="panel distribution">
      <div className="panel-head">
        <h2>运动分布</h2>
        <button
          className="go"
          aria-label="展开运动分布"
          title="查看全部项目"
          onClick={open}
        >
          全部 {items.length} 项 <Maximize2 size={14} />
        </button>
      </div>
      <div className={pieces.length > 6 ? 'mix-body many' : 'mix-body'}>
        <div className="donut">
          <svg viewBox="0 0 200 200" role="img" aria-label="各运动项目次数占比">
            {pieces.map((item, i) => {
              const len =
                (item.count / rows.length) * (1 - gap * pieces.length) + gap;
              const pos = offset;
              if (gap) separators.push(pos);
              offset += len;
              return (
                <circle
                  key={item.label}
                  r="83"
                  cx="100"
                  cy="100"
                  pathLength="1"
                  fill="none"
                  transform="rotate(-90 100 100)"
                  stroke={item.color}
                  strokeWidth={hover === i ? 27 : 23}
                  strokeDasharray={len + ' ' + (1 - len)}
                  strokeDashoffset={-pos}
                  opacity={!selected || hover === i ? 1 : 0.42}
                  onMouseEnter={() => point(i)}
                  onMouseLeave={() => point(-1)}
                  onClick={() => (item.key ? show(item.key) : open())}
                />
              );
            })}
            {/* Paint the gaps over the arcs so thin slices keep a usable hit area. */}
            {separators.map((pos, i) => (
              <line
                key={i}
                x1="100"
                x2="100"
                y1="2"
                y2="32"
                transform={`rotate(${pos * 360} 100 100)`}
                stroke="var(--card)"
                strokeWidth={gap * 2 * Math.PI * 83}
                pointerEvents="none"
              />
            ))}
          </svg>
          <button className="ring-core" onClick={open}>
            <b>{num(selected?.count ?? rows.length)}</b>
            <span>{selected ? selected.label : '运动次数'}</span>
          </button>
        </div>
        <div className="mix-details">
          <div className="legend">
            {pieces.map((item, i) => (
              <button
                key={item.label}
                onClick={() => (item.key ? show(item.key) : open())}
                onMouseEnter={() => point(i)}
                onMouseLeave={() => point(-1)}
                onFocus={() => point(i)}
                onBlur={() => point(-1)}
                data-active={i === hover}
              >
                <i style={{ background: item.color }} />
                <span>{item.label}</span>
                <b>
                  {num(item.count)}
                  <small> 次</small>
                </b>
                <em>{share(item.count)}</em>
              </button>
            ))}
          </div>
          {onlyRest && (
            <>
              <p className="mix-note">各项均未超过 {cutoff} 次</p>
              <button className="go" onClick={open}>
                查看运动明细
                <ChevronRight size={15} />
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
export function SportStats({
  group,
  rows,
  show,
}: {
  group: SportGroup;
  rows: Activity[];
  show: ListAction;
}) {
  const { label, kinds } = sportGroups[group];
  const running = group === 'runs';
  const prefix = running ? 'run' : 'climb';
  const all = rows.filter((r) => kinds.includes(r.sport));
  const summary = total(all);
  return (
    <section className={'panel stats-card ' + prefix + '-card'}>
      <div className="panel-head">
        <h2>{label}记录</h2>
        <button
          className="go"
          onClick={() => show(group)}
          aria-label={'查看全部' + label + '，共 ' + summary.count + ' 次'}
        >
          共 {summary.count} 次 <ArrowUpRight size={15} />
        </button>
      </div>
      <div className="stats-list">
        {kinds.map((k) => {
          const stats = total(all.filter((r) => r.sport === k));
          return (
            <button
              key={k}
              onClick={() => show(k)}
              className={'stats-row ' + prefix + '-row'}
            >
              <span className="stats-icon">
                <SportMark kind={k} size={24} />
              </span>
              <span className="stats-name">
                {sports[k].label}
                {running && <small>{num(stats.km, 2)} km</small>}
              </span>
              <b>
                {stats.count}
                <small> 次</small>
              </b>
              <span className="stats-bar">
                <i
                  style={{
                    width: (100 * stats.count) / (all.length || 1) + '%',
                    background: sports[k].color,
                  }}
                />
              </span>
              <ChevronRight size={15} />
            </button>
          );
        })}
      </div>
      {running && (
        <div className="stats-total">
          <span>累计里程</span>
          <b>{num(summary.km, 2)} km</b>
        </div>
      )}
      <div className="stats-total">
        <span>累计时长</span>
        <b>{clock(summary.sec)}</b>
      </div>
    </section>
  );
}
export function AllSports({
  rows,
  show,
}: {
  rows: Activity[];
  show: ListAction;
}) {
  return (
    <div className="all-sports">
      {groups(rows).map((g) => (
        <button key={g.key} onClick={() => show(g.key)}>
          <SportMark kind={g.key} size={21} />
          <span>{g.label}</span>
          <b>{num(g.count)} 次</b>
          <small>{num((100 * g.count) / rows.length, 1)}%</small>
          <ChevronRight size={15} />
        </button>
      ))}
    </div>
  );
}
