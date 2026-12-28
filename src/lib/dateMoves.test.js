import { describe, it, expect } from 'vitest';
import { moveDates, movedShipments, tileMove } from './dateMoves.js';
import { buyerCards } from './schedule.js';
import { toBuyerRow } from './buyerView.js';

const today = '2026-12-26';
const mv = (from, to, seq = 1) => ({ from, to, seq });
const row = (o) => ({ id: 'x' + (o.no ?? ''), buyer: '바이어 A', no: 1, noYear: 2026, fruit: '배', eta: '2027-01-12', loadDate: '2027-01-05', ...o });
const tile = (rows, opt) => tileMove(movedShipments(rows, today), opt);

describe('날짜 바뀜 표시 (2026-12-26 사용자 요청)', () => {
  it('바뀐 게 없으면 아무것도 안 보인다', () => {
    expect(tile([row({})])).toBe(null);
    expect(tile([])).toBe(null);
  });
  it('ETA 하나: 전 날짜와 새 날짜. 달이 바뀌면 달까지', () => {
    expect(tile([row({ no: 14, moves: { eta: mv('2027-01-08', '2027-01-12') } })])).toEqual({ title: '14번 ETA 바뀜', lines: [{ label: '', dates: ['1월 8일', '12일'] }], more: 0 });
    expect(moveDates(mv('2026-12-28', '2027-01-12'))).toEqual(['12월 28일', '1월 12일']);
  });
  it('상차일과 ETA가 함께 바뀌면 둘 다', () => {
    const t = tile([row({ moves: { eta: mv('2027-01-08', '2027-01-12'), loadDate: mv('2027-01-02', '2027-01-05') } })]);
    expect(t).toEqual({ title: '1번 날짜 바뀜', lines: [{ label: '상차', dates: ['1월 2일', '5일'] }, { label: 'ETA', dates: ['1월 8일', '12일'] }], more: 0 });
  });
  it('자리가 모자라면 ETA만 보이고 나머지는 외 N건', () => {
    const r = row({ moves: { eta: mv('2027-01-08', '2027-01-12'), loadDate: mv('2027-01-02', '2027-01-05') } });
    expect(tile([r], { tight: true })).toMatchObject({ title: '1번 ETA 바뀜', more: 1 });
    expect(tile([row({ moves: { eta: mv('2026-12-31', '2027-01-12'), loadDate: mv('2026-12-28', '2027-01-05') } })])).toMatchObject({ title: '1번 ETA 바뀜', more: 1 });
  });
  it('여러 선적이면 가장 최근 것과 나머지 수', () => {
    const rows = [row({ no: 1, moves: { eta: mv('2027-01-08', '2027-01-12', 3) } }), row({ no: 2, moves: { eta: mv('2027-01-08', '2027-01-12', 9) } })];
    expect(tile(rows)).toMatchObject({ title: '2번 ETA 바뀜', more: 1 });
  });
  it('같은 No.의 줄은 하나로, 다르게 바뀌었으면 따로', () => {
    const a = row({ id: 'a', moves: { eta: mv('2027-01-08', '2027-01-12') } });
    const b = row({ id: 'b', fruit: '딸기', moves: { eta: mv('2027-01-08', '2027-01-12', 2) } });
    const c = row({ id: 'c', fruit: '딸기', eta: '2027-01-13', moves: { eta: mv('2027-01-08', '2027-01-13') } });
    expect(movedShipments([a, b], today).map((g) => g.fruits)).toEqual([['배', '딸기']]);
    expect(movedShipments([a, c], today)).toHaveLength(2);
  });
  it('그 뒤 사람이 고친 줄, 처음 채운 날짜, 지난 날짜는 안 보인다', () => {
    expect(tile([row({ eta: '2027-01-20', moves: { eta: mv('2027-01-08', '2027-01-12') } })])).toBe(null);
    expect(tile([row({ moves: { eta: mv('', '2027-01-12') } })])).toBe(null);
    expect(tile([row({ loadDate: '2026-12-25', moves: { loadDate: mv('2026-12-20', '2026-12-25') } })])).toBe(null);
    expect(tile([row({ loadDate: today, moves: { loadDate: mv('2026-12-20', today) } })])).not.toBe(null);
  });
  it('홈 바둑판: 그 바이어 칸에만, JPG에는 안 나간다', () => {
    const r = row({ no: 14, moves: { eta: mv('2027-01-08', '2027-01-12') } });
    const cards = buyerCards({ today, buyers: [{ name: '바이어 A' }, { name: '바이어 나' }], rows: [r, row({ id: 'n', buyer: '바이어 나' })] });
    expect(cards.map((c) => [c.buyer.name, c.move && c.move.title])).toEqual([['바이어 A', '14번 ETA 바뀜'], ['바이어 나', null]]);
    expect(JSON.stringify(toBuyerRow(r, {}, {}))).not.toContain('moves');
  });
});
