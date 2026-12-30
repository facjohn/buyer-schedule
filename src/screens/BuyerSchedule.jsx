// ② 바이어 스케줄: 한 건 두 줄, No. 순(월 제목은 달이 바뀔 때만). 누르면 고치기, 길게 누르면 복제·삭제.
// 위에 '지난 일정' 버튼(기본은 앞으로의 일정 전부)과 과일 버튼(2026-10-19 사용자 요청: 다음 2개월·앞으로 전부 없앰).
// 지난 일정은 이번 시즌(7월 1일부터) 것만(2026-10-20 사용자 요청). 그 전 시즌은 시트에서 본다.
import { useEffect, useMemo, useState } from 'react';
import { filterPeriod, fruitsInOrder, groupInNoOrder, seasonLabel, seasonStartIso, sortByNo, sortRecentFirst } from '../lib/schedule.js';
import { fmtKo } from '../lib/dates.js';
import { isTbdBuyer, rowsForBuyer } from '../lib/undecided.js';
import { parseCalc, rowGuide } from '../lib/breakeven.js';
import { movedShipments } from '../lib/dateMoves.js';
import { canCheckLoad, canConfirmEta, etaConfirmed, loadChecked, markBy } from '../lib/marks.js';
import { useRemembered } from '../lib/uiMemory.js';
import { navigate, back } from '../router.js';
import ScheduleRow, { TableHead } from '../components/ScheduleRow.jsx';
import MoveList from '../components/DateMoves.jsx';
import { ActionSheet } from '../components/Sheet.jsx';
import { Chip } from '../components/Controls.jsx';
import { IconBack, IconClose, IconCopy, IconEdit, IconImage, IconPlus, IconTrash } from '../components/icons.jsx';

// 기간은 둘: 앞으로(future, 기본, ETA 미정 포함)와 지난 일정(past, 이번 시즌 것만)
function periodShows(period, eta, today) {
  return period === 'past' ? !!eta && eta < today && eta >= seasonStartIso(today) : !eta || eta >= today;
}

/** 방금 저장한 줄이 보이는 기간(지난 날짜로 저장하고 돌아왔는데 목록에 안 보이지 않게).
 *  이번 시즌 전 ETA는 어느 쪽에도 안 보이므로 지난 일정으로 넘기지 않는다(입력 화면이 미리 알림). */
function periodFor(eta, today) {
  return eta && eta < today && eta >= seasonStartIso(today) ? 'past' : 'future';
}

export default function BuyerSchedule({ data, buyerName, focusEta, focusFruit, onFocusUsed, onRemove, onMark }) {
  // 기간·과일 필터는 줄을 열었다 돌아와도 그대로. 방금 저장한 줄이 안 보이게 걸려 있으면 그 줄이 보이게 바꾼다.
  const [periodRaw, setPeriod] = useRemembered('buyer.period.' + buyerName, 'future', (prev) => {
    const p = prev === 'past' ? 'past' : 'future';
    return focusEta !== null && focusEta !== undefined && !periodShows(p, focusEta, data.today) ? periodFor(focusEta, data.today) : p;
  });
  const period = periodRaw === 'past' ? 'past' : 'future';
  // 과일을 비워 두고 저장한 줄(focusFruit '')도 과일 필터에 걸리면 안 보이므로 필터를 '전체'로(2026-11-10 검토)
  const savedJustNow = typeof focusFruit === 'string';
  const [fruit, setFruit] = useRemembered('buyer.fruit.' + buyerName, '',
    (prev) => (savedJustNow && prev && prev !== focusFruit ? '' : prev));
  const [menuRow, setMenuRow] = useState(null);
  // 방금 저장한 줄 표시는 이 화면을 처음 열 때 한 번만 쓴다
  useEffect(() => {
    if (onFocusUsed && ((focusEta !== null && focusEta !== undefined) || savedJustNow)) onFocusUsed();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [unmark, setUnmark] = useState(null); // 풀지 묻는 중인 표시 { row, kind }

  const buyer = data.buyers.find((b) => b.name === buyerName) || { name: buyerName, currency: 'USD' };
  // @미정은 바이어 미정 줄과 산지 미정 줄(다른 바이어 줄도)을 모아 보인다(2026-10-30 사용자 요청)
  const tbdView = isTbdBuyer(buyerName);
  const mine = useMemo(() => rowsForBuyer(data.rows, buyerName), [data, buyerName]);
  const calc = useMemo(() => parseCalc(data.calc), [data.calc]); // 본전 가격 안내 자료(없으면 안내 없음)
  const inPeriod = useMemo(() => filterPeriod(mine, period, data.today), [mine, period, data.today]);
  // 과일 버튼: 지금 보이는 일정에 있는 과일만, 품목 탭 순서로
  const fruits = useMemo(() => fruitsInOrder(inPeriod, data.fruits), [inPeriod, data.fruits]);
  const activeFruit = fruits.includes(fruit) ? fruit : ''; // 기억한 과일이 여기에 없으면 전체로
  const rows = useMemo(() => inPeriod.filter((r) => !activeFruit || r.fruit === activeFruit), [inPeriod, activeFruit]);
  // 앞으로: No. 순서대로(ETA 미정 줄도 제 번호 자리에). 지난 일정: ETA가 최근인 것이 맨 위(2026-10-20 사용자 요청). 월 제목은 달이 바뀔 때만
  const groups = groupInNoOrder(period === 'past' ? sortRecentFirst(rows) : sortByNo(rows), data.today);

  // 날짜 누르기: 표시는 바로, 푸는 것은 한 번 물어본다(실수로 풀리지 않게)
  const tapDate = (row, kind) => {
    if (kind === 'eta' ? etaConfirmed(row) : loadChecked(row)) setUnmark({ row, kind });
    else onMark(row, kind, true);
  };
  const canMark = rows.some((r) => canConfirmEta(r, data.today) || canCheckLoad(r, data.today));
  const anyMark = rows.some((r) => etaConfirmed(r) || loadChecked(r));

  const closeMenu = () => {
    setMenuRow(null);
    setConfirmDelete(false);
  };

  // 가격 조건(FOB/CIF)은 보이지 않는다(2026-10-19 사용자 요청)
  const sub = tbdView ? '바이어·산지 미정을 빨리 정해 주세요' : [buyer.country, buyer.currency].filter(Boolean).join(' · ');

  return (
    <div className="screen page with-bottom">
      <header className="page-head">
        <button type="button" className="icon-btn" aria-label="뒤로" onClick={() => back('/')}>
          <IconBack size={26} />
        </button>
        <div className="page-title">
          <h1>{buyerName}</h1>
          {sub && <div className="sub">{sub}</div>}
        </div>
        <button type="button" className="icon-btn" aria-label="바이어 고치기"
          onClick={() => navigate('/buyer/edit/' + encodeURIComponent(buyerName))}>
          <IconEdit size={22} />
        </button>
      </header>

      <div className="filters">
        <Chip on={period === 'past'} onClick={() => setPeriod(period === 'past' ? 'future' : 'past')}>지난 일정</Chip>
        {/* 과일이 한 가지여도 보인다(2026-10-19 사용자 요청: 프루티시마처럼 샤인머스캣만 있어도) */}
        {fruits.length > 0 && (
          <>
            <span className="chip-sep" aria-hidden="true" />
            <Chip on={!activeFruit} onClick={() => setFruit('')}>전체</Chip>
            {fruits.map((f) => (
              <Chip key={f} on={activeFruit === f} onClick={() => setFruit(f)}>{f}</Chip>
            ))}
          </>
        )}
      </div>

      {period === 'past' && (
        <p className="period-note">이번 시즌({seasonLabel(data.today)}부터) 지난 일정이에요. 그 전 시즌은 시트에서 봐요.</p>
      )}

      {/* 출고리스트 때문에 날짜가 바뀐 선적(홈 바둑판 칸의 노란 표시를 누르고 들어왔을 때 모두 보이게) */}
      {period === 'future' && !tbdView && <MoveList ships={movedShipments(inPeriod, data.today)} />}

      {canMark && !anyMark && <p className="period-note">날짜를 누르면 표시돼요. ETA는 바이어 컨펌, 상차일은 확인이에요.</p>}

      <div className="table">
        <TableHead />
        {groups.map((g) => (
          <section key={g.key}>
            <h2 className="month">{g.label}</h2>
            {g.rows.map((r) => (
              <ScheduleRow key={r.id} row={r} currency={buyerCurrency(data, r.buyer, buyer)} today={data.today} showBuyer={tbdView}
                guide={rowGuide(calc, data, r)}
                onMark={(kind) => tapDate(r, kind)}
                onTap={() => navigate('/edit/' + encodeURIComponent(r.id))}
                onLong={() => setMenuRow(r)} />
            ))}
          </section>
        ))}
        {!groups.length && (
          <div className="empty-box">
            {period === 'past' ? '이번 시즌 지난 일정이 없어요.' : '앞으로 일정이 없어요.'}
          </div>
        )}
      </div>

      <div className={'bottom-bar' + (tbdView ? '' : ' two-even')}>
        {/* @미정은 바이어에게 보낼 JPG가 없다 */}
        {!tbdView && (
          <button type="button" className="btn-secondary"
            onClick={() => navigate('/jpg/' + encodeURIComponent(buyerName))}>
            <IconImage size={20} /> JPG로 보내기
          </button>
        )}
        <button type="button" className="btn-primary"
          onClick={() => navigate('/new?buyer=' + encodeURIComponent(buyerName))}>
          <IconPlus size={22} /> 추가
        </button>
      </div>

      {unmark && (
        <ActionSheet
          title={[`No. ${unmark.row.no || ''} · ${unmark.kind === 'eta' ? 'ETA ' + fmtKo(unmark.row.eta) : '상차 ' + fmtKo(unmark.row.loadDate)}`,
            markBy(unmark.kind === 'eta' ? unmark.row.etaConfirmBy : unmark.row.loadCheckBy)].filter(Boolean).join(' · ')}
          onClose={() => setUnmark(null)}
          actions={[{
            label: unmark.kind === 'eta' ? '바이어 컨펌 풀기' : '확인 풀기', danger: true, icon: <IconClose />,
            onClick: () => { const u = unmark; setUnmark(null); onMark(u.row, u.kind, false); }
          }]}
        />
      )}

      {menuRow && (
        <ActionSheet
          title={`No. ${menuRow.no || ''} · ${menuRow.fruit} ${menuRow.specKo} · ${fmtKo(menuRow.eta)}`}
          onClose={closeMenu}
          actions={confirmDelete ? [
            { label: '정말 지울까요? 지우기', danger: true, icon: <IconTrash />, onClick: () => { const r = menuRow; closeMenu(); onRemove(r.id, [r.no ? 'No. ' + r.no : '', r.fruit, r.specKo, '지우기'].filter(Boolean).join(' ')); } }
          ] : [
            { label: `같은 컨테이너(No. ${menuRow.no || ''})에 사이즈 추가`, icon: <IconCopy />, onClick: () => { const id = menuRow.id; closeMenu(); navigate('/dup/' + encodeURIComponent(id)); } },
            { label: '다음 선적으로 복제', icon: <IconCopy />, onClick: () => { const id = menuRow.id; closeMenu(); navigate('/dup/' + encodeURIComponent(id) + '?as=next'); } },
            { label: '지우기', danger: true, icon: <IconTrash />, onClick: () => setConfirmDelete(true) }
          ]}
        />
      )}
    </div>
  );
}

/** 줄의 바이어가는 그 줄 바이어의 통화로(@미정 화면에는 여러 바이어 줄이 섞인다) */
function buyerCurrency(data, name, fallback) {
  const b = data.buyers.find((x) => x.name === name);
  return (b && b.currency) || fallback.currency || 'USD';
}
