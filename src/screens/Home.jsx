// ① 홈: 맨 위 '바이어별 보기 / 상차일로 보기 / 달력으로 보기' 버튼(2026-10-20 사용자 요청, 바이어 검색은 없앰. 달력은 2026-11-02 사용자 요청).
// 홈 바탕은 아이보리, 바둑판 칸은 흰색(2026-10-20 사용자 요청).
// 바이어별 보기: 바이어 바둑판(두 칸씩, 모두 같은 크기). 2026-12-30 사용자 요청으로 '다음 상차' 줄을 빼고 빈 곳에 주별 상차 대수와
//   오더 상태를 넣었다. 순서는 다음 상차 가까운 순, 상차 끊긴 바이어는 뒤에 날수 적은 순(lib/orderFlow.js, components/OrderTile.jsx).
// 상차일로 보기: 앞으로의 일정(ETA가 오늘 이후이거나 미정)을 상차일 순으로 한 줄씩. 상차 당일까지만 보이고(지난 상차는 빠짐), 상차일 없는 줄은 맨 뒤.
//   위 '지난 일정' 버튼을 누르면 이번 시즌(7월부터) 지난 상차를 최근 날짜부터(2026-10-20 사용자 요청), 그동안 화면 바탕은 하늘색(2026-11-06 사용자 요청).
// 달력으로 보기: src/components/LoadCalendar.jsx
import { useEffect, useMemo, useState } from 'react';
import { useRemembered } from '../lib/uiMemory.js';
import { fmtKoDateTime, fmtKoShort, fmtKoYear } from '../lib/dates.js';
import { buyerCards, loadingDays, seasonLabel } from '../lib/schedule.js';
import { flowTiles, orderFlows } from '../lib/orderFlow.js';
import { navigate, buyerPath } from '../router.js';
import { Chip, Segmented } from '../components/Controls.jsx';
import OrderTile from '../components/OrderTile.jsx';
import LoadRow from '../components/LoadRow.jsx';
import LoadCalendar from '../components/LoadCalendar.jsx';
import { IconPlus } from '../components/icons.jsx';

const VIEWS = [
  { value: 'buyers', label: '바이어별 보기' },
  { value: 'load', label: '상차일로 보기' },
  { value: 'cal', label: '달력으로 보기' }
];

export default function Home({ data, fetchedAt, loading }) {
  const [viewRaw, setView] = useRemembered('home.view', 'buyers');
  const view = viewRaw === 'load' || viewRaw === 'cal' ? viewRaw : 'buyers';

  return (
    <div className="screen home">
      <header className="home-head">
        <div>
          <h1 className="title">바이어 스케줄</h1>
          <div className="sub">
            {loading && !fetchedAt ? '불러오는 중…' : fetchedAt ? `${fmtKoDateTime(fetchedAt)} 업데이트` : ''}
          </div>
        </div>
        {/* 시트 열기 버튼은 2026-11-11 사용자 요청으로 없앴다(+ 하나만) */}
        <div className="head-actions">
          <button type="button" className="btn-round" aria-label="스케줄 추가" onClick={() => navigate('/new')}>
            <IconPlus size={26} />
          </button>
        </div>
      </header>

      <div className="view-switch">
        <Segmented options={VIEWS} value={view} onChange={setView} label="보기" />
      </div>

      {view === 'load' ? <LoadingList data={data} /> : view === 'cal' ? <LoadCalendar data={data} /> : <BuyerTiles data={data} />}
    </div>
  );
}

// 바둑판 칸이 톡톡 나타나는 움직임은 앱을 처음 열 때 한 번만(뒤로 올 때마다 다시 하면 화면 넘김과 겹쳐 어지럽다)
let tilesIntroDone = false;

const FILTERS = [
  { key: 'all', label: '전체' },
  { key: 'move', label: '날짜 바뀜' }
];

function BuyerTiles({ data }) {
  const cards = useMemo(() => flowTiles(buyerCards(data), orderFlows(data)), [data]);
  const [filterRaw, setFilter] = useRemembered('home.tiles.filter', 'all');
  const keep = { all: (c) => !c.tbd, move: (c) => !c.tbd && !!c.move };
  const count = Object.fromEntries(FILTERS.map((f) => [f.key, cards.filter(keep[f.key]).length]));
  const filter = count[filterRaw] ? filterRaw : 'all'; // 걸러 볼 칸이 없어지면 전체로
  const shown = filter === 'all' ? cards : cards.filter(keep[filter]);
  const [intro, setIntro] = useState(() => !tilesIntroDone);
  useEffect(() => {
    tilesIntroDone = true;
    // 나타나기가 끝나면 끈다(목록이 새로 와서 칸 순서가 바뀌어도 다시 튀어나오지 않게)
    const t = setTimeout(() => setIntro(false), 1200);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      {count.move > 0 && (
        <div className="tile-filters">
          {FILTERS.map((f) => (
            <Chip key={f.key} on={filter === f.key} onClick={() => setFilter(f.key)}>{f.label} {count[f.key]}</Chip>
          ))}
        </div>
      )}
      <p className="tile-help">다음 상차 가까운 순이고, 상차가 끊긴 바이어는 뒤에 있어요. 숫자는 그 주에 싣는 대수예요.</p>
      <div className="tiles-wrap">
        <div className={'tiles' + (intro ? ' tiles-intro' : '')}>
          {shown.map((c, i) => (c.tbd ? (
            // @미정 칸: 이름과 미정 줄 수만, 숫자는 칸 한가운데(2026-11-02 사용자 요청)
            <button key={c.buyer.name} type="button" className="tile tile-tbd" style={{ '--i': i }}
              aria-label={`${c.buyer.name} 미정 ${c.count}건`} onClick={() => navigate(buyerPath(c.buyer.name))}>
              <div className="tile-name">{c.buyer.name}</div>
              <span className="tbd-count" style={{ '--d': Math.max(1, String(c.count).length) }} aria-hidden="true">{c.count}</span>
            </button>
          ) : (
            <OrderTile key={c.buyer.name} card={c} i={i} onOpen={() => navigate(buyerPath(c.buyer.name))} />
          )))}
          {filter === 'all' && (
            <button type="button" className="tile tile-add" style={{ '--i': shown.length }} onClick={() => navigate('/buyer/new')}>
              <IconPlus size={28} />
              <span>바이어 추가</span>
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** 상차일로 보기: 날짜 제목 아래 한 줄씩(줄 모양은 components/LoadRow.jsx) */
function LoadingList({ data }) {
  const [periodRaw, setPeriod] = useRemembered('home.load.period', 'future');
  const past = periodRaw === 'past';
  const days = useMemo(() => loadingDays(data, { past }), [data, past]);
  return (
    <div className={'loadlist' + (past ? ' past' : '')}>
      <div className="filters">
        <Chip on={past} onClick={() => setPeriod(past ? 'future' : 'past')}>지난 일정</Chip>
      </div>
      {past && <p className="period-note">이번 시즌({seasonLabel(data.today)}부터) 지난 상차예요. 최근 날짜부터 보여요.</p>}
      {!days.length && <div className="empty-box">{past ? '이번 시즌 지난 상차가 없어요.' : '앞으로 일정이 없어요.'}</div>}
      {days.map((d) => (
        <section key={d.key}>
          <h2 className="lday">
            {d.date ? fmtKoYear(d.date, data.today) : '상차일 미정'}
            {d.eta && <span className="nb">(ETA {fmtKoShort(d.eta)})</span>}
            {d.isToday && <span className="lday-tag today">오늘</span>}
          </h2>
          {d.rows.map((r) => <LoadRow key={r.id} r={r} eta={d.eta ? '' : r.eta} today={data.today} />)}
        </section>
      ))}
    </div>
  );
}
