import { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Rows3,
  Map,
  ChartNoAxesCombined,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Moon,
  Sun,
  RefreshCw,
  Activity as Pulse,
  Mountain,
  Clock3,
  Route,
  TrendingUp,
  TrendingDown,
  Camera,
  Check,
  RotateCcw,
  ArrowUpRight,
} from 'lucide-react';
import {
  type Activity,
  total,
  num,
  pad,
  periodLabel,
  periodKeys,
  prior,
  where,
  base,
  live,
} from './data';
export const views = [
  { value: 'home', name: '运动总览', icon: LayoutDashboard },
  { value: 'activities', name: '活动记录', icon: Rows3 },
  { value: 'wall', name: '轨迹墙', icon: Map },
  { value: 'history', name: '历史统计', icon: ChartNoAxesCombined },
] as const;
export type View = (typeof views)[number]['value'];
export function remember(key: string, value: string) {
  try {
    localStorage.setItem('rp-summit-' + key, value);
  } catch {}
}
export function read(key: string) {
  try {
    return localStorage.getItem('rp-summit-' + key);
  } catch {
    return null;
  }
}
export type Status = 'busy' | 'ok' | 'offline';
export function Header({
  view,
  go,
  status,
  sync,
  about,
}: {
  view: View;
  go: (view: View) => void;
  status: Status;
  sync: () => void;
  about: () => void;
}) {
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === 'dark'
  );
  const msg =
    status === 'ok' ? '已同步' : status === 'busy' ? '同步中' : '离线数据';
  const toggle = () => {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
    remember('theme', dark ? 'light' : 'dark');
    setDark(!dark);
  };
  return (
    <header className="mast">
      <div className="wrap nav">
        <button className="brand" onClick={() => go('home')}>
          <img src={base + 'mark.svg'} alt="" />
          <span>Running Page</span>
        </button>
        <nav>
          {views.map(({ value, name, icon: Icon }) => (
            <button
              key={value}
              aria-current={view === value ? 'page' : undefined}
              onClick={() => go(value)}
            >
              <Icon size={17.5} />
              {name}
            </button>
          ))}
        </nav>
        <div className="actions">
          <button
            className={'sync ' + status}
            onClick={sync}
            disabled={status === 'busy'}
            title="重新加载最新活动"
          >
            {status === 'busy' ? (
              <RefreshCw className="spin" size={13} />
            ) : (
              <i />
            )}
            {msg}
          </button>
          <span className="nav-line" />
          <button
            className="icon-btn theme"
            aria-label={dark ? '切换浅色' : '切换深色'}
            onClick={toggle}
          >
            {dark ? <Sun size={21} /> : <Moon size={20} />}
          </button>
          <button
            className="avatar"
            title="关于此页"
            aria-label="关于此页"
            onClick={about}
          >
            X3
          </button>
        </div>
      </div>
    </header>
  );
}
export function DateControl({
  rows,
  period,
  change,
}: {
  rows: Activity[];
  period: string;
  change: (p: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const months = periodKeys(rows, true),
    years = periodKeys(rows, false);
  const monthly = period.length === 7,
    yearly = period.length === 4;
  const choices = monthly ? months : years,
    idx = choices.indexOf(period);
  const yr = period.slice(0, 4) || years[0];
  const use = (p: string) => {
    change(p);
    setOpen(false);
  };
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, []);
  return (
    <div className="date-controls" ref={ref}>
      <div className="segments period-switch">
        <button
          aria-pressed={monthly}
          onClick={() =>
            use(monthly ? period : months.find((p) => p.startsWith(yr))!)
          }
        >
          月度
        </button>
        <button aria-pressed={yearly} onClick={() => use(yr)}>
          年度
        </button>
        <button aria-pressed={!period} onClick={() => use('')}>
          全部
        </button>
      </div>
      {period && (
        <div className="date-box">
          <button
            aria-label="上一期"
            disabled={idx === choices.length - 1}
            onClick={() => use(choices[idx + 1])}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            className="date-label"
            aria-label="选择时间"
            aria-expanded={open}
            onClick={() => {
              setYear(yr);
              setOpen(!open);
            }}
          >
            <CalendarDays size={16} />
            {periodLabel(period)}
            <ChevronDown size={14} />
          </button>
          <button
            aria-label="下一期"
            disabled={idx <= 0}
            onClick={() => use(choices[idx - 1])}
          >
            <ChevronRight size={17} />
          </button>
          {open && (
            <div className="date-pop">
              {monthly && (
                <div className="year-sel">
                  <select
                    aria-label="选择年份"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}年
                      </option>
                    ))}
                  </select>
                  <button onClick={() => use(months[0])}>
                    <RotateCcw size={14} />
                    最新月份
                  </button>
                </div>
              )}
              <div className="date-grid">
                {(monthly
                  ? Array.from(
                      { length: 12 },
                      (_, i) => year + '-' + pad(i + 1)
                    )
                  : years
                ).map((p, i) => (
                  <button
                    key={p}
                    aria-pressed={period === p}
                    disabled={!choices.includes(p)}
                    onClick={() => use(p)}
                  >
                    {monthly ? i + 1 + '月' : p}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export const scenes = [
  { file: 'himalaya', by: 'Sushil Thapa', name: '鱼尾峰', id: 'YCja09OBTcA' },
  {
    file: 'annapurna-sunrise',
    by: 'Embla Voss',
    name: '安纳普尔纳南峰',
    id: 'eGBlMp3NBSE',
  },
  {
    file: 'ama-dablam',
    by: 'Sylwia Bartyzel',
    name: '阿玛达布拉姆峰',
    id: 'EyfaU0DgZEE',
  },
];
export function Hero({
  rows,
  all,
  period,
}: {
  rows: Activity[];
  all: Activity[];
  period: string;
}) {
  const [scene, setScene] = useState(() => Number(read('photo')) % 3 || 0);
  const pic = scenes[scene];
  const stats = total(rows);
  const prev = total(where(all, prior(period)));
  const diff = prev.km ? (stats.km / prev.km - 1) * 100 : 0;
  const minutes = Math.floor(Math.round(stats.sec) / 60);
  return (
    <section
      className={'hero scene-' + scene}
      style={
        { '--photo': 'url(' + base + pic.file + '.jpg)' } as React.CSSProperties
      }
      aria-label="运动数据概览"
    >
      <div className="hero-label">
        <Route size={18} />
        总里程
      </div>
      <div className="km">
        <strong>{num(stats.km, 2)}</strong>
        <em>km</em>
        {prev.km > 0 && (
          <div className="compare">
            {diff >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
            较上{period.length === 7 ? '月' : '年'} {diff >= 0 ? '+' : ''}
            {num(diff, 1)}%
          </div>
        )}
      </div>
      <div className="measures">
        <div>
          <span>
            <Pulse />
            运动次数
          </span>
          <b>
            {num(stats.count)}
            <small>次</small>
          </b>
        </div>
        <div>
          <span>
            <Clock3 />
            运动时长
          </span>
          <b>
            {num(Math.floor(minutes / 60))}
            <small>h</small>
            {pad(minutes % 60)}
            <small>m</small>
          </b>
        </div>
        <div>
          <span>
            <Mountain />
            累计爬升
          </span>
          <b>
            {num(stats.gain)}
            <small>m</small>
          </b>
        </div>
        <div>
          <span>
            <CalendarDays />
            运动天数
          </span>
          <b>
            {num(stats.days)}
            <small>天</small>
          </b>
        </div>
      </div>
      <button
        className="scene-btn"
        onClick={() => {
          const next = (scene + 1) % scenes.length;
          setScene(next);
          remember('photo', String(next));
        }}
        title={'更换封面 · ' + pic.by}
        aria-label="更换封面"
      >
        <Camera size={14} />
        {pic.name}
      </button>
    </section>
  );
}
export function About({ latest, status }: { latest: string; status: Status }) {
  return (
    <div className="about">
      <h3>
        <img src={base + 'mark.svg'} alt="" /> Running Page
      </h3>
      <p>
        {status === 'ok' ? <Check size={16} /> : null}{' '}
        {status === 'ok'
          ? live
            ? '已同步 NAS 运动记录'
            : '已同步运动归档'
          : '使用本地数据快照'}
        ，最近一次活动在 {latest}。
      </p>
      <h4>封面摄影</h4>
      {scenes.map((pic) => (
        <a
          key={pic.id}
          target="_blank"
          rel="noreferrer"
          href={'https://unsplash.com/photos/' + pic.id}
        >
          {pic.name} · {pic.by} / Unsplash <ArrowUpRight size={14} />
        </a>
      ))}
      <p>
        攀岩图标由 Abner Ignatius 创作，来自 Noun Project。
        <br />
        <a href={base + 'licenses/credits.txt'}>开源许可与署名</a>
      </p>
    </div>
  );
}
