// 오더 이어 가기(2026-12-30 사용자 요청: "오더가 없으면 오더를 빨리 넣을 수 있게", "계속 쉬지 않고 보내야 되거든").
// 홈 바둑판 칸의 빈 곳에 ① 이번 주와 다음 주 상차 대수 ② 오더가 끊겼는지 한 줄 ③ 곧 실을 선적의 빈칸을 보인다. JPG에는 쓰지 않는다.
// - 오더 끊김: 잡힌 마지막 상차일 + 그 바이어의 보통 간격이 7일 안으로 다가왔거나 지났을 때.
// - 보통 간격: 이번 시즌(7월부터) 상차일 사이 날 수의 가운데 값(하루 차이로 나눠 실은 것은 한 번으로). 상차일이 셋이 안 되면
//   간격을 모르니 마지막 운송이 항공이면 7일, 배면 14일로 본다.
// - 시즌이 끝난 과일만 사던 바이어(예: 단감만)도 띠를 보인다(2026-12-31 사용자 지적). 다른 과일을 권할 수 있어서.
//   띠 위의 과일 이름은 지금 나가는 과일(누구에게든 최근 30일 안에 실었거나 앞으로 실을 것)이 먼저, 없으면 이번 시즌에 샀던 과일.
import { addDays, daysBetween, fmtKoShort, weekdayKo } from './dates.js';
import { countShipments, seasonStartIso, shortNo, sortByNo } from './schedule.js';
import { isUnverified } from './marks.js';
import { isTbdBuyer } from './undecided.js';

export const WEEKS = 2; // 이번 주, 다음 주(2026-12-31 사용자 요청 "이번 주랑 다음 주까지만")
export const ASK_DAYS = 7; // 다음 상차 때가 이만큼 남으면 부른다
const FRUIT_DAYS = 30;
const DEFAULT_GAP = { air: 7, sea: 14 };

/** 그 주의 월요일 */
export function weekStart(iso) {
  return addDays(iso, -((['월', '화', '수', '목', '금', '토', '일']).indexOf(weekdayKo(iso))));
}

function median(list) {
  const a = list.slice().sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
}

/** 상차일들 사이 보통 간격(일). 상차일이 셋(간격 둘)이 안 되면 null */
export function usualGap(dates) {
  const days = [...new Set(dates)].sort();
  const gaps = days.slice(1).map((d, i) => daysBetween(days[i], d)).filter((g) => g > 1);
  return gaps.length >= 2 ? median(gaps) : null;
}

/** 지금 나가는 과일: 누구에게든 최근 30일 안에 실었거나 앞으로 실을 것 */
export function runningFruits(rows, today) {
  const from = addDays(today, -FRUIT_DAYS);
  return new Set((rows || []).filter((r) => r.fruit && (r.loadDate ? r.loadDate >= from : !r.eta || r.eta >= today)).map((r) => r.fruit));
}

/**
 * 챙길 게 남은 앞으로의 선적: 산지 칸이 '확인필요'로 끝나거나(출고리스트에서 자동으로 들어온 줄), 7일 안에 싣는데 빈칸이 있는 것.
 * 상차가 가까운 것 하나와 나머지 수. { name: '3번', text: '스펙·바이어가 빈칸', more } 없으면 null
 */
export function blankSoon(rows, today) {
  const end = addDays(today, ASK_DAYS);
  const found = [];
  const next = sortByNo((rows || []).filter((r) => r.loadDate && r.loadDate >= today))
    .sort((a, b) => (a.loadDate < b.loadDate ? -1 : a.loadDate > b.loadDate ? 1 : 0));
  for (const r of next) {
    const origin = String(r.origin || '').replace(/\s+/g, '');
    const empty = r.loadDate > end ? [] : [
      !r.fruit && '과일', !r.ship && '운송', !r.specKo && '스펙',
      !r.eta && 'ETA', (r.price === null || r.price === undefined || r.price === '') && '바이어가', !origin && '산지'
    ].filter(Boolean); // 산지 '미정'은 빨간 꼬리표가 따로 있다
    const text = isUnverified(origin) ? '확인필요' : empty.length ? `${empty.slice(0, 2).join('·')}${empty.length > 2 ? ' 등' : ''} 빈칸` : '';
    if (text) found.push({ name: shortNo(r.no) ? shortNo(r.no) + '번' : r.fruit || '번호 없음', text });
  }
  return found.length ? { ...found[0], more: found.length - 1 } : null;
}

/**
 * 바이어 하나의 오더 흐름. rows는 그 바이어의 모든 줄(지난 것도), running은 runningFruits().
 * state: 'ask' 오더가 끊겼거나 곧 끊김(주황 띠) / 'ok' 이어지는 중 / 'rest' 이번 시즌 오더 없음
 * { state, text, weeks: [{ from, count }], last, gap, since, trips, fruits, blank }
 */
export function orderFlow(rows, today, running) {
  const from = seasonStartIso(today);
  const season = (rows || []).filter((r) => !r.loadDate || r.loadDate >= from);
  const dated = season.filter((r) => r.loadDate);
  const mon = weekStart(today);
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const a = addDays(mon, i * 7);
    const b = addDays(a, 6);
    return { from: a, count: countShipments(dated.filter((r) => r.loadDate >= a && r.loadDate <= b)) };
  });
  const last = dated.reduce((m, r) => (r.loadDate > m ? r.loadDate : m), '');
  // 상차일을 아직 안 적은 앞으로의 선적: 오더는 있다
  const undated = countShipments(season.filter((r) => !r.loadDate && (!r.eta || r.eta >= today)));
  const fruits = [...new Set(dated.concat().sort((a, b) => (a.loadDate < b.loadDate ? 1 : -1)).map((r) => r.fruit).filter(Boolean))];
  const live = fruits.filter((f) => running.has(f));
  const trips = countShipments(dated);
  const gap = usualGap(dated.map((r) => r.loadDate));
  const base = { weeks, last, gap, trips, fruits: live.length ? live : fruits, blank: blankSoon(rows, today), since: last && last < today ? daysBetween(last, today) : 0 };

  if (undated) return { ...base, state: 'ok', text: `상차일 미정 ${undated}대` };
  if (!last) return { ...base, state: 'rest', text: '이번 시즌 오더 없음' };

  const lastRow = dated.find((r) => r.loadDate === last);
  const due = addDays(last, gap || (lastRow.ship === '항공' ? DEFAULT_GAP.air : DEFAULT_GAP.sea));
  const ask = daysBetween(today, due) <= ASK_DAYS;
  const text = last < today
    ? ask ? `상차 끊긴 지 ${base.since}일` : '다음 오더 아직 없음'
    : ask ? `${fmtKoShort(last)} 뒤 비어요` : '' /* 넉넉히 잡힌 바이어는 글자 없이(2026-12-31 사용자 요청) */;
  return { ...base, due, state: ask ? 'ask' : 'ok', cut: ask && last < today, text };
}

/** 바이어마다의 오더 흐름. Map(바이어 이름 → orderFlow) */
export function orderFlows(data) {
  const running = runningFruits(data.rows, data.today);
  const byBuyer = new Map((data.buyers || []).map((b) => [b.name, []]));
  for (const r of data.rows || []) {
    if (!byBuyer.has(r.buyer)) byBuyer.set(r.buyer, []);
    byBuyer.get(r.buyer).push(r);
  }
  const out = new Map();
  for (const [name, rows] of byBuyer) if (!isTbdBuyer(name)) out.set(name, orderFlow(rows, data.today, running));
  return out;
}

/**
 * 홈 바둑판 칸에 오더 흐름을 붙인다. 순서는 buyerCards 그대로(다음 상차 가까운 순, 다 실었으면 ETA 순)이고,
 * '상차 끊긴 지 N일' 칸은 뒤로 모아 날수가 적은 순으로 놓는다(2026-12-31 사용자 요청 "뒤로 정렬 몰아줘 ... 작은숫자부터 큰숫자 순으로").
 * 이번 시즌 오더가 없는 칸은 날수를 모르니 그 뒤 맨 끝. 'N일 뒤 비어요' 칸은 실을 것이 남아 있어 제자리.
 */
export function flowTiles(cards, flows) {
  const group = (c) => (c.tbd ? (c.count ? 0 : 2) : !c.flow ? 0 : c.flow.cut ? 1 : c.flow.state === 'rest' && !c.count ? 2 : 0);
  return cards.map((c) => (c.tbd ? c : { ...c, flow: flows.get(c.buyer.name) }))
    .sort((a, b) => group(a) - group(b) || (group(a) === 1 ? a.flow.since - b.flow.since : 0));
}
