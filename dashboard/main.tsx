import {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import { X, ArrowUpRight, RefreshCw } from 'lucide-react';
import {
  base,
  coros,
  brand,
  live,
  getArchive,
  normalize,
  refresh,
  where,
  type Activity,
  type Filter,
  type Sport,
  sports,
  isGroup,
} from './data';
import {
  type Status,
  type View,
  Header,
  DateControl,
  Hero,
  About,
  views,
} from './Nav';
import { Trend, Distribution, SportStats, AllSports } from './Charts';
import { Records, History, Recent } from './Records';
import { Detail } from './Detail';
import { Galaxy } from './Galaxy';
import './app.css';
import './extras.css';
type Screen = { view: View; period: string; filter: Filter };
function fromUrl(rows: Activity[]): Screen {
  const params = new URLSearchParams(location.search);
  const year = params.get('year');
  const month = params.get('month');
  const legacy = year && month ? year + '-' + month.padStart(2, '0') : year;
  const p =
    params.get('period') === 'year'
      ? rows[0].year
      : params.get('period') || legacy;
  const view =
    views.find((v) => v.value === params.get('view'))?.value || 'home';
  const f = params.get('sport') || 'all';
  const filter = (isGroup(f) || Object.hasOwn(sports, f) ? f : 'all') as Filter;
  const period =
    p === 'all'
      ? ''
      : p && rows.some((r) => r.month === p || r.year === p)
        ? p
        : coros
          ? rows[0].year
          : rows[0].month;
  return { view, period, filter };
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dlg.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={dlg}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dlg.current) close();
      }}
    >
      <div className="modal-pad">
        <div className="panel-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="关闭">
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function OverviewCharts({
  rows,
  period,
  show,
  open,
  expand,
  covered,
}: {
  rows: Activity[];
  period: string;
  show: (key: Filter) => void;
  open: (row: Activity) => void;
  expand: () => void;
  covered: boolean;
}) {
  const [highlight, setHighlight] = useState<Sport[]>([]);
  return (
    <div className="overview-charts">
      <Distribution
        rows={rows}
        period={period}
        open={expand}
        show={show}
        highlight={setHighlight}
      />
      <Galaxy
        period={period}
        rows={rows}
        open={open}
        covered={covered}
        show={show}
        linked={highlight}
      />
    </div>
  );
}
function Dashboard({
  all,
  status,
  sync,
}: {
  all: Activity[];
  status: Status;
  sync: () => void;
}) {
  const [screen, setScreen] = useState(() => fromUrl(all));
  const { view, period, filter } = screen;
  const [pop, setPop] = useState<Activity | 'about' | 'sports' | null>(null);
  const rows = useMemo(() => where(all, period), [all, period]);
  const title = views.find((v) => v.value === view)!.name;
  useEffect(() => {
    document.title = title + ' · ' + brand;
  }, [title]);
  useEffect(() => {
    const restore = () => {
      setPop(null);
      setScreen(fromUrl(all));
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [all]);
  const move = (options: Partial<Screen>, replace = false) => {
    const nxt = { ...screen, ...options };
    const params = new URLSearchParams({
      view: nxt.view,
      period: nxt.period || 'all',
    });
    if (nxt.filter !== 'all') params.set('sport', nxt.filter);
    history[replace ? 'replaceState' : 'pushState'](null, '', '?' + params);
    setScreen(nxt);
    setPop(null);
    if (!replace) window.scrollTo(0, 0);
  };
  function show(k: Filter) {
    move({ view: 'activities', filter: k });
  }
  const go = (v: View) =>
    move({
      view: v,
      filter: v === 'activities' || v === 'wall' ? filter : 'all',
    });
  return (
    <>
      <Header
        view={view}
        go={go}
        status={status}
        sync={sync}
        about={() => setPop('about')}
      />
      <main className="wrap">
        <div className="title-row">
          <h1>{title}</h1>
          {view !== 'history' && (
            <DateControl
              period={period}
              rows={all}
              change={(p) => move({ period: p })}
            />
          )}
        </div>
        {status === 'offline' && (
          <button className="notice" onClick={sync}>
            暂时连不上实时数据，已显示最近保存的记录。点击重试。
          </button>
        )}
        {view === 'home' && (
          <>
            <Hero rows={rows} all={all} period={period} />
            <div className="dash-grid">
              <OverviewCharts
                key={period}
                rows={rows}
                period={period}
                show={show}
                expand={() => setPop('sports')}
                open={setPop}
                covered={!!pop}
              />
              <Recent rows={rows} more={() => show('all')} open={setPop} />
              <SportStats group="climbs" rows={rows} show={show} />
              <SportStats group="runs" rows={rows} show={show} />
              <Trend rows={rows} period={period} key={'trend-' + period} />
            </div>
          </>
        )}
        {view === 'history' && (
          <History
            all={all}
            choose={(p, k) =>
              move({
                view: k === 'all' ? 'home' : 'activities',
                period: p,
                filter: k,
              })
            }
          />
        )}
        {(view === 'activities' || view === 'wall') && (
          <Records
            key={view + period}
            rows={rows}
            wall={view === 'wall'}
            open={setPop}
            filter={filter}
            setFilter={(k) => move({ filter: k }, true)}
          />
        )}
        <footer>
          <button onClick={() => setPop('about')}>{brand} · X3</button>
          <a href={base + 'licenses/credits.txt'}>
            开源许可 <ArrowUpRight size={14} />
          </a>
        </footer>
      </main>
      {pop && (
        <Modal
          title={
            pop === 'sports'
              ? '运动分布'
              : pop === 'about'
                ? '关于此页'
                : '活动详情'
          }
          close={() => setPop(null)}
        >
          {pop === 'sports' ? (
            <AllSports rows={rows} show={show} />
          ) : pop === 'about' ? (
            <About status={status} latest={all[0].date} />
          ) : (
            <Detail row={pop} />
          )}
        </Modal>
      )}
    </>
  );
}
function App() {
  const [all, setAll] = useState<Activity[]>([]),
    [status, setStatus] = useState<Status>('busy');
  const archive = useRef<Awaited<ReturnType<typeof getArchive>> | null>(null);
  const connecting = useRef(false);
  const sync = useCallback(async () => {
    if (connecting.current) return;
    connecting.current = true;
    setStatus('busy');
    try {
      if (!archive.current || !live) {
        archive.current = await getArchive();
      }
      setAll(
        live ? await refresh(archive.current) : normalize(archive.current)
      );
      setStatus('ok');
    } catch {
      if (archive.current)
        setAll((rows) => (rows.length ? rows : normalize(archive.current!)));
      setStatus('offline');
    } finally {
      connecting.current = false;
    }
  }, []);
  useEffect(() => {
    let last = Date.now();
    const run = () => {
      last = Date.now();
      void sync();
    };
    const resume = () => {
      if (!document.hidden && Date.now() - last >= 3600000) run();
    };
    run();
    const id = window.setInterval(run, 3600000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [sync]);
  if (!all.length)
    return (
      <div className="loader">
        <RefreshCw size={22} className={status === 'busy' ? 'spin' : ''} />
        {status === 'busy' ? (
          '正在加载运动记录'
        ) : (
          <button onClick={sync}>加载失败，点击重试</button>
        )}
      </div>
    );
  return <Dashboard all={all} status={status} sync={sync} />;
}
createRoot(document.getElementById('root')!).render(<App />);
