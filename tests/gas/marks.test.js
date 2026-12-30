// ETA 바이어 컨펌·상차일 확인 표시, 물량 확보, 확인필요 떼기(2026-12-31 사용자 요청)
import { describe, it, expect } from 'vitest';
import { makeWorld, d } from './harness.js';

const CODE = 'test-code-1';
const members = [{ name: '시험 직원', code: CODE }];
const buyers = [{ name: '바이어 A', exporter: 'Hyun Nong Fresh' }, { name: '바이어 B' }, { name: '@미정' }];
const fruits = [{ fruitKo: '배' }];
const base = { no: 1, noYear: 2026, fruit: '배', ship: '40ft', specKo: '15kg', eta: d('2027-03-08'), loadDate: d('2027-03-04'), deleted: false };
const world = (rows, opt) => makeWorld({ schedule: rows, buyers, fruits, members, specs: [] }, {}, opt);
const save = (w, id, changes, extra = {}) => w.call({ action: 'save', code: CODE, items: [{ ...(id ? { id } : {}), ...extra, changes }] });
const list = (w) => w.call({ action: 'list', code: CODE }).rows;
const one = (w, id = 'a') => list(w).find((r) => r.id === id);
const STAMP = /^시험 직원 \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

describe('날짜 확인 표시', () => {
  it('ETA 컨펌과 상차일 확인을 누가 언제 했는지와 함께 적는다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base }]);
    expect(save(w, 'a', { etaConfirm: '2027-03-08' }).saved[0].stale).toBe(false);
    save(w, 'a', { loadCheck: '2027-03-04/2027-03-08' });
    const r = one(w);
    expect(r).toMatchObject({ etaConfirm: '2027-03-08', loadCheck: '2027-03-04/2027-03-08', updatedBy: '시험 직원' });
    expect(r.etaConfirmBy).toMatch(STAMP);
    expect(r.loadCheckBy).toMatch(STAMP);
  });

  it('풀면 표시와 기록을 비운다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base, etaConfirm: d('2027-03-08'), etaConfirmBy: '직원A 2026-12-31 00:05' }]);
    save(w, 'a', { etaConfirm: '' });
    expect(one(w)).toMatchObject({ etaConfirm: '', etaConfirmBy: '' });
  });

  it('이미 컨펌된 것을 또 눌러도 처음 사람의 기록이 남는다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base, etaConfirm: d('2027-03-08'), etaConfirmBy: '직원A 2026-12-31 00:05' }]);
    save(w, 'a', { etaConfirm: '2027-03-08' });
    expect(one(w).etaConfirmBy).toBe('직원A 2026-12-31 00:05');
  });

  const both = { etaConfirm: d('2027-03-08'), etaConfirmBy: '직원A 2026-12-31 00:05', loadCheck: '2027-03-04/2027-03-08', loadCheckBy: '산지 2026-12-31 09:00' };
  it('ETA를 바꾸면 둘 다 풀린다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base, ...both }]);
    save(w, 'a', { eta: '2027-03-09' });
    expect(one(w)).toMatchObject({ eta: '2027-03-09', etaConfirm: '', etaConfirmBy: '', loadCheck: '', loadCheckBy: '' });
  });
  it('상차일을 바꾸면 상차일 확인만 풀린다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base, ...both }]);
    save(w, 'a', { loadDate: '2027-03-05' });
    expect(one(w)).toMatchObject({ etaConfirm: '2027-03-08', loadCheck: '', loadCheckBy: '' });
  });
  it('바이어를 바꾸면 컨펌이 풀리고, 가격만 고치면 그대로다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base, ...both }]);
    save(w, 'a', { price: '13.5' });
    expect(one(w)).toMatchObject({ etaConfirm: '2027-03-08', loadCheck: '2027-03-04/2027-03-08' });
    save(w, 'a', { buyer: '바이어 B' });
    expect(one(w)).toMatchObject({ buyer: '바이어 B', etaConfirm: '', loadCheck: '2027-03-04/2027-03-08' });
  });
  it('누르는 사이 날짜가 바뀌었으면 표시하지 않고 알린다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base }]);
    expect(save(w, 'a', { etaConfirm: '2027-03-07' }).saved[0].stale).toBe(true);
    expect(save(w, 'a', { loadCheck: '2027-03-03/2027-03-08' }).saved[0].stale).toBe(true);
    expect(one(w)).toMatchObject({ etaConfirm: '', etaConfirmBy: '', loadCheck: '' });
  });
  it('새 ETA와 컨펌을 함께 저장하면 새 날짜로 컨펌된다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base, ...both }]);
    save(w, 'a', { eta: '2027-03-09', etaConfirm: '2027-03-09' });
    expect(one(w)).toMatchObject({ etaConfirm: '2027-03-09', loadCheck: '' });
    expect(one(w).etaConfirmBy).toMatch(STAMP);
  });
  it('새 줄에는 표시를 옮기지 않는다', () => {
    const w = world([]);
    save(w, null, { buyer: '바이어 A', fruit: '배', eta: '2027-03-08', etaConfirm: '2027-03-08' });
    expect(list(w)[0].etaConfirm).toBe('');
  });
  it('표시 칸이 없는 시트에서도 읽기와 저장은 되고, 표시만 안 된다고 알린다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base }], { marks: false });
    expect(save(w, 'a', { eta: '2027-03-09' }).ok).toBe(true);
    expect(one(w)).toMatchObject({ eta: '2027-03-09', etaConfirm: '', loadCheck: '' });
    const res = save(w, 'a', { etaConfirm: '2027-03-09' });
    expect(res.ok).toBe(false);
    expect(res.message).toContain('확인 표시 칸');
  });
});

describe('물량 확보', () => {
  it('바이어 미정으로 저장하고, 바이어를 정하면 같은 줄이 그 바이어의 다음 번호를 받고 물량 확보가 사라진다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base }]);
    const id = save(w, null, { buyer: '@미정', fruit: '배', loadDate: '2027-03-17', status: '물량 확보' }).saved[0].id;
    expect(one(w, id)).toMatchObject({ buyer: '@미정', status: '물량 확보' });
    save(w, id, { buyer: '바이어 A' });
    expect(list(w)).toHaveLength(2);
    expect(one(w, id)).toMatchObject({ buyer: '바이어 A', no: 2, status: '미정', loadDate: '2027-03-17' });
    expect(w.read('schedule').find((r) => r.id === id).status).toBe('');
  });
  it('원래 있던 바이어 미정 줄은 그대로 미정이고, 바이어가 있는 줄에는 물량 확보를 적지 않는다', () => {
    const w = world([{ id: 'a', buyer: '바이어 A', ...base }, { id: 'b', buyer: '@미정', ...base, no: 2 }]);
    expect(one(w, 'b').status).toBe('미정');
    save(w, 'a', { status: '물량 확보' });
    expect(one(w).status).toBe('미정');
    save(w, 'a', { status: '확정' });
    save(w, 'a', { buyer: '바이어 B' });
    expect(one(w).status).toBe('확정');
  });
});

describe('확인필요', () => {
  const auto = { id: 'a', buyer: '바이어 A', ...base, origin: '산지A농협 확인필요', updatedBy: 'Claude' };
  it('사람이 무엇이든 저장하거나 날짜를 누르면 뗀다', () => {
    const w = world([auto]);
    save(w, 'a', { price: '13' });
    expect(one(w).origin).toBe('산지A농협');
    const w2 = world([auto]);
    save(w2, 'a', { etaConfirm: '2027-03-08' });
    expect(one(w2).origin).toBe('산지A농협');
    const w3 = world([{ ...auto, origin: '확인필요' }]);
    save(w3, 'a', { origin: '' });
    expect(one(w3).origin).toBe('');
  });
  it('산지를 직접 바꿨으면 그 값, 바뀐 것이 없으면 그대로', () => {
    const w = world([auto]);
    save(w, 'a', { origin: '산지B' });
    expect(one(w).origin).toBe('산지B');
    const w2 = world([auto]);
    save(w2, 'a', { fruit: '배' });
    expect(one(w2).origin).toBe('산지A농협 확인필요');
  });
});
