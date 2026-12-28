/**
 * 날짜가 바뀐 것(2026-12-26 사용자 요청: 출고리스트 때문에 ETA가 바뀌면 산지 사람들도 볼 수 있게 표시).
 *
 * 출고리스트를 스케줄에 맞추는 작업이 '날짜 변경 기록' 탭에 한 줄씩 남긴다. 여기서는 읽기만 하고,
 * 스케줄 값을 실제로 바꾼 것(결과 '바꿈')만 줄(id)과 칸마다 마지막 하나를 앱에 보낸다. 언제까지 보일지는 앱이 정한다(src/lib/dateMoves.js).
 * 탭이 없거나 모양이 달라져도 스케줄 목록은 그대로 나가야 하므로, 읽지 못하면 표시만 안 나온다.
 */

var MOVES_TAB = '날짜 변경 기록';
var MOVES_FIELDS = { 'ETA': 'eta', '상차일': 'loadDate' };

/** { 스케줄 id: { eta: { from, to, seq }, loadDate: {…} } }. seq는 기록 순서(클수록 최근) */
function readMoves_() {
  var out = {};
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(MOVES_TAB);
    if (!sh) return out;
    var data = sh.getDataRange().getValues();
    var at = {};
    ['칸', '전', '후', '결과', '스케줄 id'].forEach(function (h) {
      at[h] = data[0].map(function (v) { return str_(v); }).indexOf(h);
      if (at[h] < 0) throw new Error(h);
    });
    for (var i = 1; i < data.length; i++) {
      var id = str_(data[i][at['스케줄 id']]);
      var field = MOVES_FIELDS[str_(data[i][at['칸']])];
      if (!id || !field || str_(data[i][at['결과']]) !== '바꿈') continue;
      if (!out[id]) out[id] = {};
      out[id][field] = { from: movedDate_(data[i][at['전']]), to: movedDate_(data[i][at['후']]), seq: i };
    }
    return out;
  } catch (e) {
    return {};
  }
}

/** 기록에 적힌 날짜('2027년 1월 8일' 또는 날짜 값) → 'yyyy-MM-dd'. '빈칸'이나 못 읽는 글자는 '' */
function movedDate_(v) {
  var m = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/.exec(str_(v));
  if (!m) return toIsoDate_(v);
  return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}
