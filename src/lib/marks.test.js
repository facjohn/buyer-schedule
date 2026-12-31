import { NEED_ETA, needLoadText, needsEta, needsLoad } from './marks.js';
import { describe, it, expect } from 'vitest';
import { allChecked, canCheckLoad, canConfirmEta, etaConfirmed, isHeld, isUnverified, loadChecked, loadKey, markBy, originName } from './marks.js';
import { fillBlanks, similarRows } from './similar.js';
import { findBuyers } from './buyerSearch.js';
import { originsOf } from './schedule.js';
import { blankSoon } from './orderFlow.js';

const today = '2026-12-31';
const row = (o = {}) => ({ id: 'a', buyer: '바이어1', no: 5, noYear: 2026, fruit: '샤인머스캣', ship: '40ft', specKo: '4kg', loadDate: '2027-03-04', eta: '2027-03-08', ...o });

describe('확인 표시가 살아 있는지', () => {
  it('적어 둔 날짜가 지금 날짜와 같을 때만', () => {
    expect(etaConfirmed(row({ etaConfirm: '2027-03-08' }))).toBe(true);
    expect(etaConfirmed(row({ etaConfirm: '2027-03-07' }))).toBe(false);
    expect(etaConfirmed(row({ eta: '', etaConfirm: '' }))).toBe(false);
    expect(etaConfirmed(row({ buyer: '@미정', etaConfirm: '2027-03-08' }))).toBe(false);
    expect(loadChecked(row({ loadCheck: '2027-03-04/2027-03-08' }))).toBe(true);
    expect(loadChecked(row({ eta: '2027-03-09', loadCheck: '2027-03-04/2027-03-08' }))).toBe(false);
    expect(loadChecked(row({ eta: '', loadCheck: '2027-03-04/' }))).toBe(true);
    expect(loadChecked(row({ loadDate: '', loadCheck: '' }))).toBe(false);
    expect(allChecked(row({ etaConfirm: '2027-03-08', loadCheck: loadKey(row()) }))).toBe(true);
  });
  it('지난 날짜, 저장 중인 줄, 바이어 미정의 ETA는 못 누른다', () => {
    expect(canConfirmEta(row(), today)).toBe(true);
    expect(canConfirmEta(row({ buyer: '@미정' }), today)).toBe(false);
    expect(canCheckLoad(row({ buyer: '@미정' }), today)).toBe(true);
    expect(canCheckLoad(row({ loadDate: '2026-12-30' }), today)).toBe(false);
    expect(canConfirmEta(row({ pending: true }), today)).toBe(false);
  });
  it('기록 글자', () => {
    expect(markBy('직원A 2026-12-31 00:05')).toBe('12월 31일 00:05');
    expect(markBy('직원A (메모) 2026-12-31 10:50')).toBe('12월 31일 10:50');
    expect(markBy('직원A')).toBe('');
    expect(markBy('')).toBe('');
  });
});

describe('확인필요와 물량 확보', () => {
  it('산지에서 떼고 보인다', () => {
    expect([originName('산지A농협 확인필요'), originName('확인필요'), originName('산지B')]).toEqual(['산지A농협', '', '산지B']);
    expect([isUnverified('산지A농협 확인필요'), isUnverified('산지B'), isUnverified('')]).toEqual([true, false, false]);
    expect(originsOf([{ origin: '산지A농협 확인필요' }, { origin: '확인필요' }, { origin: '산지A농협' }])).toEqual(['산지A농협']);
    expect(blankSoon([row({ origin: '산지A농협 확인필요', price: 1 })], today).text).toBe('확인필요');
  });
  it('물량 확보는 바이어 미정 줄에서만', () => {
    expect(isHeld({ buyer: '@미정', status: '물량 확보' })).toBe(true);
    expect(isHeld({ buyer: '@미정', status: '미정' })).toBe(false);
    expect(isHeld({ buyer: '바이어1', status: '물량 확보' })).toBe(false);
  });
});

describe('비슷한 줄 찾기', () => {
  const draft = { buyer: '바이어1', fruit: '샤인머스캣', ship: '40ft', specKo: '4kg', loadDate: '2027-03-05', eta: '2027-03-10' };
  const ids = (rows, d = draft, o) => similarRows(rows, d, today, o).map((r) => r.id);
  it('배는 7일, 항공은 2일 안이면 비슷하다', () => {
    expect(ids([row()])).toEqual(['a']);
    expect(ids([row({ eta: '2027-03-18' })])).toEqual([]);
    const air = { ...draft, ship: '항공' };
    expect(ids([row({ ship: '항공', loadDate: '2027-03-03', eta: '2027-03-08' })], air)).toEqual(['a']);
    expect(ids([row({ ship: '항공', loadDate: '2027-03-02' })], air)).toEqual([]);
  });
  it('바이어, 과일, 운송이 다르거나 이미 도착했거나 견줄 날짜가 없으면 아니다', () => {
    expect(ids([row({ buyer: '바이어2' }), row({ fruit: '배' }), row({ ship: '항공' }), row({ eta: '2026-12-30', loadDate: '2026-12-28' })])).toEqual([]);
    expect(ids([row({ loadDate: '', eta: '' })])).toEqual([]);
    expect(ids([row()], { ...draft, loadDate: '', eta: '' })).toEqual([]);
    expect(ids([row()], { ...draft, fruit: '' })).toEqual([]);
  });
  it('바이어 미정 줄과 운송이 빈 줄도 본다. 내가 바이어 미정이면 바이어 미정끼리만', () => {
    expect(ids([row({ id: 't', buyer: '@미정', ship: '' }), row()])).toEqual(['a', 't']);
    expect(ids([row(), row({ id: 't', buyer: '@미정' })], { ...draft, buyer: '@미정' })).toEqual(['t']);
  });
  it('같은 번호 줄은 스펙이 같은 것 하나만, 고치는 줄과 일부러 더하는 번호는 뺀다', () => {
    expect(ids([row({ id: 'x', specKo: '2kg' }), row()])).toEqual(['a']);
    expect(ids([row()], draft, { skipId: 'a' })).toEqual([]);
    expect(ids([row()], draft, { skipShipment: { buyer: '바이어1', no: 5, noYear: 2026 } })).toEqual([]);
  });
  it('채우기는 빈칸만, 다른 값은 따로 알려 준다', () => {
    const have = { buyer: '바이어1', fruit: '샤인머스캣', eta: '2027-03-08', loadDate: '2027-03-04', origin: '', cost: '', specKo: '4kg', specEn: '4kg' };
    const r = fillBlanks(have, { ...draft, origin: '산지C', cost: '12,300', specEn: '4 kg' });
    expect(r.patch).toEqual({ ship: '40ft', origin: '산지C', cost: '12,300' });
    expect(r.diff).toEqual([{ field: 'loadDate', value: '2027-03-05' }, { field: 'eta', value: '2027-03-10' }]);
    expect(fillBlanks({ buyer: '@미정' }, { buyer: '바이어1' }).patch).toEqual({ buyer: '바이어1' });
    expect(fillBlanks({ buyer: '@미정', status: '' }, { buyer: '@미정', status: '물량 확보' }).patch).toEqual({ status: '물량 확보' });
  });
});

describe('바이어 찾기', () => {
  const buyers = [{ name: '바이어1', nameEn: 'First', country: '대만' }, { name: '바이어2', nameEn: 'Second', country: '캐나다' }, { name: '바이어3', country: '대만' }, { name: '@미정' }, { name: '옛 바이어', archived: true }];
  const names = (q) => findBuyers(buyers, q).map((b) => b.name);
  it('이름, 영어 이름, 나라로', () => {
    expect(names('')).toEqual(['바이어1', '바이어2', '바이어3']);
    expect(names('fir')).toEqual(['바이어1']);
    expect(names('대만')).toEqual(['바이어1', '바이어3']);
    expect(names('대만 3')).toEqual(['바이어3']);
    expect(names('없음')).toEqual([]);
  });
});

describe('확인 필요', () => {
  const t = '2026-12-31';
  const need = (o) => { const r = row(o); return [needsLoad(r, t), needsEta(r, t)]; };
  it('확인이 없으면 둘 다, 표시하면 하나씩 사라지고 날짜가 바뀌면 다시 나온다', () => {
    expect(need()).toEqual([true, true]);
    expect(need({ etaConfirm: '2027-03-08' })).toEqual([true, false]);
    expect(need({ etaConfirm: '2027-03-08', loadCheck: '2027-03-04/2027-03-08' })).toEqual([false, false]);
    expect(need({ eta: '2027-03-10', etaConfirm: '2027-03-08', loadCheck: '2027-03-04/2027-03-08' })).toEqual([true, true]);
  });
  it('상차가 끝난 선적, 빈 날짜, 바이어 미정의 ETA에는 안 나온다. 오늘 상차는 나온다', () => {
    expect(need({ loadDate: '2026-12-30' })).toEqual([false, false]);
    expect(need({ loadDate: t })).toEqual([true, true]);
    expect(need({ loadDate: '' })).toEqual([false, true]);
    expect(need({ eta: '' })).toEqual([true, false]);
    expect(need({ buyer: '@미정' })).toEqual([true, false]);
  });
  it('문구는 과일에 따라 담당을 부른다', () => {
    expect(NEED_ETA).toBe('John님 바이어 ETA 컨펌해주세요');
    for (const fruit of ['샤인머스캣', '포도']) expect(needLoadText({ fruit })).toBe('HoHo님 상차일 컨펌해주세요');
    for (const fruit of ['배', '신고배', '키위', '단감', '귤']) expect(needLoadText({ fruit })).toBe('Mr.Pear님 상차일 컨펌해주세요');
    expect(needLoadText({ fruit: '' })).toBe('상차일 컨펌해주세요');
  });
  it('딸기는 상차일 안내 없이 ETA 안내만 나온다', () => {
    for (const fruit of ['딸기', '설향 딸기']) expect(need({ fruit })).toEqual([false, true]);
    expect(need({ fruit: '단감' })).toEqual([true, true]);
  });
  it('안내를 시작할 때 이미 있던 선적에는 안 나오고 다음 선적부터 나온다', () => {
    expect(need({ id: 'eb07dfab7ecc' })).toEqual([false, false]);
    expect(need({ id: '0123456789ab' })).toEqual([true, true]);
  });
});
