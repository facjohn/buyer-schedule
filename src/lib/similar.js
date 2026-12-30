// 같은 선적이 두 줄로 적히지 않게, 저장하기 전에 비슷한 줄을 찾는다(2026-12-31 사용자 요청 "더블로 적힐 수가 있거든").
// 비슷함: 바이어가 같거나 그 줄이 바이어 미정, 과일이 같고, 운송이 같거나 한쪽이 비었고, 아직 도착 전이고,
// 둘 다 적힌 날짜(상차일·ETA)가 모두 항공 2일, 배 7일 안. 견줄 날짜가 하나도 없으면 묻지 않는다.
// 출고리스트를 맞추는 예약 작업과 같은 폭이다(한쪽만 바꾸지 말 것).
import { daysBetween } from './dates.js';
import { noYearOf } from './schedule.js';
import { isTbdBuyer } from './undecided.js';

export const SIMILAR_DAYS = { air: 2, sea: 7 };

const sameShipment = (r, s) => !!s && r.buyer === s.buyer && String(r.no ?? '') === String(s.no ?? '') && noYearOf(r) === s.noYear;

/**
 * draft: { buyer, fruit, ship, specKo, loadDate, eta }
 * skipId: 고치는 중인 줄, skipShipment: { buyer, no, noYear } 같은 번호에 일부러 더하는 선적
 * 가까운 순서로, 같은 선적(같은 No.)은 스펙이 같은 줄 하나만
 */
export function similarRows(rows, draft, today, { skipId = '', skipShipment = null } = {}) {
  if (!draft.fruit || !draft.buyer) return [];
  const found = [];
  for (const r of rows || []) {
    if (r.id === skipId || sameShipment(r, skipShipment)) continue;
    if (r.buyer !== draft.buyer && !isTbdBuyer(r.buyer)) continue;
    if (r.fruit !== draft.fruit) continue;
    if (r.ship && draft.ship && r.ship !== draft.ship) continue;
    const end = r.eta || r.loadDate;
    if (end && end < today) continue;
    const gaps = ['loadDate', 'eta'].filter((f) => r[f] && draft[f]).map((f) => Math.abs(daysBetween(r[f], draft[f])));
    if (!gaps.length) continue;
    const max = (draft.ship || r.ship) === '항공' ? SIMILAR_DAYS.air : SIMILAR_DAYS.sea;
    if (gaps.some((g) => g > max)) continue;
    const spec = String(draft.specKo || '').trim() && r.specKo === String(draft.specKo || '').trim() ? 0 : 1;
    found.push({ r, score: [r.buyer === draft.buyer ? 0 : 1, gaps.reduce((a, b) => a + b, 0) / gaps.length, spec] });
  }
  found.sort((a, b) => a.score[0] - b.score[0] || a.score[1] - b.score[1] || a.score[2] - b.score[2]);
  const seen = new Set();
  return found.map((x) => x.r).filter((r) => {
    if (r.no === null || r.no === undefined || r.no === '') return true;
    const k = `${r.buyer}|${noYearOf(r)}|${r.no}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const FILL_FIELDS = ['fruit', 'ship', 'specKo', 'specEn', 'loadDate', 'eta', 'origin', 'price', 'cost', 'workCost'];

/**
 * 이미 있던 줄의 빈칸만 방금 적은 값으로 채운다. 이미 적힌 값과 다르면 바꾸지 않고 따로 알려 준다.
 * have, draft: 입력 화면의 form 값(글자). { patch, diff: [{ field, value }] }
 */
export function fillBlanks(have, draft) {
  const patch = {};
  const diff = [];
  // 바이어 미정 줄이면 방금 고른 바이어를 정해 준다. 둘 다 미정이면 물량 확보 표시만 옮긴다
  if (isTbdBuyer(have.buyer) && draft.buyer && !isTbdBuyer(draft.buyer)) patch.buyer = draft.buyer;
  else if (isTbdBuyer(have.buyer) && draft.status && !have.status) patch.status = draft.status;
  for (const f of FILL_FIELDS) {
    const v = String(draft[f] ?? '').trim();
    const cur = String(have[f] ?? '').trim();
    if (!v || v === cur) continue;
    if (!cur) patch[f] = v;
    else if (f !== 'specEn') diff.push({ field: f, value: v });
  }
  return { patch, diff };
}

// '그 줄 채우기'를 누르고 고치기 화면으로 넘어갈 때 방금 적은 값을 건네준다(주소에 싣지 않고 메모리로만)
let handoff = null;
export function setFill(id, form, absorb = null) {
  handoff = { id, form, absorb, at: Date.now() };
}
export function peekFill(id) {
  return handoff && handoff.id === id && Date.now() - handoff.at < 5000 ? handoff : null;
}
export function clearFill() {
  handoff = null;
}
