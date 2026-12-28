// 날짜가 바뀐 선적(2026-12-26 사용자 요청): 출고리스트 때문에 ETA나 상차일이 바뀌면 홈 바둑판 칸 가운데에
// 노란 바탕 까만 글자로 "14번 ETA 바뀜, 1월 8일→12일". 바이어 화면 맨 위에는 바뀐 것을 모두 적는다. JPG에는 쓰지 않는다.
// - 창구가 줄마다 moves: { eta: { from, to, seq }, loadDate: {…} }를 보낸다(apps-script/Moves.js, 칸마다 마지막 변경 하나).
// - 지금 스케줄 값이 기록의 새 날짜와 같을 때만 보인다(그 뒤에 사람이 고쳤으면 안 보임).
// - 그날까지 보인다: ETA는 도착하는 날까지, 상차일은 상차하는 날까지. 비어 있던 날짜가 처음 채워진 것은 바뀐 것으로 안 본다.
import { fmtKoShort } from './dates.js';
import { shipmentKey, shortNo } from './schedule.js';

const FIELDS = [
  { key: 'loadDate', label: '상차' },
  { key: 'eta', label: 'ETA' }
];

/** 줄 하나의 바뀐 칸 [{ key, label, from, to, seq }] (상차, ETA 순) */
function movesOf(row, today) {
  const out = [];
  for (const f of FIELDS) {
    const m = row.moves && row.moves[f.key];
    if (m && m.from && m.to && m.from !== m.to && m.to === row[f.key] && m.to >= today) out.push({ ...f, from: m.from, to: m.to, seq: m.seq || 0 });
  }
  return out;
}

/**
 * 선적마다 하나로 묶은 바뀐 것, 최근 것이 앞. [{ key, name: '14번', fruits: [], moves: [...] }]
 * 같은 No.의 줄 여러 개는 같은 날짜로 바뀌었으면 하나로, 다르게 바뀌었으면 따로.
 */
export function movedShipments(rows, today) {
  const groups = new Map();
  for (const r of rows || []) {
    const moves = movesOf(r, today);
    if (!moves.length) continue;
    const no = shortNo(r.no);
    const key = (no ? shipmentKey(r) : r.id) + '|' + moves.map((m) => m.key + m.from + m.to).join('|');
    if (!groups.has(key)) groups.set(key, { key, name: no ? no + '번' : r.fruit || '번호 없음', fruits: [], moves });
    const g = groups.get(key);
    if (r.fruit && !g.fruits.includes(r.fruit)) g.fruits.push(r.fruit);
    g.moves = g.moves.map((m, i) => ({ ...m, seq: Math.max(m.seq, moves[i].seq) }));
  }
  const last = (g) => Math.max(...g.moves.map((m) => m.seq));
  return [...groups.values()].sort((a, b) => last(b) - last(a));
}

/** 달이 바뀌면 true(글자가 길어 좁은 칸에서 두 줄이 된다) */
const crossesMonth = (m) => m.from.slice(0, 7) !== m.to.slice(0, 7);

/** ['1월 8일', '12일'], 달이 바뀌면 ['12월 28일', '1월 4일'] */
export function moveDates(m) {
  return [fmtKoShort(m.from), crossesMonth(m) ? fmtKoShort(m.to) : `${Number(m.to.slice(8))}일`];
}

/**
 * 바둑판 칸에 넣을 것: 가장 최근에 바뀐 선적 하나와 나머지 수. 바뀐 게 없으면 null.
 * 칸이 작아서, 상차일과 ETA가 함께 바뀌었는데 자리가 모자라면(미정 알림이 있거나 둘 다 달이 바뀜) ETA만 보이고 나머지는 '외 N건'에 넣는다.
 * { title: '14번 ETA 바뀜', lines: [{ label, dates: [전, 후] }], more: 0 }
 */
export function tileMove(ships, { tight = false } = {}) {
  if (!ships.length) return null;
  const [s] = ships;
  const all = ships.reduce((n, g) => n + g.moves.length, 0);
  const shown = s.moves.length > 1 && (tight || s.moves.every(crossesMonth)) ? s.moves.filter((m) => m.key === 'eta') : s.moves;
  const one = shown.length === 1;
  return {
    title: `${s.name} ${one ? shown[0].label : '날짜'} 바뀜`,
    lines: shown.map((m) => ({ label: one ? '' : m.label, dates: moveDates(m) })),
    more: all - shown.length
  };
}
