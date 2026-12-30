// 바둑판 칸의 바이어 이름 크기(2026-12-30). 한글은 1, 영문·숫자는 0.55로 세어 길면 글자를 줄이고 세 줄까지 쓴다(국기, 나라까지 보이게. '사우디아라비아'처럼 긴 나라도).
export function nameSize(name, country = '') {
  const w = [...String(name ?? '')].reduce((n, ch) => n + (/[\u3131-\u318E\uAC00-\uD7A3]/.test(ch) ? 1 : 0.55), 0);
  return w > 9 ? 'xlong' : w > 6 || String(country ?? '').length > 5 ? 'long' : '';
}
