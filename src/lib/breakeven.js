// 본전 가격 안내(2026-12-26 사용자 요청). 화면에만 보이고 시트에는 쓰지 않는다. JPG에도 나가지 않는다.
// - 산지가만 있는 줄: 마진 0%일 때의 최소 바이어가
// - 바이어가만 있는 줄: 선적 한 대에 정한 돈(기본 10만원)이 남는 산지가 한도(최대)
// 계산식은 오퍼 단가 계산기와 같다. 운임·규격별 비용·환율은 시트 '본전 자료' 탭에서 창구가 보내 준 것만 쓴다(이 파일에 값을 적지 않는다).
// 맞는 규격이나 운임을 하나로 정할 수 없으면 숫자를 내지 않고 까닭(reason)만 돌려준다.
import { fmtPrice, fmtWon } from './money.js';
import { isTbdBuyer } from './undecided.js';

const PALLETS = { '40ft': 20, '20ft': 9 };
// 규격 후보가 둘 이상일 때 이만큼(비율) 안에서만 차이가 나면 같은 값으로 본다
const SAME_ENOUGH = 0.015;
const STALE_DAYS = 14;

const num = (v) => {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v ?? '').replace(/[₩$,\s]/g, '');
  return s !== '' && isFinite(Number(s)) ? Number(s) : null;
};
const str = (v) => String(v ?? '').trim();
const names = (v) => str(v).split(',').map((s) => s.trim()).filter(Boolean);

/** 과일 이름을 '본전 자료'의 과일로: 신고배·신화배 → 배, 설향 딸기 → 딸기 */
export function baseFruit(fruit) {
  const s = str(fruit);
  if (/배$/.test(s)) return '배';
  if (/딸기/.test(s)) return '딸기';
  return s;
}

// ── 본전 자료 읽기 ────────────────────────────────

/** 창구가 보낸 줄들([종류, 이름, 세부, 값1, 값2, …]) → 계산에 쓰는 모양. 쓸 수 없으면 null */
export function parseCalc(lines) {
  if (!Array.isArray(lines)) return null;
  const c = { set: {}, sea: [], air: [], berry: [], inland: [], specs: [], buyers: {}, tbd: [], farm: {}, buttons: {} };
  for (const l of lines) {
    const [kind, name, sub, ...v] = l;
    const n = str(name);
    if (kind === '설정') c.set[n] = v[0];
    else if (kind === '해상') {
      c.sea.push({ country: n, port: str(sub),
        '40ft': { usd: num(v[0]), lss: num(v[1]) || 0, etc: num(v[2]) },
        '20ft': { usd: num(v[3]), lss: num(v[4]) || 0, etc: num(v[5]) } });
    } else if (kind === '항공' || kind === '딸기 항공') {
      (kind === '항공' ? c.air : c.berry).push({ country: n, port: str(sub), perKg: num(v[0]) });
    } else if (kind === '내륙') {
      c.inland.push({ name: n, alias: names(sub), '40ft': num(v[0]), '20ft': num(v[1]) });
    } else if (kind === '규격') {
      c.specs.push({ fruit: n, kg: str(sub), detail: str(v[0]), work: num(v[1]), sub: num(v[2]), box: num(v[3]), nw: num(v[4]), gw: num(v[5]),
        '40ft': num(v[6]), '20ft': num(v[7]), pal40: num(v[8]), first: str(v[9]) === '기본', old: str(v[9]) === '옛 이름' });
    } else if (kind === '바이어') c.buyers[n] = { sea: str(v[0]), air: str(v[1]) };
    else if (kind === '미정 나라') c.tbd.push({ label: n, fruits: names(sub), ship: str(v[0]), port: str(v[1]) });
    else if (kind === '기본 산지') c.farm[n] = str(v[0]);
    else if (kind === '스펙 버튼') (c.buttons[n] = c.buttons[n] || []).push({ text: str(sub), ship: str(v[0]) });
  }
  const real = num(c.set['달러 환율']);
  // 환율을 못 읽었거나(#N/A) 이상한 값이면 계산하지 않는다
  if (!(real > 1000 && real < 2000)) return null;
  const cut = num(c.set['바이어가 환율 낮추는 폭']) || 0;
  c.fx = Math.round(real - cut);
  c.priceFx = Math.round(real - (num(c.set['최소 바이어가 환율 낮추는 폭']) ?? cut));
  c.freightFx = Math.round(real + (num(c.set['운임 환율 높이는 폭']) || 0));
  c.keep = num(c.set['한도에 남길 돈']);
  c.sgd = num(c.set['싱가포르 달러 환율']);
  return c;
}

// ── 스펙 글자 읽기 ────────────────────────────────

/** '4kg-10P/450g-10P', '15kg, 10kg(2pcs)' → 조각들 */
export function splitSpec(text) {
  return str(text).split(/[/,]/).map((s) => s.trim()).filter(Boolean);
}

/**
 * 조각 하나 → { kg, g, packs, pcs, bunch, size, flags, ctns }. 모르는 글자가 남으면 null(잘못 맞추느니 안 맞춘다)
 */
export function parsePiece(text) {
  let s = ' ' + str(text).toLowerCase().replace(/[×✕]/g, '*').replace(/[~–]/g, '-').replace(/x(?=\s*\d)/g, '*') + ' ';
  const out = { flags: [] };
  const take = (re, fn) => {
    const m = re.exec(s);
    if (!m) return;
    fn(m);
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
  };
  take(/\(?\s*(\d[\d]*)\s*ctns?\s*\)?/, (m) => { out.ctns = Number(m[1]); });
  // 등급·종류 표시
  take(/(\d)\s*(등급|grade)/, (m) => { out.flags.push(m[1] + '등급'); });
  take(/\(\s*b\s*\)|b\s*등급|b급/, () => out.flags.push('B'));
  take(/선물|gift|케익|\d*\s*case/, () => out.flags.push('선물'));
  take(/레드|\bred\b/, () => out.flags.push('레드'));
  take(/김천/, () => out.flags.push('김천'));
  take(/천안/, () => out.flags.push('천안'));
  take(/sleeve/, () => out.flags.push('sleeve'));
  take(/(\d+(?:\.\d+)?)\s*kg/, (m) => { out.kg = Number(m[1]); });
  take(/(\d{3,4})\s*g(?![a-z])/, (m) => { out.g = Number(m[1]); });
  take(/(\d)\s*(?:pcs?|구|입)(?![a-z])/, (m) => { out.pcs = Number(m[1]); });
  // 곱하기 뒤 숫자는 팩 수(450g*9, 250gX8pack, 2pcsX12pack)
  take(/\*\s*(\d{1,2})(?!\d)\s*(?:packs?|p(?![a-z])|팩|tray|트레이)?/, (m) => { out.packs = Number(m[1]); });
  take(/(?:^|\s)(\d{1,2})\s*(?:packs?|팩)/, (m) => { out.packs = Number(m[1]); });
  // 팔레트 수(10P:, :15P, -10p, (7P), 끝의 -15)는 박스값과 상관없다
  take(/[-:(]?\s*\b\d{1,2}\s*p(?![a-z])\s*[:)]?/, () => {});
  take(/(\d)\s*(?:-\s*(\d))?\s*(?:b|bunch|수|송이)(?![a-z])/, (m) => { out.bunch = [Number(m[1]), Number(m[2] || m[1])]; });
  take(/(?:size\s*:?\s*)?(\d{1,2})\s*s?\s*-\s*(\d{1,2})\s*(?:s|과)?(?!\d)/, (m) => { out.size = [Number(m[1]), Number(m[2])]; });
  take(/(\d{1,2})\s*(?:s|과)(?![a-z])/, (m) => { out.size = [Number(m[1]), Number(m[1])]; });
  if (out.kg !== undefined || out.g !== undefined) take(/[-:]\s*\d{1,2}(?=\s|\()/, () => {});
  s = s.replace(/도시락|팩|트레이|tray|square|packs?|[\s*x\-:().+]/g, '');
  if (s !== '') return null;
  return out;
}

const isBunch = (d) => /bunch/i.test(d) && !/bulk/i.test(d);
const plainKg = (k) => /^\d+(\.\d+)?kg$/.test(k);
const has = (spec, re) => re.test(spec.kg + ' ' + spec.detail);

/** 규격표에서 이 조각에 맞는 줄들. 없으면 [] */
function candidates(calc, fruit, p) {
  const rows = calc.specs.filter((r) => r.fruit === fruit);
  if (!p || p.flags.some((f) => /등급$/.test(f)) || p.flags.includes('sleeve')) return [];
  const flag = (f) => p.flags.includes(f);
  const kgOf = (r) => Number((/^(\d+(?:\.\d+)?)kg/.exec(r.kg) || [])[1]);
  const d = (r) => r.detail.toLowerCase().replace(/×|x/g, '*').replace(/\s+/g, '');
  let list = rows.filter((r) => (p.kg === undefined || kgOf(r) === p.kg));

  if (fruit === '샤인머스캣' || fruit === '딸기') {
    list = list.filter((r) => has(r, /gift/i) === flag('선물') && has(r, /레드|red/i) === flag('레드') &&
      has(r, /김천/) === flag('김천') && has(r, /천안/) === flag('천안') && /\(B\)/.test(r.kg) === flag('B') &&
      !has(r, /등급|종이|paper|2송이|알포도|bulk|plastic/i));
    if (p.g !== undefined) {
      list = list.filter((r) => d(r).startsWith(p.g + 'g'));
      const packs = p.packs || (p.g === 450 ? 9 : p.g === 250 ? 8 : p.g === 330 ? 4 : undefined);
      if (packs === undefined && new Set(list.map((r) => d(r))).size > 1) return [];
      if (packs !== undefined) list = list.filter((r) => new RegExp('\\*' + packs + '(?!\\d)').test(d(r)));
      // 도시락·트레이는 포장 모양만 다르고 같은 규격으로 본다(사용자 결정)
      const plain = list.filter((r) => !has(r, /도시락/));
      if (plain.length) list = plain;
    } else {
      if (p.kg === undefined || p.packs || p.pcs || p.size) return [];
      list = list.filter((r) => isBunch(r.detail));
      const first = list.filter((r) => r.first);
      if (first.length) return first; // 4kg는 송이 수와 상관없이 하나(사용자 결정)
      if (p.bunch) list = list.filter((r) => Number((/^(\d)/.exec(r.detail) || [])[1]) === p.bunch[0] && p.bunch[0] === p.bunch[1]);
    }
  } else if (fruit === '배') {
    if (p.kg === undefined || p.g || p.bunch) return [];
    list = list.filter((r) => (flag('선물') ? /GIFT/i.test(r.kg) : plainKg(r.kg)) && !/sleeve/i.test(r.detail) && !/^\d{4,}\(/.test(r.detail));
    if (p.pcs) list = list.filter((r) => d(r).startsWith(p.pcs + 'pc'));
    if (p.packs) list = list.filter((r) => new RegExp('\\*' + p.packs + '(?!\\d)').test(d(r)));
    if (p.size) {
      list = list.filter((r) => {
        const m = /^(\d+)\s*(?:[-~]\s*(\d+))?\s*s$/.exec(r.detail);
        return m && Number(m[1]) <= p.size[0] && p.size[1] <= Number(m[2] || m[1]);
      });
    }
  } else {
    if (p.kg === undefined || p.g || p.bunch || p.packs || p.pcs || p.size) return [];
    list = list.filter((r) => plainKg(r.kg));
  }
  const first = list.filter((r) => r.first);
  return first.length ? first : list;
}

/** 스펙 글자 → [{ text, piece, rows }] */
export function matchSpec(calc, fruit, text) {
  const f = baseFruit(fruit);
  let prev = null;
  return splitSpec(text).map((t) => {
    let piece = parsePiece(t);
    // '15kg 18-24/26-30'의 뒤 조각은 앞 무게를 이어 쓴다
    if (piece && piece.kg === undefined && piece.g === undefined && piece.size && prev && prev.size) piece = { ...prev, ...piece };
    prev = piece;
    return { text: t, piece, rows: candidates(calc, f, piece) };
  });
}

// ── 금액 글자 읽기 ────────────────────────────────

/** 금액 칸 → 숫자들. '17.3/17.8', 'M27.6/S22.2', '20,000/22,000'. 못 읽는 글자가 있으면 null, 비었으면 [] */
export function values(v) {
  if (v === null || v === undefined || str(v) === '') return [];
  if (typeof v === 'number') return v > 0 ? [v] : null;
  const out = str(v).replace(/[\s/]+$/, '').split('/').map((x) => {
    const m = /^(?:\d?[lms]\s*)?[₩$]?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d*)?|\.\d+)\s*원?$/i.exec(x.trim());
    return m ? Number(m[1].replace(/,/g, '')) : null;
  });
  return out.every((x) => x > 0) ? out : null;
}

/** 작업비 칸: 비었으면 null, '포함'이 적혔으면 'in', 아니면 숫자들(못 읽으면 undefined) */
export function workValues(v) {
  if (v === 0) return [0];
  if (/포함/.test(str(v))) return 'in';
  const list = values(v);
  if (list === null) return undefined;
  return list.length ? list : null;
}

// ── 운임 ──────────────────────────────────────────

function findPort(list, port, country) {
  const byPort = port && list.find((r) => (r.port || r.country) === port && (!country || r.country === country));
  if (byPort) return byPort;
  // 바이어 도착지가 안 적혀 있으면 그 나라에 길이 하나일 때만
  const same = country ? list.filter((r) => r.country === country) : [];
  return !port && same.length === 1 ? same[0] : null;
}

/** 산지 글자 → 내륙 운임. guess: 산지를 못 찾아 기본 산지로 어림함 */
export function inlandOf(calc, fruit, origin, ship) {
  const text = str(origin).replace(/\s+/g, '');
  const f = baseFruit(fruit);
  let hit = null;
  for (const r of calc.inland) {
    for (const raw of [r.name, ...r.alias]) {
      const [only, word] = raw.includes(':') ? raw.split(':') : ['', raw]; // '배:상주'는 배일 때만
      if (only && only !== f) continue;
      const at = text.indexOf(word.replace(/\s+/g, ''));
      if (at < 0) continue;
      // 먼저 적힌 산지가 기준, 같은 자리면 긴 이름이 기준
      if (!hit || at < hit.at || (at === hit.at && word.length > hit.len)) hit = { at, len: word.length, r };
    }
  }
  // 아는 산지인데 값이 비었으면(제주처럼) 다른 산지 값으로 대신하지 않는다
  if (hit) return hit.r[ship] !== null ? { won: hit.r[ship], name: hit.r.name, guess: false } : null;
  const d = calc.inland.find((r) => r.name === calc.farm[f]);
  return d && d[ship] !== null ? { won: d[ship], name: d.name, guess: true } : null;
}

/** 항공은 박스 수를 알아야 국내 운임을 나눌 수 있다. 스펙이나 수량 칸의 '152ctns', 모르면 null */
export function ctnsOf(row) {
  const pieces = splitSpec(row.specKo).map(parsePiece);
  const inSpec = pieces.length && pieces.every((p) => p && p.ctns) ? pieces.reduce((a, p) => a + p.ctns, 0) : null;
  if (inSpec) return inSpec;
  const m = /(\d[\d,]*)\s*(?:ctns?|박스)/i.exec(str(row.qty));
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

/** 같은 선적(바이어·번호 해·No.)의 줄들. No.가 없으면 그 줄 하나 */
function shipmentRows(rows, row) {
  if (row.no === null || row.no === undefined || row.no === '') return [row];
  const mates = (rows || []).filter((r) => r.id !== row.id && r.buyer === row.buyer && String(r.no) === String(row.no) &&
    r.noYear === row.noYear && r.ship === row.ship);
  return [row, ...mates];
}

// ── 계산 ──────────────────────────────────────────

const WHY = {
  ship: '운송을 고르면 나와요',
  fruit: '이 과일은 계산표에 없어요',
  spec: '스펙을 고르면 나와요',
  match: (t) => `"${t}" 스펙은 계산표와 맞출 수 없어요`,
  count: '스펙 수와 가격 수가 달라서 맞출 수 없어요',
  money: '가격 글자를 숫자로 읽을 수 없어요',
  work: '작업비 글자를 숫자로 읽을 수 없어요',
  ctns: '박스 수를 쓰면 나와요 (예: 152ctns)',
  buyer: '바이어를 고르면 나와요',
  port: '이 나라 운임이 없어요',
  inland: '이 산지의 내륙비가 없어요',
  currency: '이 통화는 계산할 수 없어요',
  boxes: '이 운송의 팔레트당 박스 수가 없어요'
};

/** 규격 한 줄의 박스당 비용(산지가 빼고)과 남길 돈. 못 구하면 null */
function boxCost(calc, s, ship, lane, inland, totalCtns) {
  let carry, share;
  if (ship === '항공') {
    if (!(s.gw > 0)) return null;
    const dom = num(calc.set[s.fruit === '딸기' ? '항공 국내운임 딸기' : '항공 국내운임']);
    if (dom === null) return null;
    carry = lane.perKg * s.gw + dom / totalCtns;
    share = calc.keep / totalCtns;
  } else {
    const per = s[ship];
    if (!(per > 0)) return null;
    const pallets = ship === '40ft' && s.pal40 ? s.pal40 : PALLETS[ship];
    const total = totalCtns || pallets * per;
    const x = lane[ship];
    carry = ((x.usd + x.lss) * calc.freightFx + x.etc + inland.won) / total;
    share = calc.keep / total;
  }
  return { other: (s.sub || 0) + (s.box || 0) + carry, share };
}

function missing(s) {
  const out = [];
  if (s.sub === null) out.push('부자재');
  if (s.fruit === '배' && s.box === null) out.push('박스');
  return out;
}

/**
 * 한 줄 계산.
 * want: 'price'(산지가 → 최소 바이어가) 또는 'cost'(바이어가 → 산지가 한도)
 * 돌려줌: { places: [{ label, list: [{ name, value }], currency }], want, perKg, notes, small } 또는 { reason }
 */
export function breakeven(calc, data, row, want) {
  const fruit = baseFruit(row.fruit);
  const ship = row.ship;
  const air = ship === '항공';
  const given = values(want === 'price' ? row.cost : row.price);
  if (given === null) return { reason: WHY.money };
  if (!given.length) return { reason: '' };
  if (!row.fruit || !calc.specs.some((s) => s.fruit === fruit)) return { reason: WHY.fruit };
  if (!str(row.specKo)) return { reason: WHY.spec };
  if (!['40ft', '20ft', '항공'].includes(ship)) return { reason: WHY.ship };

  const work = workValues(row.workCost);
  if (work === undefined) return { reason: WHY.work };

  // 스펙과 가격 짝짓기: 스펙 하나에 가격 여럿, 또는 스펙 수 = 가격 수(적힌 순서대로)
  const specs = matchSpec(calc, row.fruit, row.specKo);
  const bad = specs.find((s) => !s.rows.length);
  if (bad) return { reason: WHY.match(bad.text) };
  let lines;
  if (specs.length === given.length) lines = specs.map((s, i) => ({ ...s, v: given[i], i }));
  else if (specs.length === 1) {
    // 배 15kg에 가격 셋: 규격표 순서(18-24, 26-30, 32-36)
    const s = specs[0];
    const bySize = fruit === '배' && !s.piece.size && !s.piece.pcs && s.rows.length >= given.length;
    lines = given.map((v, i) => ({ ...s, rows: bySize ? [s.rows[i]] : s.rows, v, i }));
  } else return { reason: WHY.count };
  if (Array.isArray(work) && work.length > 1 && work.length !== lines.length) return { reason: WHY.work };

  // 도착지
  const lanes = air ? (fruit === '딸기' ? calc.berry : calc.air) : calc.sea;
  const usable = (l) => l && (air ? l.perKg > 0 : l[ship].usd > 0 && l[ship].etc !== null);
  let places;
  const buyer = (data.buyers || []).find((b) => b.name === row.buyer);
  if (isTbdBuyer(row.buyer) || !row.buyer) {
    places = calc.tbd.filter((t) => t.ship === ship && t.fruits.includes(fruit))
      .map((t) => ({ label: t.label, lane: lanes.find((l) => (l.port || l.country) === t.port), currency: 'USD' }));
  } else {
    const to = calc.buyers[row.buyer];
    const country = buyer ? buyer.country : '';
    places = [{ label: '', lane: findPort(lanes, to ? (air ? to.air : to.sea) : '', country), currency: buyer ? buyer.currency || 'USD' : 'USD' }];
  }
  places = places.filter((p) => usable(p.lane));
  if (!places.length) return { reason: WHY.port };
  if (places.some((p) => p.currency !== 'USD' && !(p.currency === 'SGD' && calc.sgd > 0))) return { reason: WHY.currency };

  // 실은 박스 수: 항공은 꼭 알아야 하고, 배는 스펙 하나에 박스 수를 적었을 때만 그 수(아니면 가득 채운 한 대)
  const mates = shipmentRows(data.rows, row);
  let total = null;
  if (air) {
    const counts = mates.map(ctnsOf);
    if (counts.some((n) => !n)) return { reason: WHY.ctns };
    total = counts.reduce((a, n) => a + n, 0);
  } else if (mates.length === 1 && specs.length === 1) total = specs[0].piece.ctns || null;
  const inland = air ? null : inlandOf(calc, row.fruit, row.origin, ship);
  if (!air && !inland) return { reason: WHY.inland };

  const notes = new Set();
  const caution = new Set(); // notes 가운데 화면에 적는 것
  const warn = (t) => { notes.add(t); caution.add(t); };
  if (inland && inland.guess) notes.add('내륙비 어림');
  const out = [];
  for (const p of places) {
    const list = [];
    for (const l of lines) {
      const cur = p.currency === 'SGD' ? calc.sgd : 1;
      const all = l.rows.map((s) => {
        const c = boxCost(calc, s, ship, p.lane, inland, total);
        if (!c) return null;
        const w = work === 'in' ? 0 : work ? work[work.length > 1 ? l.i : 0] : fruit === '배' ? s.work || 0 : 0;
        const kg = fruit === '딸기' ? s.nw : 1; // 딸기 산지가는 kg당
        if (!(kg > 0)) return null;
        const value = want === 'price'
          ? (l.v * kg + w + c.other) / calc.priceFx * cur
          : (l.v / cur * calc.fx - w - c.other - c.share) / kg;
        const lack = missing(s);
        if (fruit === '배' && !work && !s.work) lack.push('작업비');
        return { s, value, lack };
      }).filter(Boolean);
      if (!all.length) return { reason: WHY.boxes };
      // 후보가 여럿이면 비용이 다 적힌 줄만 견준다
      const full = all.filter((f) => !f.lack.length);
      const found = full.length ? full : all;
      const lo = Math.min(...found.map((f) => f.value));
      const hi = Math.max(...found.map((f) => f.value));
      if (hi - lo > Math.abs(hi) * SAME_ENOUGH) return { reason: WHY.match(l.text) };
      // 후보가 여럿이면 손해 보지 않는 쪽(바이어가는 높은 값, 산지가 한도는 낮은 값)
      const pick = found.find((f) => f.value === (want === 'price' ? hi : lo));
      if (pick.value <= 0) return { reason: '이 바이어가로는 산지가가 0원이어도 손해예요' };
      pick.lack.forEach((m) => warn(m + ' 빠짐'));
      if (fruit === '배') {
        if (work === 'in') notes.add('작업비 포함');
        else if (!work && pick.s.work) warn(`작업비 ${pick.s.work.toLocaleString('en-US')}원 기준`);
        else if (work) notes.add(work.length > 1 ? '작업비 더함' : `작업비 ${work[0].toLocaleString('en-US')}원 더함`);
      }
      list.push({ name: l.text, value: want === 'price' ? Math.round(pick.value * 100) / 100 : Math.floor(pick.value + 1e-6) });
    }
    out.push({ label: p.label, list, currency: p.currency });
  }
  return { want, places: out, perKg: fruit === '딸기', notes: [...notes],
    small: smallText(freightDay(calc, data, { air, fruit }), caution) };
}

/** 운임 날짜와 며칠 지났는지 */
function freightDay(calc, data, { air, fruit }) {
  const iso = str(calc.set[air ? (fruit === '딸기' ? '딸기 항공 운임 날짜' : '항공 운임 날짜') : '해상 운임 날짜']).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const old = m && data.today ? Math.round((Date.parse(data.today) - Date.parse(iso)) / 864e5) : 0;
  return { text: m ? `${Number(m[2])}/${Number(m[3])}` : '', old: old > STALE_DAYS ? old : 0 };
}

/**
 * 숫자 밑의 작은 글자. 숫자를 그대로 믿기 어려울 때의 주의만 적는다: 빠진 값, 작업비 기본값, 오래된 운임.
 * 마진·운임 날짜·환율·남길 돈·내륙비 어림은 적지 않는다(2026-12-26 사용자 요청).
 */
function smallText(day, caution) {
  const freight = !day.text ? ['운임 날짜 모름'] : day.old ? [`운임 ${day.old}일 지남`] : [];
  return [...freight, ...caution].join(' · ');
}

/** 화면 글자: { title, lines: [{ label, text }], small } */
export function guideText(res) {
  if (!res || !res.places) return null;
  const one = (x, cur) => (res.want === 'price' ? fmtPrice(x.value, cur) : fmtWon(x.value));
  return {
    title: (res.want === 'price' ? '최소 바이어가' : '산지가 최대') + (res.want === 'cost' && res.perKg ? ' (kg당)' : ''),
    lines: res.places.map((p) => ({ label: p.label, text: p.list.map((x) => one(x, p.currency)).join(' / ') })),
    small: res.small
  };
}

const filled = (v) => v !== null && v !== undefined && str(v) !== '';

/** 산지가와 바이어가 가운데 하나만 있는지. 둘 다 있거나 둘 다 비면 안내하지 않는다(목록·입력 화면 공통) */
export const needsGuide = (row) => filled(row.cost) !== filled(row.price);

/** 목록에서 보일 안내: 산지가·바이어가 가운데 하나만 있는 줄만. 없으면 null */
export function rowGuide(calc, data, row) {
  if (!calc || !needsGuide(row)) return null;
  return guideText(breakeven(calc, data, row, filled(row.cost) ? 'price' : 'cost'));
}

/** 스펙 버튼: 이 과일·운송에서 누를 수 있는 글자들 */
export function specButtons(calc, fruit, ship) {
  if (!calc) return [];
  return (calc.buttons[baseFruit(fruit)] || []).filter((b) => !b.ship || !ship || b.ship.split(',').includes(ship === '항공' ? '항공' : '해상'))
    .map((b) => b.text);
}

/** 버튼의 스펙이 이미 적혀 있는지. 뒤에 박스 수·팔레트 수를 덧붙였어도('250gX8pack 152ctns') 같은 것으로 본다 */
export function hasSpec(text, button) {
  return splitSpec(text).some((x) => isSame(x, button));
}

function isSame(x, button) {
  return x === button || (x.startsWith(button) && /^\s*[-:(]?\s*\d+\s*(ctns?|p)?\s*\)?$/i.test(x.slice(button.length)));
}

/** 버튼을 누르면: 없으면 뒤에 '/'로 더하고, 있으면 뺀다 */
export function toggleSpec(text, button) {
  const list = splitSpec(text);
  return (hasSpec(text, button) ? list.filter((x) => !isSame(x, button)) : [...list, button]).join('/');
}

/** 규격표 한 줄 → 스펙 칸에 넣을 글자. 다시 읽었을 때 그 줄로 돌아오는 것만 버튼으로 쓴다 */
function specText(s) {
  const d = s.detail.replace(/\s*[*×x]\s*/gi, 'X').replace(/\s*-\s*/g, '-').replace(/\s*~\s*/g, '-');
  if (s.fruit === '샤인머스캣' && /^\d+g/.test(d)) return d.replace('X', '*');
  if (s.fruit === '딸기') return d;
  if (/bunch/.test(d)) return `${s.kg} ${d.replace(/\s*bunch/, 'b')}`;
  return s.fruit === '단감' ? s.kg : `${s.kg} ${d}`;
}

/** '스펙 더 보기'에 나올 나머지 스펙. 규격표에 줄이 늘면 저절로 늘어난다 */
export function moreSpecs(calc, fruit, ship) {
  if (!calc) return [];
  const f = baseFruit(fruit);
  const first = specButtons(calc, fruit);
  const out = [];
  for (const s of calc.specs) {
    if (s.fruit !== f || s.first || s.old || (ship && ship !== '항공' && !(s[ship] > 0))) continue;
    const t = specText(s);
    if (first.includes(t) || out.includes(t)) continue;
    const [m] = matchSpec(calc, f, t);
    if (splitSpec(t).length === 1 && m && m.rows.includes(s)) out.push(t);
  }
  return out;
}
