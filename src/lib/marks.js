// 두 사람이 한 번씩 보는 표시(2026-12-31 사용자 요청 "산지 사람도 확인을 하고 나도 확인을 하니까 더블 체크").
// - ETA를 누르면 "바이어 컨펌"(바이어에게 컨펌받은 날짜), 상차일을 누르면 "확인"(산지 담당이 ETA를 보고 상차일을 확인).
// - 표시는 그때의 날짜를 함께 적어 두고 지금 날짜와 같을 때만 살아 있다. 앱·시트·예약 작업 누가 날짜를 바꿔도 저절로 풀린다.
// - 확인필요: 출고리스트에서 자동으로 들어온 줄의 산지 끝에 붙은 글자('산지A농협 확인필요'). 사람이 저장하거나 날짜를 누르면 창구가 뗀다.
// - 물량 확보: 바이어 미정(@미정) 줄 가운데 산지 담당이 물량을 잡아 둔 줄(상태 칸). 바이어를 정하면 창구가 비운다.
// JPG에는 하나도 쓰지 않는다.
import { fmtKoShort, isIso } from './dates.js';
import { isTbdBuyer } from './undecided.js';

export const UNVERIFIED = '확인필요';
export const HELD = '물량 확보';

/** 상차일 확인 칸에 적는 글자 '상차일/ETA'. 상차일이 없으면 '' */
export function loadKey(r) {
  return r && r.loadDate ? `${r.loadDate}/${r.eta || ''}` : '';
}

export function etaConfirmed(r) {
  return !!(r && r.eta && r.etaConfirm === r.eta && !isTbdBuyer(r.buyer));
}

export function loadChecked(r) {
  return !!(r && r.loadDate && r.loadCheck === loadKey(r));
}

export function allChecked(r) {
  return etaConfirmed(r) && loadChecked(r);
}

/** 눌러서 표시할 수 있는 날짜인지. 지난 날짜, 저장 중인 줄은 못 누르고 바이어 미정 줄의 ETA는 컨펌할 바이어가 없다 */
export function canConfirmEta(r, today) {
  return !!(r && r.eta && r.eta >= today && !r.pending && !isTbdBuyer(r.buyer));
}
export function canCheckLoad(r, today) {
  return !!(r && r.loadDate && r.loadDate >= today && !r.pending);
}

/**
 * 아직 확인이 안 된 날짜(2026-12-31 사용자 요청 "체크가 확인이 안 돼 있으면", "ETA 확인 필요 이렇게만").
 * 상차가 끝나지 않은 선적만. 날짜가 비었으면 확인할 것이 없고, 바이어 미정 줄은 ETA를 컨펌할 바이어가 없다.
 * 확인한 뒤 날짜가 바뀌어 표시가 풀리면 다시 나온다.
 * 문구(2026-12-31 사용자 요청): ETA는 바이어 담당, 상차일은 산지 담당(포도는 HoHo님, 그 밖의 과일은 Mr.Pear님)을 부른다. 과일이 비면 부르는 이름 없이.
 */
export const NEED_ETA = 'John님 바이어 ETA 컨펌해주세요';
export function needLoadText(r) {
  const fruit = String((r && r.fruit) || '').trim();
  const who = !fruit ? '' : /포도|머스캣/.test(fruit) ? 'HoHo님 ' : 'Mr.Pear님 ';
  return `${who}상차일 컨펌해주세요`;
}
// 안내는 다음 차수부터(2026-12-31 사용자 요청). 그때 이미 있던 미확인 선적의 id라 안내하지 않는다(누르면 표시는 된다)
const NO_NOTICE = new Set(['eb07dfab7ecc', 'b0c2f3f491fb', '86dc7278abc7', 'f16139441879', '118d4407feb3', '236d8104fcb5', '44d672e80020', 'bfa4f7c24a2b', 'd38863fa0f7c']);
const waiting = (r, today) => !!(r && today && !NO_NOTICE.has(r.id) && !(r.loadDate && r.loadDate < today));
// 딸기는 상차일 컨펌이 없어도 된다(2026-12-31 사용자 요청). ETA 안내는 그대로 나오고, 상차일을 눌러 표시하는 것도 된다
export function needsLoad(r, today) {
  return waiting(r, today) && !!r.loadDate && !/딸기/.test(String(r.fruit || '')) && !loadChecked(r);
}
export function needsEta(r, today) {
  return waiting(r, today) && !!r.eta && r.eta >= today && !isTbdBuyer(r.buyer) && !etaConfirmed(r);
}

/** 기록 '직원A 2026-12-31 00:05' → '12월 31일 00:05'. 이름은 화면에 보이지 않는다(2026-12-31 사용자 요청) */
export function markBy(text) {
  const m = /(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?$/.exec(String(text || '').trim());
  if (!m || !isIso(m[1])) return '';
  return [fmtKoShort(m[1]), m[2]].filter(Boolean).join(' ');
}

/** 산지가 '확인필요'로 끝나는 줄(출고리스트에서 자동으로 들어온 줄) */
export function isUnverified(origin) {
  return String(origin || '').replace(/\s+/g, '').endsWith(UNVERIFIED);
}

/** 확인필요를 뗀 산지 이름 */
export function originName(origin) {
  return String(origin || '').trim().replace(/\s*확인필요$/, '');
}

export function isHeld(r) {
  return !!r && isTbdBuyer(r.buyer) && r.status === HELD;
}
