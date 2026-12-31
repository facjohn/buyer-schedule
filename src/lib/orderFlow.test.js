import { describe, it, expect } from 'vitest';
import { blankSoon, flowTiles, orderFlow, orderFlows, runningFruits, usualGap, weekStart } from './orderFlow.js';
import { buyerCards } from './schedule.js';
import { countryChoices, flagOf } from './flags.js';
import { nameSize } from './tileName.js';

const today = '2026-12-30'; // 수요일
let n = 0;
const row = (buyer, loadDate, o = {}) => ({ id: 'r' + (++n), buyer, no: ++n, noYear: 2026, fruit: '샤인머스캣', ship: '40ft', specKo: '4kg',
  eta: loadDate ? '2027-02-01' : '', price: 19, origin: '상주', loadDate, ...o });
const flow = (rows, all = rows, day = today) => orderFlow(rows, day, runningFruits(all, day));

describe('보통 간격과 주', () => {
  it('가운데 값, 하루 차이는 한 번으로, 상차일이 셋이 안 되면 모름', () => {
    expect(usualGap(['2026-11-01', '2026-11-08', '2026-11-09', '2026-11-16'])).toBe(7);
    expect(usualGap(['2026-11-01', '2026-11-08'])).toBe(null);
    expect(usualGap(['2026-11-01', '2026-11-01'])).toBe(null);
  });
  it('주는 월요일부터', () => {
    expect(weekStart(today)).toBe('2026-12-28');
    expect(weekStart('2027-01-03')).toBe('2026-12-28');
    expect(weekStart('2027-01-04')).toBe('2027-01-04');
  });
});

describe('오더 흐름', () => {
  it('끊긴 바이어: 지난 날수, 주별 0대', () => {
    const f = flow(['2026-12-03', '2026-12-10', '2026-12-17'].map((d) => row('가', d)));
    expect(f).toMatchObject({ state: 'ask', text: '상차 끊긴 지 13일', gap: 7 });
    expect(f.weeks.map((w) => w.count)).toEqual([0, 0]);
  });
  it('오더가 넉넉히 잡혔으면 부르지 않고, 마지막 상차가 다가오면 미리 부른다', () => {
    const rows = ['2026-12-17', '2026-12-24', '2027-01-07', '2027-01-14'].map((d) => row('가', d));
    expect(flow(rows)).toMatchObject({ state: 'ok', text: '' });
    expect(flow(rows).weeks.map((w) => w.count)).toEqual([0, 1]);
    expect(flow(rows, rows, '2027-01-14')).toMatchObject({ state: 'ask', text: '1월 14일 뒤 비어요' });
  });
  it('오래 띄어 싣는 바이어는 제 간격으로 본다', () => {
    const rows = ['2026-10-20', '2026-11-24', '2026-12-28'].map((d) => row('가', d));
    expect(flow(rows)).toMatchObject({ state: 'ok', text: '다음 오더 아직 없음' });
  });
  it('시즌이 끝난 과일만 사던 바이어도 띠를 보인다. 과일 이름은 지금 나가는 것이 먼저', () => {
    const mine = [row('가', '2026-11-16', { fruit: '단감' })];
    expect(flow(mine)).toMatchObject({ state: 'ask', text: '상차 끊긴 지 44일', fruits: ['단감'] });
    const both = [...mine, row('가', '2026-12-01', { fruit: '배' })];
    expect(flow(both, both, '2026-12-28').fruits).toEqual(['배']);
  });
  it('지난 시즌 줄은 세지 않고, 상차일을 안 적은 오더는 오더로 본다', () => {
    expect(flow([row('가', '2026-05-01', { eta: '2026-05-10' })])).toMatchObject({ state: 'rest', text: '이번 시즌 오더 없음' });
    expect(flow([row('가', '')])).toMatchObject({ state: 'ok', text: '상차일 미정 1대' });
  });
  it('같은 No.의 줄 여러 개는 1대', () => {
    const a = row('가', '2027-01-05');
    expect(flow([a, { ...a, id: 'x', specKo: '450g' }]).weeks[1].count).toBe(1);
  });
});

describe('빈칸 알림', () => {
  it('7일 안에 실을 선적만, 확인필요 산지도', () => {
    expect(blankSoon([row('가', '2027-01-02', { no: 3, specKo: '', price: null })], today)).toEqual({ name: '3번', text: '스펙·바이어가 빈칸', more: 0 });
    expect(blankSoon([row('가', '2027-01-07', { price: null })], today)).toBe(null);
    expect(blankSoon([row('가', '2027-01-02', { no: 4, origin: '확인필요' })], today).text).toBe('확인필요');
    expect(blankSoon([row('가', '2027-01-20', { no: 4, origin: '확인필요', price: null })], today).text).toBe('확인필요');
    expect(blankSoon([row('가', '2027-01-20', { no: 4, origin: '한림농협 확인필요' })], today).text).toBe('확인필요');
  });
});

describe('칸 순서', () => {
  const data = { today, buyers: ['가', '나', '다', '라', '@미정'].map((name) => ({ name, country: '대만' })), rows: [
    row('가', '2026-12-10'), row('나', '2026-12-03'), row('나', '2026-12-10'), row('나', '2026-12-12'), row('다', '2027-01-20'), row('@미정', '2027-01-07')
  ] };
  it('상차 끊긴 바이어는 뒤로 모아 날수가 적은 순, 이번 시즌 오더가 없으면 맨 끝', () => {
    const tiles = flowTiles(buyerCards(data), orderFlows(data));
    expect(tiles.map((c) => c.buyer.name).join()).toBe('@미정,다,나,가,라');
    expect(tiles.filter((c) => c.flow && c.flow.cut).map((c) => c.flow.since)).toEqual([18, 20]);
  });
  it('배가 아직 가는 중이어도 끊겼으면 뒤로, 실을 것이 남은 칸은 제자리', () => {
    const more = { ...data, rows: [...data.rows, row('라', today, { ship: '항공' })] };
    const tiles = flowTiles(buyerCards(more), orderFlows(more));
    expect(tiles.map((c) => c.buyer.name).join()).toBe('@미정,라,다,나,가');
    expect(tiles.find((c) => c.buyer.name === '라').flow).toMatchObject({ state: 'ask', cut: false });
  });
});

it('나라 목록: 거래하는 나라가 먼저(많은 순), 나머지는 같은 나라를 한 번만', () => {
  const { used, rest } = countryChoices([{ country: '태국' }, { country: '대만' }, { country: '대만' }, { country: '사우디' }, { country: '' }, { country: '없는나라' }]);
  expect(used).toEqual(['대만', '사우디', '없는나라', '태국']);
  expect(rest).toContain('베트남');
  for (const c of ['대만', '태국', '사우디아라비아', '두바이', 'UAE', '터키', '남아공']) expect(rest).not.toContain(c);
  expect(new Set(rest.map(flagOf)).size).toBe(rest.length);
});

it('국기와 이름 크기', () => {
  expect(flagOf('태국')).toBe('🇹🇭');
  expect(flagOf('모르는나라')).toBe('');
  expect([nameSize('킹고'), nameSize('예시프레시마켓'), nameSize('Sample Import & Export Co'), nameSize('킹고', '사우디아라비아')]).toEqual(['', 'long', 'xlong', 'long']);
});
