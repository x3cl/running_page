import {
  memo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as Pointer,
} from 'react';
import { ChevronDown, Minus, Pause, Play, Plus, Scan } from 'lucide-react';
import { ArcheryIcon } from '../src/components/ArcheryIcon';
import { ROCK_CLIMBING_ICON_PATH } from '../src/components/ClimbingIcon';
import { FITNESS_ICON_PATH } from './FitnessIcon';
import {
  type Activity,
  type Sport,
  clock,
  groups,
  isClimb,
  num,
  periodLabel,
  routeOf,
  sports,
} from './data';
import type { Spiral } from './spiral.worker';
import './Galaxy.css';

type ShowSport = (kind: Sport) => void;

const Legend = memo(function Legend({
  rows,
  show,
  highlight,
}: {
  rows: Activity[];
  show: ShowSport;
  highlight: (sport?: Sport) => void;
}) {
  return (
    <div className="legend galaxy-legend">
      {groups(rows).map(({ key, label, count, color }) => (
        <button
          key={key}
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') highlight(key);
          }}
          onPointerLeave={() => highlight()}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) highlight(key);
          }}
          onBlur={() => highlight()}
          onClick={() => show(key)}
          aria-label={'查看' + label + '记录，共' + num(count) + '次'}
        >
          <i style={{ background: color }} />
          <span>{label}</span>
          <b>
            {num(count)}
            <small> 次</small>
          </b>
        </button>
      ))}
    </div>
  );
});

const Artwork = memo(function Artwork({
  rows,
  layout,
}: {
  rows: Activity[];
  layout: Spiral;
}) {
  const { radius: r, marks, links } = layout;
  const hitWidth = Math.max(9, Math.min(16, r / 160));
  return (
    <svg
      viewBox={[-r, -r, 2 * r, 2 * r].join(' ')}
      width="100%"
      height="100%"
      aria-hidden="true"
    >
      <defs>
        <path id="galaxy-climb" d={ROCK_CLIMBING_ICON_PATH} />
        <path id="galaxy-lift" d={FITNESS_ICON_PATH} />
      </defs>
      <path
        d={links}
        stroke="var(--muted)"
        strokeWidth={1.2}
        strokeDasharray="2 4"
        fill="none"
        opacity={0.52}
        pointerEvents="none"
      />
      <g>
        {marks.map((mark, i) => {
          const row = rows[i],
            key = row.sport;
          const climb = isClimb(key),
            bow = key === 'archery',
            lift = key === 'strength';
          const pos = mark.start || mark.origin;
          const manual = climb && !row.sec && !row.km;
          return (
            <g
              key={row.id}
              data-index={i}
              data-sport={key}
              opacity={'var(--show-' + key + ', var(--others, 1))'}
              color={sports[key].color}
              fill="currentColor"
            >
              {mark.path && (
                <g
                  className="galaxy-ink"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path
                    d={mark.path}
                    stroke="currentColor"
                    className="galaxy-track"
                  />
                  <path
                    d={mark.path}
                    stroke="transparent"
                    strokeWidth={hitWidth}
                  />
                </g>
              )}
              {!bow && (
                <circle
                  className="galaxy-ink"
                  cx={mark.entry.x}
                  cy={mark.entry.y}
                  r={2.2}
                />
              )}
              {(!mark.path || climb || bow || lift) && (
                <g
                  className={climb ? undefined : 'galaxy-ink'}
                  transform={
                    'translate(' +
                    pos.x +
                    ' ' +
                    pos.y +
                    ') ' +
                    (mark.start ? 'scale(.85)' : 'rotate(' + mark.angle + ')')
                  }
                >
                  {climb ? (
                    <>
                      <circle r={13.5} fill="transparent" />
                      <rect
                        x={-11}
                        y={-11}
                        width={22}
                        height={22}
                        rx={7}
                        fill="#192841"
                        stroke={manual ? 'currentColor' : 'none'}
                        strokeDasharray="2.5 3"
                      />
                    </>
                  ) : (
                    <circle
                      r={13.5}
                      fill="currentColor"
                      fillOpacity={0.11}
                      stroke="currentColor"
                      strokeOpacity={0.34}
                    />
                  )}
                  {bow ? (
                    <ArcheryIcon x={-12} y={-12} />
                  ) : climb || lift ? (
                    <use
                      href={climb ? '#galaxy-climb' : '#galaxy-lift'}
                      transform={climb ? 'scale(.76)' : 'scale(.9)'}
                    />
                  ) : (
                    <circle r="5" />
                  )}
                </g>
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
});

type Point = { x: number; y: number };
const center = { x: 0, y: 0 };
const initial = { ...center, k: 1 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = ([a, b]: Point[]) =>
  b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
const clamp = (v: number, bound: number) =>
  Math.min(bound, Math.max(-bound, v));
// Keep the point under the cursor (or the pinch midpoint) anchored during zoom.
function camera(
  c: typeof initial,
  scale: number,
  from = center,
  to = from,
  extent = 0
) {
  const k = Math.max(0.45, Math.min(18, c.k * scale));
  const bound = extent * (k * 0.47 + 0.26);
  return {
    k,
    x: clamp(to.x - ((from.x - c.x) * k) / c.k, bound),
    y: clamp(to.y - ((from.y - c.y) * k) / c.k, bound),
  };
}
function hit(target: EventTarget) {
  const index = (target as Element).closest<SVGElement>('[data-index]')?.dataset
    .index;
  return index === undefined ? -1 : Number(index);
}

type Props = {
  rows: Activity[];
  period: string;
  open: (row: Activity) => void;
  covered: boolean;
  show: ShowSport;
  linked: Sport[];
};
export function Galaxy({ rows, period, open, covered, show, linked }: Props) {
  const host = useRef<HTMLElement>(null),
    stage = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false),
    [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(
    () => !matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [result, setResult] = useState<{ items: Activity[]; layout: Spiral }>();
  const [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  const [cam, setCam] = useState(initial);
  const [drag, setDrag] = useState(false);
  const [highlight, setHighlight] = useState<Sport>();
  const [hover, setHover] = useState<Point & { index: number }>();
  const pointers = useRef(new Map<number, Point>());
  const tap = useRef<(Point & { index: number }) | null>(null);
  const layout = result?.items === rows ? result.layout : undefined;
  const tip = hover && rows[hover.index];
  const active = highlight ? [highlight] : linked;
  const emphasis: CSSProperties = active.length
    ? ({
        ...Object.fromEntries(active.map((key) => ['--show-' + key, 1])),
        '--others': 0.14,
      } as CSSProperties)
    : {};

  useEffect(() => {
    const node = host.current!;
    let checkFrame = 0,
      anchorFrame = 0;
    function checkVisibility() {
      checkFrame = 0;
      const rect = node.getBoundingClientRect();
      const onScreen = rect.bottom > 0 && rect.top < window.innerHeight;
      setVisible(onScreen);
      if (onScreen) setStarted(true);
    }
    function schedule() {
      if (!checkFrame) checkFrame = requestAnimationFrame(checkVisibility);
    }
    // Responsive cards can still change size on the first paint.
    // Check explicitly after the jump even if there is no new scroll event.
    if (location.hash === '#galaxy') {
      anchorFrame = requestAnimationFrame(() => {
        anchorFrame = requestAnimationFrame(() => {
          if (location.hash === '#galaxy') {
            node.scrollIntoView({ block: 'center' });
            schedule();
          }
        });
      });
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      cancelAnimationFrame(checkFrame);
      cancelAnimationFrame(anchorFrame);
    };
  }, []);

  useEffect(() => {
    setHighlight(undefined);
    if (!started || !rows.length) return;
    let disposed = false,
      worker: Worker | undefined;
    setFailed(false);
    const fail = () => {
      worker?.terminate();
      if (!disposed) setFailed(true);
    };
    Promise.all(rows.map(async (r) => (await routeOf(r)) || ''))
      .then((paths) => {
        if (disposed) return;
        worker = new Worker(new URL('./spiral.worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (e: MessageEvent<Spiral>) => {
          if (!disposed) setResult({ items: rows, layout: e.data });
          worker?.terminate();
        };
        worker.onerror = fail;
        worker.postMessage(paths);
      })
      .catch(fail);
    return () => {
      disposed = true;
      worker?.terminate();
    };
  }, [started, rows, retry]);

  useEffect(() => {
    const node = stage.current!;
    if (!layout) return;
    function wheel(e: WheelEvent) {
      const rect = node.getBoundingClientRect();
      const point = {
        x: e.clientX - rect.left - rect.width / 2,
        y: e.clientY - rect.top - rect.height / 2,
      };
      // Keep page scrolling available in the side gutters.
      if (Math.abs(point.x) > rect.height * 0.54 && !e.ctrlKey) return;
      if (!e.deltaY) return;
      e.preventDefault();
      const factor = Math.exp(
        clamp(
          -e.deltaY * (e.deltaMode ? 0.12 : e.ctrlKey ? 0.012 : 0.0025),
          0.4
        )
      );
      setHover(undefined);
      setCam((c) => camera(c, factor, point, point, rect.height));
    }
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [layout]);

  function coords(e: Pointer<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left - rect.width / 2,
      y: e.clientY - rect.top - rect.height / 2,
    };
  }
  function down(e: Pointer<HTMLDivElement>) {
    if (!layout || e.button !== 0) return;
    const p = coords(e);
    pointers.current.set(e.pointerId, p);
    tap.current =
      pointers.current.size === 1 ? { ...p, index: hit(e.target) } : null;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(true);
    setHover(undefined);
  }
  function move(e: Pointer<HTMLDivElement>) {
    const p = coords(e),
      active = pointers.current;
    if (!active.has(e.pointerId)) {
      if (e.pointerType === 'touch' || active.size) return;
      const index = hit(e.target),
        { clientWidth: w, clientHeight: h } = e.currentTarget;
      setHover(
        index < 0
          ? undefined
          : {
              index,
              x: Math.max(8, Math.min(w - 222, p.x + w / 2 + 15)),
              y: p.y + h / 2 > h - 100 ? p.y + h / 2 - 93 : p.y + h / 2 + 18,
            }
      );
      return;
    }
    if (tap.current && distance(tap.current, p) < 4) return;
    tap.current = null;
    const before = Array.from(active.values());
    active.set(e.pointerId, p);
    const after = Array.from(active.values());
    const factor =
      after.length === 2
        ? distance(after[0], after[1]) /
          Math.max(1, distance(before[0], before[1]))
        : 1;
    const extent = e.currentTarget.clientHeight;
    setCam((c) => camera(c, factor, mid(before), mid(after), extent));
  }
  function finish(e: Pointer<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    if (!pointers.current.size) setDrag(false);
    const point = tap.current;
    tap.current = null;
    if (
      e.type === 'pointerup' &&
      point &&
      point.index >= 0 &&
      distance(point, coords(e)) < 5
    )
      open(rows[point.index]);
  }
  function zoom(k: number) {
    const extent = stage.current!.clientHeight;
    setCam((c) => camera(c, k, center, center, extent));
  }
  const toggle = playing ? '暂停旋转' : '继续旋转';
  return (
    <section id="galaxy" className="panel" ref={host} aria-label="轨迹星系">
      <div className="panel-head galaxy-top">
        <div className="galaxy-title">
          <h2>轨迹星系</h2>
          <p>
            {periodLabel(period)} · {num(rows.length)} 项活动
          </p>
        </div>
        <div className="segments sm galaxy-controls">
          <button
            aria-label={toggle}
            title={toggle}
            onClick={() => setPlaying((v) => !v)}
          >
            {playing ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
          </button>
          <button
            aria-label="缩小轨迹"
            title="缩小轨迹"
            disabled={cam.k <= 0.45}
            onClick={() => zoom(1 / 1.33)}
          >
            <Minus size={18} />
          </button>
          <button
            aria-label="放大轨迹"
            title="放大轨迹"
            disabled={cam.k >= 18}
            onClick={() => zoom(1.33)}
          >
            <Plus size={18} />
          </button>
          <button
            aria-label="重置视图"
            title="重置视图"
            onClick={() => setCam(initial)}
          >
            <Scan size={17} />
          </button>
        </div>
      </div>
      <div className="galaxy-body">
        <div
          className="galaxy-stage"
          ref={stage}
          style={emphasis}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
          onPointerLeave={() => setHover(undefined)}
          data-drag={drag}
          data-ready={!!layout}
          data-zoomed={cam.k !== 1 || cam.x !== 0 || cam.y !== 0}
        >
          {layout ? (
            <div
              className="galaxy-camera"
              style={{
                transform:
                  'translate(' +
                  cam.x +
                  'px,' +
                  cam.y +
                  'px) scale(' +
                  cam.k +
                  ')',
              }}
            >
              <div
                className="galaxy-spin"
                style={{
                  animationPlayState:
                    playing && visible && !covered && !drag
                      ? 'running'
                      : 'paused',
                }}
              >
                <Artwork rows={rows} layout={layout} />
              </div>
            </div>
          ) : (
            <div role="status">
              {!rows.length ? (
                '这段时间没有活动'
              ) : failed ? (
                <>
                  轨迹加载失败{' '}
                  <button onClick={() => setRetry((n) => n + 1)}>
                    重新加载
                  </button>
                </>
              ) : (
                '正在排列运动轨迹…'
              )}
            </div>
          )}
          {hover && tip && !covered && (
            <div className="galaxy-tip" style={{ left: hover.x, top: hover.y }}>
              <span>
                <i style={{ background: sports[tip.sport].color }} />
                {sports[tip.sport].label}
              </span>{' '}
              · {tip.date} {tip.time}
              <strong>{tip.title}</strong>
              {!!tip.km && num(tip.km, 2) + ' km  '}
              {!!tip.sec && clock(tip.sec)}
              {tip.hr ? '  ' + num(tip.hr) + ' bpm' : ''}
            </div>
          )}
        </div>
        <p className="galaxy-help">
          <span>拖动平移 · 滚轮缩放 · </span>
          <span>双指缩放 · </span>点选查看详情
        </p>
        <details
          className="galaxy-key"
          onToggle={() => setHighlight(undefined)}
        >
          <summary>
            运动图例
            <ChevronDown size={14} />
          </summary>
          <Legend rows={rows} show={show} highlight={setHighlight} />
        </details>
      </div>
    </section>
  );
}
