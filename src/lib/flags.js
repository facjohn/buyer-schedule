// 바이어 탭의 '나라'(한국어)로 국기를 붙인다(2026-12-30 사용자 요청: 국기, 바이어 이름, (나라) 순서).
// 모르는 나라는 국기 없이 이름과 나라만 보인다. 새 나라는 아래 표에 한 줄 더하면 된다.
const CODES = {
  대만: 'TW', 태국: 'TH', 베트남: 'VN', 인도네시아: 'ID', 말레이시아: 'MY', 싱가포르: 'SG', 브루나이: 'BN', 필리핀: 'PH',
  캄보디아: 'KH', 라오스: 'LA', 미얀마: 'MM', 홍콩: 'HK', 마카오: 'MO', 중국: 'CN', 일본: 'JP', 몽골: 'MN', 인도: 'IN',
  방글라데시: 'BD', 네팔: 'NP', 스리랑카: 'LK', 몰디브: 'MV', 카자흐스탄: 'KZ', 우즈베키스탄: 'UZ', 러시아: 'RU',
  미국: 'US', 캐나다: 'CA', 멕시코: 'MX', 브라질: 'BR', 칠레: 'CL', 과테말라: 'GT', 괌: 'GU', 사이판: 'MP',
  호주: 'AU', 뉴질랜드: 'NZ', 피지: 'FJ',
  아랍에미리트: 'AE', 두바이: 'AE', UAE: 'AE', 사우디아라비아: 'SA', 사우디: 'SA', 카타르: 'QA', 쿠웨이트: 'KW', 바레인: 'BH',
  오만: 'OM', 이스라엘: 'IL', 튀르키예: 'TR', 터키: 'TR', 이집트: 'EG', 남아프리카공화국: 'ZA', 남아공: 'ZA',
  영국: 'GB', 독일: 'DE', 프랑스: 'FR', 네덜란드: 'NL', 스페인: 'ES', 이탈리아: 'IT', 폴란드: 'PL', 벨기에: 'BE', 스위스: 'CH',
  오스트리아: 'AT', 덴마크: 'DK', 스웨덴: 'SE', 노르웨이: 'NO', 핀란드: 'FI', 체코: 'CZ', 헝가리: 'HU', 유럽: 'EU',
  아일랜드: 'IE', 포르투갈: 'PT', 그리스: 'GR', 루마니아: 'RO', 불가리아: 'BG', 우크라이나: 'UA',
  파키스탄: 'PK', 부탄: 'BT', 동티모르: 'TL', 파푸아뉴기니: 'PG', 요르단: 'JO', 레바논: 'LB', 키르기스스탄: 'KG',
  모로코: 'MA', 케냐: 'KE', 나이지리아: 'NG', 가나: 'GH', 아르헨티나: 'AR', 페루: 'PE', 콜롬비아: 'CO', 파나마: 'PA'
};

const codeOf = (country) => CODES[String(country ?? '').replace(/\s+/g, '')] || '';

/** '태국' → 🇹🇭, 모르면 '' */
export function flagOf(country) {
  const code = codeOf(country);
  return code ? String.fromCodePoint(...[...code].map((c) => 0x1F1E6 + c.charCodeAt(0) - 65)) : '';
}

/**
 * 바이어 추가·고치기의 나라 목록(2026-12-31 사용자 요청). used: 지금 바이어들의 나라(많은 순), rest: 표의 나머지(가나다순).
 * 같은 나라의 다른 이름(두바이·UAE, 사우디, 터키)은 하나만 보인다. 저장은 국기 없이 이름만.
 */
export function countryChoices(buyers) {
  const n = {};
  for (const b of buyers || []) {
    const c = String(b.country || '').trim();
    if (c) n[c] = (n[c] || 0) + 1;
  }
  const used = Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b, 'ko'));
  const seen = new Set(used.map(codeOf));
  const rest = [];
  for (const [name, code] of Object.entries(CODES)) {
    if (seen.has(code)) continue;
    seen.add(code);
    rest.push(name);
  }
  return { used, rest: rest.sort((a, b) => a.localeCompare(b, 'ko')) };
}
