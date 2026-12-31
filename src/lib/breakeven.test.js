import { describe, expect, it } from 'vitest';
import { MOCK_CALC } from '../dev/mockCalc.js';
import { breakeven, guideText, inlandOf, moreSpecs, needsGuide, parseCalc, parsePiece, rowGuide, toggleSpec, values, workValues } from './breakeven.js';

const calc = parseCalc(MOCK_CALC);
const buyers = [
  { name: 'KINGO', country: '대만', currency: 'USD' },
  { name: '바이어 다', country: '베트남', currency: 'USD' }, // 도착지가 둘이라 정할 수 없음
  { name: '방콕바이어', country: '태국', currency: 'USD' }, // 도착지가 하나
  { name: '브루', country: '브루나이', currency: 'SGD' },
  { name: '엔화', country: '대만', currency: 'JPY' }
];
const base = { id: 'a', buyer: 'KINGO', no: 1, noYear: 2025, fruit: '샤인머스캣', ship: '40ft', specKo: '4kg', origin: '상주', price: null, cost: null, workCost: null, qty: '' };
const run = (patch, want, rows = []) => breakeven(calc, { rows, buyers, today: '2026-01-10' }, { ...base, ...patch }, want);
const nums = (r) => (r.places ? r.places.map((p) => p.list.map((x) => x.value)) : r.reason);

// 예시 자료: 바이어가 환율 1,400, 운임 환율 1,500
// 대만 40ft 한 대 = 1000 * 1500 + 500,000 + 내륙 700,000 = 2,700,000원, 4kg 2,500박스 → 1,080원
describe('본전 계산', () => {
  it('산지가만 있으면 마진 0% 최소 바이어가', () => {
    expect(nums(run({ cost: 20000 }, 'price'))).toEqual([[Math.round((20000 + 100 + 1080) / 1400 * 100) / 100]]);
  });
  it('바이어가만 있으면 한 대에 10만원이 남는 산지가 한도(내림)', () => {
    // 10만원 / 2,500박스 = 40원
    expect(nums(run({ price: 20 }, 'cost'))).toEqual([[28000 - 100 - 1080 - 40]]);
  });
  it('한도 값으로 산지가를 넣으면 한 대에 정한 돈이 남는다(섞어 실어도 팔레트로 나눠 합이 같다)', () => {
    const [[a, b]] = nums(run({ specKo: '4kg-10P/450g-10P', price: '20/30' }, 'cost'));
    const left = (20 * 1400 - a - 100 - 1080) * 10 * 125 + (30 * 1400 - b - 300 - 2700000 / 1400) * 10 * 70;
    expect(left).toBeGreaterThan(100000 - 0.01);
    expect(left).toBeLessThan(100000 + 2500);
  });
  it('배는 작업비·부자재·박스를 더한다. 작업비를 비우면 규격 기본값, 포함이면 0', () => {
    const ship = (1500000 + 500000 + 1000000) / 1000;
    const pear = { fruit: '신고배', specKo: '15kg 18-24', origin: '나주', cost: 40000 };
    const usd = (w) => [[Math.round((40000 + w + 2300 + ship) / 1400 * 100) / 100]];
    const d = run(pear, 'price');
    expect(nums(d)).toEqual(usd(10000));
    expect(d.notes).toContain('작업비 10,000원 기준');
    expect(nums(run({ ...pear, workCost: 7000 }, 'price'))).toEqual(usd(7000));
    const inc = run({ ...pear, workCost: '12,000(포함)' }, 'price');
    expect(nums(inc)).toEqual(usd(0));
    expect(inc.notes).toContain('작업비 포함');
  });
  it('배 15kg에 가격 셋이면 18-24, 26-30, 32-36 순서', () => {
    const [list] = nums(run({ fruit: '배', specKo: '15kg', origin: '나주', price: '40/35/30' }, 'cost'));
    const rest = 10000 + 2000 + 3000 + 100;
    expect(list).toEqual([56000 - rest - 300, 49000 - rest - 400, 42000 - rest - 500]);
  });
  it('배 15kg에 가격 하나면 손해 보지 않는 쪽', () => {
    expect(nums(run({ fruit: '배', specKo: '15kg', origin: '나주', cost: 40000 }, 'price')))
      .toEqual([[Math.round((40000 + 10000 + 2500 + 3000) / 1400 * 100) / 100]]);
  });
  it('비용이 빈 규격은 0으로 두지 않고 빠졌다고 적는다', () => {
    const r = run({ fruit: '배', specKo: '9kg 3pcsX8pack', origin: '나주', cost: 20000 }, 'price');
    expect(r.notes).toEqual(expect.arrayContaining(['부자재 빠짐', '박스 빠짐', '작업비 빠짐']));
    expect(run({ fruit: '배', specKo: '9kg 3pcsX8pack', origin: '나주', price: 40 }, 'cost').small).toBe('부자재 빠짐 · 박스 빠짐 · 작업비 빠짐');
  });
  it('딸기는 kg당 × 실중량, 항공은 박스 수로 국내 운임을 나눈다', () => {
    const berry = { fruit: '설향 딸기', ship: '항공', specKo: '250gX8pack 100ctns', origin: '한림' };
    const ship = 4000 * 3 + 100000 / 100;
    const r = run({ ...berry, cost: 10000 }, 'price');
    expect(nums(r)).toEqual([[Math.round((20000 + 200 + ship) / 1400 * 100) / 100]]);
    expect(nums(run({ ...berry, price: 40 }, 'cost'))).toEqual([[Math.floor((56000 - 200 - ship - 1000) / 2)]]);
    expect(guideText(run({ ...berry, price: 40 }, 'cost')).title).toBe('산지가 최대 (kg당)');
    // 같은 No.의 다른 줄도 같은 선적이다
    const mate = { ...base, ...berry, id: 'b', specKo: '330gX4pack 100ctns' };
    expect(nums(run({ ...berry, cost: 10000 }, 'price', [mate]))).toEqual([[Math.round((20200 + 12000 + 500) / 1400 * 100) / 100]]);
  });
  it('항공 박스 수를 모르면 숫자를 내지 않는다', () => {
    const r = run({ fruit: '딸기', ship: '항공', specKo: '250g 2P', cost: 10000 }, 'price');
    expect(r.places).toBeUndefined();
    expect(r.reason).toContain('박스 수');
    const mate = { ...base, id: 'b', fruit: '딸기', ship: '항공', specKo: '330gX4pack' };
    expect(run({ fruit: '딸기', ship: '항공', specKo: '250gX8pack 100ctns', cost: 10000 }, 'price', [mate]).places).toBeUndefined();
  });
  it('싱가포르 달러는 환산하고, 다른 통화는 내지 않는다', () => {
    const r = run({ buyer: '브루', fruit: '딸기', ship: '항공', specKo: '250gX8pack 100ctns', cost: 10000 }, 'price');
    expect(guideText(r).lines[0].text).toMatch(/^S\$/);
    expect(nums(r)).toEqual([[Math.round((20200 + 24000 + 1000) / 1400 * 1.25 * 100) / 100]]);
    expect(run({ buyer: '엔화', cost: 20000 }, 'price').places).toBeUndefined();
  });
  it('바이어 미정은 정해 둔 나라마다', () => {
    const r = run({ buyer: '@미정', cost: 20000 }, 'price');
    expect(r.places.map((p) => p.label)).toEqual(['대만', '태국']);
    expect(r.places[1].list[0].value).toBeGreaterThan(r.places[0].list[0].value);
  });
  it('도착지가 안 적힌 바이어는 그 나라에 길이 하나일 때만', () => {
    expect(run({ buyer: '바이어 다', cost: 20000 }, 'price').places).toBeUndefined();
    expect(run({ buyer: '방콕바이어', cost: 20000 }, 'price').places).toHaveLength(1);
  });
  it('단감 40ft는 규격표의 팔레트 수로', () => {
    const r = run({ fruit: '단감', specKo: '10kg', origin: '나주', price: 'M27/S22' , buyer: 'KINGO' }, 'price');
    expect(r.reason).toBe('');
    expect(nums(run({ fruit: '단감', specKo: '10kg', origin: '나주', price: 27 }, 'cost')))
      .toEqual([[Math.floor(27 * 1400 - 3000000 / 1800 - 100000 / 1800)]]);
  });
  it('최소 바이어가만 환율을 다르게 낮출 수 있다', () => {
    const go = (cut, patch, want) => nums(breakeven(parseCalc([...MOCK_CALC, ['설정', '최소 바이어가 환율 낮추는 폭', '', cut]]),
      { rows: [], buyers, today: '2026-01-10' }, { ...base, ...patch }, want));
    expect(go(5, { cost: 20000 }, 'price')).toEqual([[14.92]]);
    expect(go('', { cost: 20000 }, 'price')).toEqual([[15.13]]);
    expect(go(5, { price: 20 }, 'cost')).toEqual([[26780]]);
  });
});

describe('짝을 정할 수 없으면 숫자를 내지 않는다', () => {
  it.each([
    ['5.5kg', '표에 없는 무게'], ['2kg', '송이 수에 따라 값이 다름'], ['12kg', '3구와 5구가 다름', '배'], ['KIWI', '모르는 글자'],
    ['4kg(3grade)', '등급'], ['4kg/350g', '한 조각이 표에 없음'], ['7.5/15kg', '무게가 빠진 조각', '배']
  ])('%s (%s)', (specKo, _why, fruit = '샤인머스캣') => {
    expect(run({ specKo, fruit, cost: 20000 }, 'price').places).toBeUndefined();
  });
  it('스펙 수와 가격 수가 다르면', () => {
    expect(run({ specKo: '4kg/450g', cost: '20000/21000/22000' }, 'price').places).toBeUndefined();
    expect(run({ specKo: '4kg/450g', cost: 20000 }, 'price').places).toBeUndefined();
  });
  it('자료가 없거나 환율을 못 읽으면 안내 없음', () => {
    expect(parseCalc(undefined)).toBeNull();
    expect(parseCalc(MOCK_CALC.map((l) => (l[1] === '달러 환율' ? ['설정', '달러 환율', '', '#N/A'] : l)))).toBeNull();
    expect(rowGuide(null, { rows: [], buyers }, { ...base, cost: 1 })).toBeNull();
  });
});

describe('글자 읽기', () => {
  it('실제로 쓰는 스펙 글자', () => {
    expect(parsePiece('450g*9도시락팩')).toMatchObject({ g: 450, packs: 9 });
    expect(parsePiece('10P:450g*9pack')).toMatchObject({ g: 450, packs: 9 });
    expect(parsePiece('450g :15P')).toMatchObject({ g: 450 });
    expect(parsePiece('450g*9pack (1360ctn)')).toMatchObject({ g: 450, packs: 9, ctns: 1360 });
    expect(parsePiece('2kg *250gX8pack')).toMatchObject({ kg: 2, g: 250, packs: 8 });
    expect(parsePiece('250g*8packs 152 ctns')).toMatchObject({ g: 250, packs: 8, ctns: 152 });
    expect(parsePiece('12.8kg 2pcsX12pack 486ctns')).toMatchObject({ kg: 12.8, pcs: 2, packs: 12, ctns: 486 });
    expect(parsePiece('450g-5(도시락)')).toMatchObject({ g: 450 });
    expect(parsePiece('15kg 18-24s')).toMatchObject({ kg: 15, size: [18, 24] });
    expect(parsePiece('4kg 5-6b')).toMatchObject({ kg: 4, bunch: [5, 6] });
    expect(parsePiece('협의')).toBeNull();
  });
  it('금액 글자', () => {
    expect(values('20,000/22,000')).toEqual([20000, 22000]);
    expect(values('M27.6/S22.2')).toEqual([27.6, 22.2]);
    expect(values('16.7(16.4)')).toBeNull();
    expect(values('협의')).toBeNull();
    expect(values('')).toEqual([]);
    expect(workValues('12000(원물가에 포함)')).toBe('in');
    expect(workValues('12000/8000')).toEqual([12000, 8000]);
    expect(workValues('모름')).toBeUndefined();
  });
  it('산지는 먼저 적힌 이름, 과일별 별칭, 못 찾으면 기본 산지로 어림', () => {
    expect(inlandOf(calc, '배', '화동', '40ft')).toMatchObject({ won: 900000, guess: false });
    expect(inlandOf(calc, '샤인머스캣', '화동', '40ft')).toMatchObject({ won: 700000, guess: false });
    expect(inlandOf(calc, '배', '어딘가', '20ft')).toMatchObject({ won: 800000, guess: true });
    expect(run({ origin: '어딘가', cost: 20000 }, 'price').notes).toContain('내륙비 어림');
    expect(run({ origin: '한라+애월', cost: 20000 }, 'price')).toEqual({ reason: '이 산지의 내륙비가 없어요' });
    expect(run({ origin: '어딘가', cost: 20000 }, 'price').small).toBe('');
  });
});

describe('화면', () => {
  const data = { rows: [], buyers, today: '2026-01-10' };
  it('산지가와 바이어가 가운데 하나만 있을 때만', () => {
    expect(rowGuide(calc, data, { ...base, cost: 20000 }).title).toBe('최소 바이어가');
    expect(rowGuide(calc, data, { ...base, price: 20 }).title).toBe('산지가 최대');
    expect(rowGuide(calc, data, { ...base, price: 20, cost: 20000 })).toBeNull();
    expect(rowGuide(calc, data, base)).toBeNull();
  });
  it('둘 다 채워지거나 둘 다 비면 입력 화면에도 안내하지 않는다', () => {
    expect(needsGuide({ cost: '20,000', price: '' })).toBe(true);
    expect(needsGuide({ cost: null, price: 20 })).toBe(true);
    expect(needsGuide({ cost: '20,000', price: '20' })).toBe(false);
    expect(needsGuide({ cost: '', price: ' ' })).toBe(false);
  });
  it('기준을 작게 적고, 오래된 운임은 며칠 지났는지 적는다', () => {
    expect(rowGuide(calc, data, { ...base, price: 20 }).small).toBe('');
    expect(rowGuide(calc, { ...data, today: '2026-02-01' }, { ...base, price: 20 }).small).toBe('운임 30일 지남');
    expect(rowGuide(calc, data, { ...base, cost: 20000 }).small).toBe('');
    expect(rowGuide(calc, { ...data, today: '2026-02-01' }, { ...base, cost: 20000 }).small).toBe('운임 30일 지남');
  });
  it('스펙 버튼은 더하고 빼고, 규격표에 줄이 늘면 더 보기에 저절로 나온다', () => {
    expect(toggleSpec('', '4kg')).toBe('4kg');
    expect(toggleSpec('4kg', '450g*9pack')).toBe('4kg/450g*9pack');
    expect(toggleSpec('4kg/450g*9pack', '4kg')).toBe('450g*9pack');
    expect(moreSpecs(calc, '샤인머스캣', '40ft')).toEqual(['2kg 2b', '2kg 3b']);
    expect(toggleSpec('250gX8pack 152ctns', '250gX8pack')).toBe('');
    expect(toggleSpec('4kg-10P', '4kg')).toBe('');
    expect(toggleSpec('15kg 18-24s', '15kg')).toBe('15kg 18-24s/15kg');
    const more = parseCalc([...MOCK_CALC, ['규격', '샤인머스캣', '5kg', '500g * 10pack', '', 100, '', 5, 6, 60, 54]]);
    expect(moreSpecs(more, '샤인머스캣', '40ft')).toContain('500g*10pack');
  });
});
