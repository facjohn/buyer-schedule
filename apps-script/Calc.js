/**
 * 본전 가격 안내에 쓰는 자료(운임·규격별 비용·환율)를 모아 앱에 보낸다. 계산은 앱이 한다(src/lib/breakeven.js).
 *
 * - '본전 자료' 탭: 줄마다 [종류, 이름, 세부, 값1, 값2, …]. 이 탭이 없으면 앱에 안내가 안 보인다(끄는 스위치).
 * - '본전 스펙표'·'본전 운임' 탭: 원본 시트를 비추는 탭. 있으면 규격별 비용과 운임을 이 값으로 바꾼다.
 *   머리글 이름으로 칸을 찾으므로 줄·칸이 옮겨져도 된다. 알아볼 수 없으면 '본전 자료'의 값을 그대로 쓴다.
 * 여기서 무엇이 잘못돼도 스케줄 목록은 그대로 나가야 하므로 실패하면 null이다.
 */

var CALC_CACHE_KEY = 'calc:lines';
var CALC_CACHE_SECONDS = 300; // 앱이 30초마다 읽으므로 비추는 표는 5분에 한 번만 다시 읽는다

function readCalc_() {
  try {
    var base = calcSheet_(CALC_TAB);
    if (!base) return null;
    var spec = calcSheet_(CALC_SPEC_TAB);
    var freight = calcSheet_(CALC_FREIGHT_TAB);
    if (!spec && !freight) return baseLines_(base);

    var cache = CacheService.getScriptCache();
    var kept = cache.get(CALC_CACHE_KEY);
    if (kept) return JSON.parse(kept);
    var lines = baseLines_(base);
    if (lines && freight) lines = withFreight_(lines, freight.getDataRange().getValues());
    if (lines && spec) lines = withSpecs_(lines, spec.getDataRange().getValues());
    if (lines) {
      try { cache.put(CALC_CACHE_KEY, JSON.stringify(lines), CALC_CACHE_SECONDS); } catch (e) { /* 너무 크면 매번 읽는다 */ }
    }
    return lines;
  } catch (e) {
    return null;
  }
}

function calcSheet_(name) {
  return SpreadsheetApp.getActive().getSheetByName(name);
}

function baseLines_(sh) {
  var out = [];
  sh.getDataRange().getValues().forEach(function (line, i) {
    if (i === 0 || str_(line[0]) === '') return;
    out.push(trimLine_(line.map(function (v) { return isDate_(v) ? toIsoDate_(v) : typeof v === 'number' ? v : str_(v); })));
  });
  return out.length ? out : null;
}

function trimLine_(row) {
  row = row.slice();
  while (row.length > 3 && row[row.length - 1] === '') row.pop();
  return row;
}

/** 머리글 비교용: 줄바꿈·빈칸을 없앤다 */
function bare_(v) {
  return str_(v).replace(/\s+/g, '');
}

/** 범위 안의 양수만. 벗어나면 null(엉뚱한 칸을 읽은 것으로 본다) */
function within_(v, lo, hi) {
  var n = isDate_(v) ? null : toNum_(v);
  return n !== null && n >= lo && n <= hi ? n : null;
}

// ── 운임 ──────────────────────────────────────────

function withFreight_(lines, data) {
  var sea40 = routes_(data, /^40FT$/i, '운임');
  var sea20 = routes_(data, /^20FT$/i, '운임');
  var air = routes_(data, /^일반/, '운임계');
  var berry = routes_(data, /^딸기$/, '운임계');
  var inland = inlandTable_(data);
  var dates = {
    '해상 운임 날짜': titleDate_(data, /해상운임/),
    '항공 운임 날짜': titleDate_(data, /항공운임/),
    '딸기 항공 운임 날짜': titleDate_(data, /^\*?딸기운임/)
  };
  var ok = { '해상': sea40 && sea20, '항공': air, '딸기 항공': berry };

  var seen = {};
  var out = lines.map(function (line) {
    var kind = line[0];
    var row = line.slice();
    while (row.length < 13) row.push('');
    if (kind === '설정' && (row[1] === '해상 운임 날짜' && ok['해상'] || row[1] === '항공 운임 날짜' && air || row[1] === '딸기 항공 운임 날짜' && berry)) {
      row[3] = dates[row[1]]; // 날짜를 못 읽으면 빈칸(앱이 '운임 날짜 모름'이라고 적는다)
    } else if (ok[kind]) {
      var key = row[1] + '|' + (row[2] || row[1]);
      seen[kind + '|' + key] = true;
      if (kind === '해상') {
        putSea_(row, 3, sea40[key]);
        putSea_(row, 6, sea20[key]);
      } else {
        var r = (kind === '항공' ? air : berry)[key];
        var won = r ? within_(r.main, 300, 60000) : null;
        // 딸기는 이 표에 없는 나라(캐나다·두바이)를 '본전 자료'에만 적어 두므로 비었으면 그대로 둔다
        if (won !== null) row[3] = won;
        else if (kind === '항공') row[3] = '';
      }
    } else if (kind === '내륙' && inland && inland[bare_(row[1])]) {
      var i = inland[bare_(row[1])];
      row[3] = i[0] === null ? row[3] : i[0];
      row[4] = i[1] === null ? row[4] : i[1];
    }
    return row;
  });

  // 표에 새로 생긴 길
  if (ok['해상']) {
    Object.keys(sea40).concat(Object.keys(sea20)).forEach(function (key) {
      if (seen['해상|' + key]) return;
      seen['해상|' + key] = true;
      var row = ['해상', key.split('|')[0], key.split('|')[1], '', '', '', '', '', ''];
      putSea_(row, 3, sea40[key]);
      putSea_(row, 6, sea20[key]);
      out.push(row);
    });
  }
  [['항공', air], ['딸기 항공', berry]].forEach(function (x) {
    if (!x[1]) return;
    Object.keys(x[1]).forEach(function (key) {
      var won = within_(x[1][key].main, 300, 60000);
      if (!seen[x[0] + '|' + key] && won !== null) out.push([x[0], key.split('|')[0], key.split('|')[1], won]);
    });
  });
  return out.map(trimLine_);
}

function putSea_(row, at, r) {
  var usd = r ? within_(r.main, 100, 50000) : null;
  row[at] = usd === null ? '' : usd;
  row[at + 1] = usd === null ? '' : toNum_(r.lss) || 0;
  row[at + 2] = usd === null ? '' : numOrBlank_(within_(r.etc, 1, 20000000));
}

function numOrBlank_(n) {
  return n === null ? '' : n;
}

/** '40FT | 도착항 | 계 | 운임 | …' 모양의 표 → { '나라|도착지': { main, lss, etc } }. 못 찾으면 null */
function routes_(data, head, mainName) {
  for (var r = 0; r < data.length; r++) {
    for (var c = 0; c + 1 < data[r].length; c++) {
      if (!head.test(bare_(data[r][c])) || !/^도착/.test(bare_(data[r][c + 1]))) continue;
      var col = {};
      for (var k = c + 2; k < data[r].length && k < c + 6; k++) col[bare_(data[r][k])] = k;
      if (col[mainName] === undefined) return null;
      var out = {};
      var country = '';
      var n = 0;
      for (var i = r + 1; i < data.length; i++) {
        var a = str_(data[i][c]);
        var b = str_(data[i][c + 1]);
        if ((!a && !b) || /^\*/.test(a) || /^도착/.test(b)) break;
        if (a) country = a;
        var port = b.split(/[ (]/)[0] || country;
        out[country + '|' + port] = { main: data[i][col[mainName]], lss: data[i][col.LSS], etc: data[i][col['해상기타']] };
        n++;
      }
      return n >= 3 ? out : null;
    }
  }
  return null;
}

/** '산지 | 40FT | 20FT' 표(첫 짝 = 부산) → { 산지: [40ft, 20ft] } */
function inlandTable_(data) {
  for (var r = 0; r < data.length; r++) {
    for (var c = 0; c + 2 < data[r].length; c++) {
      if (bare_(data[r][c]) !== '산지' || !/^40FT$/i.test(bare_(data[r][c + 1])) || !/^20FT$/i.test(bare_(data[r][c + 2]))) continue;
      var out = {};
      for (var i = r + 1; i < data.length && str_(data[i][c]); i++) {
        out[bare_(data[i][c])] = [within_(data[i][c + 1], 100000, 10000000), within_(data[i][c + 2], 100000, 10000000)];
      }
      return out;
    }
  }
  return null;
}

/** 제목 칸(또는 그 오른쪽)의 '26.12.18' → '2026-12-18'. 못 읽으면 '' */
function titleDate_(data, title) {
  for (var r = 0; r < data.length; r++) {
    for (var c = 0; c < data[r].length; c++) {
      if (!title.test(bare_(data[r][c]))) continue;
      for (var k = c; k < data[r].length && k < c + 5; k++) {
        if (isDate_(data[r][k])) return toIsoDate_(data[r][k]);
        var m = /(\d{2})\.(\d{1,2})\.(\d{1,2})/.exec(str_(data[r][k]));
        if (m) return '20' + m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
      }
    }
  }
  return '';
}

// ── 규격 ──────────────────────────────────────────

var SPEC_HEADS = {
  fruit: '품목', product: 'PRODUCT', kg: 'SPEC', detail: 'DETAIL', c40: 'CTNS/P40ft', p40: 'TP40ft', c20: 'CTNS/P20ft',
  nw: 'NW', gw: 'GW', sub: '부자재', box: '박스', key: '연동키', now: '옛이름'
};
var MIN_SPECS = 30; // 이보다 적게 읽히면 표가 깨진 것으로 보고 쓰지 않는다

/** 스펙표의 줄로 '규격' 줄을 바꾼다. 스펙표에 없는 작업비와 '기본' 표시는 '본전 자료'의 같은 스펙에서 가져온다 */
function withSpecs_(lines, data) {
  var at = null;
  var top = -1;
  for (var r = 0; r < data.length && r < 20 && !at; r++) {
    var heads = data[r].map(bare_);
    var found = {};
    Object.keys(SPEC_HEADS).forEach(function (k) {
      for (var c = 0; c < heads.length; c++) if (heads[c].indexOf(SPEC_HEADS[k]) === 0) { found[k] = c; break; }
    });
    if (['fruit', 'kg', 'detail', 'c40', 'c20', 'nw', 'gw', 'sub', 'box', 'key'].every(function (k) { return found[k] !== undefined; })) {
      at = found;
      top = r;
    }
  }
  if (!at) return lines;

  var known = {}; // 스펙 → '본전 자료'의 규격 줄
  lines.forEach(function (l) { if (l[0] === '규격') known[specKey_(l[1], l[2], l[3])] = l; });

  var rows = [];
  var works = {}; // 연동키 → 작업비(옛 이름 줄에만 적힌 작업비도 지금 스펙이 쓴다)
  for (var i = top + 1; i < data.length; i++) {
    var d = data[i];
    var fruit = calcFruit_(d[at.fruit]);
    var kg = str_(d[at.kg]);
    var detail = str_(d[at.detail]);
    if (!fruit || !kg) continue;
    var now = at.now === undefined ? '' : str_(d[at.now]);
    if (now && calcFruit_(now.split('|')[0]) !== fruit) continue; // 품목이 잘못 적힌 옛 줄
    var kind = str_(at.product === undefined ? '' : d[at.product]).toUpperCase();
    if (/GIFT/.test(kind) && !/GIFT/i.test(kg + detail)) kg += ' GIFT';
    var color = /^(GOLD|RED|GREEN)\b/.exec(kind);
    if (color) kg = color[1] + ' ' + kg; // 골드키위가 그냥 키위로 맞춰지지 않게
    var mine = known[specKey_(fruit, kg, detail)] || [];
    var work = toNum_(mine[4]);
    var key = now || str_(d[at.key]);
    if (work !== null && key && works[key] === undefined) works[key] = work;
    var pallets = at.p40 === undefined ? null : toNum_(d[at.p40]);
    rows.push({ key: key, line: ['규격', fruit, kg, detail, numOrBlank_(work), cost_(d[at.sub]), cost_(d[at.box]), cost_(d[at.nw]), cost_(d[at.gw]),
      cost_(d[at.c40]), cost_(d[at.c20]), pallets && pallets !== 20 ? pallets : '', now ? '옛 이름' : str_(mine[12]) === '기본' ? '기본' : ''] });
  }
  if (rows.length < MIN_SPECS) return lines;
  rows.forEach(function (x) { if (x.line[4] === '' && works[x.key] !== undefined) x.line[4] = works[x.key]; });
  return lines.filter(function (l) { return l[0] !== '규격'; }).concat(rows.map(function (x) { return trimLine_(x.line); }));
}

function cost_(v) {
  return numOrBlank_(isDate_(v) ? null : toNum_(v));
}

function calcFruit_(v) {
  var s = str_(v);
  return s === '포도' ? '샤인머스캣' : s;
}

function specKey_(fruit, kg, detail) {
  return [fruit, kg, detail].map(function (x) { return bare_(x).toLowerCase().replace(/~/g, '-').replace(/×/g, 'x'); }).join('|');
}
