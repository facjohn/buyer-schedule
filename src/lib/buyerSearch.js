// 바이어 찾기: 이름, 영어 이름, 나라(한국어·영어)에 친 글자가 모두 들어 있는 바이어. 이름이 그 글자로 시작하면 앞에.
import { isTbdBuyer } from './undecided.js';

const flat = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

export function findBuyers(buyers, query) {
  const words = String(query || '').split(/\s+/).map(flat).filter(Boolean);
  const list = (buyers || []).filter((b) => !b.archived && !isTbdBuyer(b.name));
  if (!words.length) return list;
  const hit = list.filter((b) => {
    const text = [b.name, b.nameEn, b.country, b.countryEn].map(flat).join('|');
    return words.every((w) => text.includes(w));
  });
  const starts = (b) => (flat(b.name).startsWith(words[0]) || flat(b.nameEn).startsWith(words[0]) ? 0 : 1);
  return hit.map((b, i) => ({ b, i })).sort((x, y) => starts(x.b) - starts(y.b) || x.i - y.i).map((x) => x.b);
}
