import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { decode } from '@mapbox/polyline';
import {
  Clock3,
  HeartPulse,
  Mountain,
  Route as RouteIcon,
  MapPinOff,
} from 'lucide-react';
import { type Activity, clock, num, routeOf, shortDate, sports } from './data';
import { SportMark } from './Sports';
import './Detail.css';

// Keep north up and correct the longitude scale at the latitude of the activity.
function project(encoded: string, mini: boolean) {
  const points = decode(encoded);
  if (points.length < 2) return null;
  let south = 90,
    north = -90,
    west = 180,
    east = -180;
  for (const [lat, lon] of points) {
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
    north = Math.max(north, lat);
    south = Math.min(south, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
  }
  const cosine = Math.cos(((north + south) * Math.PI) / 360);
  const w = (east - west) * cosine,
    h = north - south;
  const extent = Math.max(w, h);
  if (!extent) return null;
  const scale = 240 / extent;
  const padding = mini ? 17 : 12;
  const width = w * scale + padding * 2,
    height = h * scale + padding * 2;
  let path = '',
    start = [0, 0],
    end = [0, 0];
  let prevX = -1,
    prevY = -1;
  const threshold = mini ? 1.2 : 0.25;
  for (let i = 0; i < points.length; i++) {
    const [lat, lon] = points[i];
    const x = (lon - west) * cosine * scale + padding,
      y = (north - lat) * scale + padding;
    if (i === 0) start = [x, y];
    if (i === points.length - 1) end = [x, y];
    else if (Math.abs(x - prevX) < threshold && Math.abs(y - prevY) < threshold)
      continue;
    path += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
    prevX = x;
    prevY = y;
  }
  return { path, start, end, viewBox: '0 0 ' + width + ' ' + height };
}

export function RouteArt({
  row,
  mini = false,
}: {
  row: Activity;
  mini?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const id = 'detail-route-' + useId().replace(/:/g, '');
  const [loaded, setLoaded] = useState<{ row: Activity; line?: string } | null>(
    null
  );
  const [visible, setVisible] = useState(!mini);
  useEffect(() => {
    if (!mini || !row.hasRoute || !host.current || visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    obs.observe(host.current);
    return () => obs.disconnect();
  }, [mini, row.hasRoute, visible]);
  useEffect(() => {
    if (!visible || !row.hasRoute || row.route) return;
    let active = true;
    routeOf(row)
      .then((line) => {
        if (active) setLoaded({ row, line });
      })
      .catch(() => {
        if (active) setLoaded({ row });
      });
    return () => {
      active = false;
    };
  }, [row, visible]);
  const line = row.route || (loaded?.row === row ? loaded.line : undefined);
  const drawing = useMemo(() => {
    if (!visible || !line) return null;
    try {
      return project(line, mini);
    } catch {
      return null;
    }
  }, [line, mini, visible]);
  const loading = row.hasRoute && (!visible || (!line && loaded?.row !== row));
  const color = sports[row.sport].color;
  const radius = mini ? 6.5 : 5.3;
  return (
    <div
      ref={host}
      className={'detail-art' + (mini ? ' detail-mini' : '')}
      aria-busy={loading}
    >
      {loading ? (
        <span className="detail-loading" aria-label="加载轨迹" />
      ) : drawing ? (
        <>
          <svg
            className="detail-route"
            viewBox={drawing.viewBox}
            role="img"
            aria-label={sports[row.sport].label + ' GPS 轨迹'}
          >
            <defs>
              <linearGradient
                id={id}
                x1="0"
                x2="1"
                y1="0"
                y2="1"
                gradientUnits="objectBoundingBox"
              >
                <stop stopColor={color} />
                <stop
                  offset="1"
                  stopColor={
                    'color-mix(in srgb, ' +
                    color +
                    ' 42%, ' +
                    (row.sport === 'run' ? '#14cbcf' : 'var(--blue)') +
                    ')'
                  }
                />
              </linearGradient>
            </defs>
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              {!mini && (
                <path
                  d={drawing.path}
                  stroke={color}
                  strokeOpacity=".13"
                  strokeWidth="9"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <path
                d={drawing.path}
                stroke={'url(#' + id + ') ' + color}
                strokeWidth={mini ? 2.25 : 3.1}
                vectorEffect="non-scaling-stroke"
              />
            </g>
            <g stroke="white" strokeWidth={mini ? 2.8 : 1.8}>
              <circle
                cx={drawing.start[0]}
                cy={drawing.start[1]}
                r={radius + 1}
                fill="#0eb78c"
              />
              <circle
                cx={drawing.end[0]}
                cy={drawing.end[1]}
                r={radius}
                fill="#fc6459"
              />
            </g>
          </svg>
          {!mini && (
            <div className="detail-key">
              <span>起点</span>
              <span>终点</span>
            </div>
          )}
        </>
      ) : mini ? (
        <SportMark kind={row.sport} size={42} />
      ) : (
        <div className="detail-nogps">
          <MapPinOff size={15} />
          {row.hasRoute ? '轨迹暂不可用' : '本次活动未记录 GPS 轨迹'}
        </div>
      )}
    </div>
  );
}

export function Detail({ row }: { row: Activity }) {
  const sport = sports[row.sport];
  const measures = [
    { icon: RouteIcon, title: '运动距离', value: num(row.km, 2), unit: 'km' },
    {
      icon: Clock3,
      title: row.estimatedTime ? '运动时长（估算）' : '运动时长',
      value: clock(row.sec),
      unit: '',
    },
    {
      icon: Mountain,
      title: row.estimatedGain ? '累计爬升（估算）' : '累计爬升',
      value: num(row.gain),
      unit: 'm',
    },
    {
      icon: HeartPulse,
      title: '平均心率',
      value: row.hr ? num(row.hr) : '—',
      unit: row.hr ? 'bpm' : '',
    },
  ];
  return (
    <article className="detail-body">
      <header className="detail-head">
        <span
          className="detail-icon"
          style={{
            background:
              'color-mix(in srgb, ' + sport.color + ' 13%, var(--soft))',
          }}
        >
          <SportMark kind={row.sport} size={22} />
        </span>
        <div>
          <h3>{row.title?.trim() || '未命名活动'}</h3>
          <div className="detail-info">
            <span>{sport.label}</span>
            <time dateTime={row.date + 'T' + row.time}>
              {row.year}年{shortDate(row.date)} {row.time}
            </time>
          </div>
        </div>
      </header>
      {row.hasRoute && (
        <div className="detail-map">
          <RouteArt row={row} />
        </div>
      )}
      <dl className="detail-metrics">
        {measures.map(({ icon: Icon, title, value, unit }) => (
          <div key={title}>
            <dt>
              <Icon size={15} strokeWidth={1.8} />
              {title}
            </dt>
            <dd>
              {value}
              {unit && <small>{unit}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {!row.hasRoute && <RouteArt row={row} />}
    </article>
  );
}
