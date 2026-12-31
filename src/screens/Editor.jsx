// ③ 스케줄 입력·수정. 한 화면에 한 줄.
// - 바뀐 칸만 보낸다(규칙 4). 산지가·작업비는 자동으로 넣지 않고 "직전" 안내만(규칙 6).
// - 복제는 같은 No.(같은 컨테이너)에 같은 값으로 열린다. 사이즈와 가격만 고치면 된다.
// - 빈 칸이 있어도 저장한다(2026-11-10 사용자 요청 "빈칸을 모두 안 채워도 저장되게"). 바이어를 비우면 바이어 미정(@미정),
//   ETA를 비우면 ETA 미정으로 저장된다. 빈 과일·운송·스펙은 목록에서 비어 보이고 JPG 미리보기가 알려 준다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtKo, fmtKoDateTime } from '../lib/dates.js';
import { currencySymbol, fmtWon, moneyInput, parseMoney } from '../lib/money.js';
import { containersOf, noYearOf, seasonYear, derivedSpecEn, lastCost, lastPrice, originsOf, seasonLabel, seasonStartIso, specEnOf, suggestNo } from '../lib/schedule.js';
import { isPlainNo, planNo } from '../lib/noPlan.js';
import { TBD_BUYER, TBD_ORIGIN, buyerLabel, isTbdBuyer, isTbdOrigin } from '../lib/undecided.js';
import { HELD, etaConfirmed, isUnverified, loadChecked, markBy, originName } from '../lib/marks.js';
import { clearFill, fillBlanks, peekFill, setFill, similarRows } from '../lib/similar.js';
import { baseFruit, breakeven, guideText, hasSpec, matchSpec, moreSpecs, needsGuide, parseCalc, specButtons, toggleSpec, workValues } from '../lib/breakeven.js';
import { back, buyerPath, replace, setLeaveGuard } from '../router.js';
import { Chip, DateField, Field, MoneyField, Segmented, SelectField, TextField } from '../components/Controls.jsx';
import { IconAlert, IconClose, IconTrash } from '../components/icons.jsx';
import PriceGuide from '../components/PriceGuide.jsx';
import BuyerPicker from '../components/BuyerPicker.jsx';
import SimilarSheet from '../components/SimilarSheet.jsx';
import { MarkText } from '../components/Marks.jsx';

// 회사(exporter)와 스펙 영어(specEn)는 따로 다룬다(아래 buildChanges).
// 회사 칸은 화면에 없다(바이어 탭 기본 회사를 따름, 바꿀 땐 시트에서). 수량·메모도 시트에서만 다루고 앱은 건드리지 않는다.
// 미정/확정 상태는 2026-10-19 사용자 요청으로 없앴다. 상태 칸은 바이어 미정 줄의 '물량 확보'에만 쓴다(2026-12-31 사용자 요청)
const PLAIN_FIELDS = ['buyer', 'fruit', 'ship', 'origin', 'specKo', 'eta', 'loadDate'];
const MONEY_FIELDS = ['price', 'cost', 'workCost'];
const ALL_FIELDS = [...PLAIN_FIELDS, 'status', 'no', 'specEn', 'exporter', ...MONEY_FIELDS];
const SHIPS = ['20ft', '40ft', '항공'];

function formFromRow(row) {
  return {
    buyer: row.buyer || '',
    fruit: row.fruit || '',
    ship: row.ship || '',
    specKo: row.specKo || '',
    specEn: row.specEn || '',
    eta: row.eta || '',
    loadDate: row.loadDate || '',
    price: moneyInput(row.price, 2, 2),
    cost: moneyInput(row.cost, 0),
    workCost: moneyInput(row.workCost, 0),
    exporter: row.exporter || '',
    origin: originName(row.origin), // '확인필요'는 떼고 보인다(저장하면 창구가 시트에서도 뗀다)
    status: row.status === HELD ? HELD : '',
    no: row.no === null || row.no === undefined ? '' : String(row.no),
    etaTbd: false // ETA 미정 버튼(날짜 없이 저장)
  };
}

const EMPTY = formFromRow({});

function norm(field, v) {
  if (MONEY_FIELDS.includes(field)) {
    // 시트에 적힌 '협의'·'-'처럼 못 읽는 금액은 글자 그대로 비교한다(안 고쳤으면 바뀐 걸로 보지 않고 보내지도 않게)
    const p = parseMoney(v);
    return Number.isNaN(p) ? String(v ?? '').trim() : p;
  }
  return String(v ?? '').trim();
}

function same(a, b) {
  return (a === null ? '' : a) === (b === null ? '' : b);
}

function newSaveKey() {
  try {
    return crypto.randomUUID().replace(/-/g, '');
  } catch {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
}

const FILL_NAMES = { fruit: '과일', ship: '운송', specKo: '스펙', loadDate: '상차일', eta: 'ETA', origin: '산지', price: '바이어가', cost: '산지가', workCost: '작업비' };

/**
 * mode: new(새 줄) · edit(고치기) · dup(복제)
 * dupAs: same(같은 컨테이너에 사이즈 추가, 같은 No.) · next(다음 선적, 새 No., 날짜·산지가는 비움)
 */
export default function Editor({ data, mode, id, presetBuyer, dupAs = 'same', onSave, onRemove, onSaveLost }) {
  const liveSrc = mode === 'new' ? null : data.rows.find((r) => r.id === id);
  // 고치는 사이 30초 다시 읽기에서 그 줄이 빠져도 넣던 값이 사라지지 않게 처음 본 줄을 붙잡아 둔다
  const srcRef = useRef(liveSrc);
  if (liveSrc) srcRef.current = liveSrc;
  const src = liveSrc || srcRef.current;
  const rowGone = mode !== 'new' && !liveSrc && !!src;
  const asNext = mode === 'dup' && dupAs === 'next';

  // 화면을 연 순간의 값. 고치기는 이 값과 달라진 칸만 보낸다(그사이 다른 사람이 고친 칸을 덮지 않게).
  const [init] = useState(() => {
    const year = seasonYear(data.today); // 번호 해 = 시즌(7월~6월)의 시작 해
    if (!src) {
      return { ...EMPTY, buyer: presetBuyer || '', exporter: defaultExporter(data, presetBuyer),
        no: suggestNo(data, presetBuyer, year) };
    }
    const f = formFromRow(src);
    // 다음 선적: 다음 번호, 날짜는 새로 고르고, 산지가는 다시 확인해서 넣게 비운다(규칙 6)
    return asNext
      ? { ...f, no: suggestNo(data, src.buyer, year), eta: '', loadDate: '', cost: '' }
      : { ...f, etaTbd: !f.eta };
  });
  // 회사 칸에 직접 적힌 줄이었는지(열 때 값). 고치기에서만 그 값을 지킨다.
  const [initExporterSet] = useState(() => mode === 'edit' && !!(src && src.exporterSet));
  // 입력값, 사람이 직접 고친 칸 표시(자동으로 바꾸지 않음), No. 고르기를 한 상태로 둔다.
  // 빠르게 연달아 눌러도 앞의 값이 덮이지 않게 언제나 최신 상태에서 다음 상태를 만든다.
  // '그 줄 채우기'로 온 화면이면 방금 적은 값을 빈칸에만 넣어 둔다(저장은 사람이 누른다)
  const [filled] = useState(() => {
    const h = mode === 'edit' && src ? peekFill(src.id) : null;
    return h ? { ...fillBlanks(init, h.form), absorb: h.absorb } : null;
  });
  useEffect(() => clearFill(), []);
  const [st, setSt] = useState(() => ({
    form: filled ? { ...init, ...filled.patch, etaTbd: init.etaTbd && !filled.patch.eta } : init,
    touched: {
      price: mode === 'edit',
      cost: mode === 'edit',
      // 과일을 비워 두고 저장한 줄의 영어는 사람이 친 것으로 본다(나중에 과일을 고르면 지워지지 않게, 2026-11-10 검토)
      specEn: mode === 'edit' && !!src && ((!src.fruit && !!src.specEn) || !!(filled && filled.patch.specEn)),
      // 복제는 새 줄이라 바이어를 바꾸면 회사도 새 바이어의 기본 회사로 따라간다
      exporter: initExporterSet,
      no: false // No.를 직접 쳤는지(안 쳤으면 바이어·ETA를 바꿀 때 다음 번호로 따라 바뀐다)
    }
  }));
  const { form, touched } = st;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [similar, setSimilar] = useState(null); // 저장하기 전에 찾은 비슷한 줄
  const [allSpecs, setAllSpecs] = useState(false); // 스펙 더 보기
  const calc = useMemo(() => parseCalc(data.calc), [data.calc]);
  const [deleteArmedAt, setDeleteArmedAt] = useState(0);
  const [saveKey] = useState(newSaveKey); // 응답만 끊겨 다시 눌러도 줄이 두 번 생기지 않게
  const alive = useRef(true);
  const dirtyRef = useRef(false);

  const original = mode === 'edit' ? init : null;
  const dirty = ALL_FIELDS.some((f) => !same(norm(f, form[f]), norm(f, init[f])));
  dirtyRef.current = dirty && !saving;

  useEffect(() => {
    alive.current = true;
    const release = setLeaveGuard(() => !dirtyRef.current || window.confirm('저장하지 않고 나갈까요?'));
    return () => {
      alive.current = false;
      release();
    };
  }, []);

  if (mode !== 'new' && !src) {
    return (
      <div className="screen">
        <header className="page-head">
          <button type="button" className="icon-btn" aria-label="닫기" onClick={() => back('/')}><IconClose size={26} /></button>
          <div className="page-title"><h1>찾을 수 없어요</h1></div>
        </header>
        <div className="empty-box">이 줄이 지워졌거나 기간 밖이에요. 목록으로 돌아가 주세요.</div>
      </div>
    );
  }

  const buyerObj = data.buyers.find((b) => b.name === form.buyer);
  const currency = (buyerObj && buyerObj.currency) || 'USD';
  // 새 줄·복제에서 바이어를 비워 두면 바이어 미정(@미정)으로 저장한다(창구는 바이어 없는 줄을 받지 않는다.
  // 바이어 미정 칸에 모여 눈에 띈다). 미리 채우는 No.도 바이어 미정의 다음 번호. 고치기는 고른 그대로.
  const buyerToSave = mode === 'edit' ? form.buyer : form.buyer || TBD_BUYER;
  const specInDict = !!(form.fruit && form.specKo.trim() && specEnOf(data.specs, form.fruit, form.specKo));
  // 사전에 없어도 한글이 없는 스펙('4kg/450g')이나 사전 스펙을 '/'로 이은 스펙은 영어가 저절로 정해진다
  const specKnown = specInDict || !!(form.fruit && derivedSpecEn(data.specs, form.fruit, form.specKo));
  const containers = buyerToSave ? containersOf(data.rows, buyerToSave, data.today) : [];
  const etaYear = seasonYear(form.eta || data.today); // 번호 해 = ETA(없으면 오늘)의 시즌
  const sugg = suggestNo(data, buyerToSave, etaYear);
  // No. 판단(무엇을 보여 주고, 무엇을 보내고, 무슨 안내를 할지)은 lib/noPlan.js 한곳에서
  const noPlan = planNo({ mode, asNext, touched: touched.no, typed: form.no, src, buyer: buyerToSave, containers, sugg, etaYear,
    todayYear: seasonYear(data.today), rows: data.rows });
  const noVal = noPlan.value;
  // 번호 고르기 목록: 앞으로의 선적만(ETA 미정 포함), 고치기에서는 이 줄의 선적은 빼고
  const pickable = containers.filter((c) => c.upcoming &&
    !(mode === 'edit' && src && buyerToSave === src.buyer && String(c.no) === String(src.no) && c.noYear === noYearOf(src)));
  const costHint = form.fruit && form.specKo ? lastCost(data.rows, { fruit: form.fruit, specKo: form.specKo.trim() }, src && src.id) : {};
  // 본전 가격 안내(2026-12-26 사용자 요청): 지금 친 값으로 바로 계산해 보여 주기만 한다(칸에는 넣지 않는다)
  const live = {
    id: mode === 'edit' && src ? src.id : '', buyer: buyerToSave, fruit: form.fruit, ship: form.ship, specKo: form.specKo, origin: form.origin,
    qty: mode === 'edit' && src ? src.qty : '',
    no: src && !asNext ? src.no : null, noYear: src ? src.noYear : null,
    price: form.price, cost: form.cost, workCost: form.workCost
  };
  // 산지가와 바이어가가 둘 다 채워지면 안내하지 않는다(2026-12-31 사용자 요청)
  const guides = calc && needsGuide(live) ? { price: breakeven(calc, data, live, 'price'), cost: breakeven(calc, data, live, 'cost') } : {};
  const isPear = baseFruit(form.fruit) === '배';
  const isBerry = baseFruit(form.fruit) === '딸기';
  const workIn = workValues(form.workCost) === 'in';
  const buttons = specButtons(calc, form.fruit);
  const extra = allSpecs ? moreSpecs(calc, form.fruit, form.ship) : [];
  // 산지 칸 자동완성: 전에 쓴 산지 이름(많이 쓴 순)
  const origins = originsOf(data.rows).filter((o) => !isTbdOrigin(o));
  const originTbd = isTbdOrigin(form.origin);
  const etaBeforeLoad = form.eta && form.loadDate && form.eta < form.loadDate;
  // 지난 날짜 경고: 새 줄·복제는 언제나, 고치기는 ETA를 바꿨을 때만(원래 지난 줄은 조용히)
  const etaPast = form.eta && form.eta < data.today && (mode !== 'edit' || form.eta !== init.eta);

  /** 작업비가 산지가에 들어 있다는 표시: '12,000(포함)'처럼 작업비 칸에 적어 둔다(시트에서도 보이게) */
  function toggleWorkIn() {
    if (workIn) {
      const v = form.workCost.replace(/\(?[^\d,]*포함\)?/, '').trim();
      update({ workCost: v === '0' ? '' : v });
      return;
    }
    const [m] = matchSpec(calc, form.fruit, form.specKo);
    const base = m && m.rows.find((r) => r.work);
    update({ workCost: (form.workCost.trim() || (base ? moneyInput(base.work, 0) : '0')) + '(포함)' });
  }

  /** 칸 하나를 바꾸고, 거기에 따라 채워지는 칸(스펙 영어, 바이어가 직전 값, 회사)을 같이 바꾼다 */
  function update(patch, touch = []) {
    setSt((s) => {
      const t = { ...s.touched };
      touch.forEach((k) => { t[k] = true; });
      const next = { ...s.form, ...patch };
      if ('buyer' in patch && !t.exporter) next.exporter = defaultExporter(data, next.buyer);
      if ('eta' in patch && patch.eta) next.etaTbd = false;
      // No.는 직접 치지 않으면 화면에 그때그때의 다음 번호(또는 원래 번호)를 보여 줄 뿐 보내지 않는다(noPlan)
      const specChanged = 'fruit' in patch || 'specKo' in patch;
      if (specChanged) {
        // 사전에 있는 스펙으로 바뀌면 사전 영어를 쓴다(앞 스펙에 맞춰 친 영어가 다른 스펙의 사전을 덮지 않게).
        // 사전에 없는 스펙이면 직접 친 영어는 그대로 둔다.
        // 사전에 없는 스펙은 적은 그대로 영어(4kg/450g)를 넣되, 사람이 직접 친 영어는 지우지 않는다.
        const dictEn = specEnOf(data.specs, next.fruit, next.specKo);
        if (dictEn) {
          next.specEn = dictEn;
          t.specEn = false;
        } else if (!t.specEn) {
          next.specEn = derivedSpecEn(data.specs, next.fruit, next.specKo);
        }
      }
      if (mode !== 'edit' && !t.price && (specChanged || 'buyer' in patch)) {
        const p = lastPrice(data.rows, { buyer: next.buyer, fruit: next.fruit, specKo: next.specKo.trim() });
        // 직전 값이 '협의'처럼 못 읽는 글자면 넣지 않는다
        next.price = p === null || Number.isNaN(parseMoney(String(p))) ? '' : moneyInput(p, 2, 2);
      }
      // 복제한 줄의 사이즈를 바꾸면 산지가도 다르니 비운다(규칙 6: 직전 값은 안내 칩으로만)
      if (mode === 'dup' && !t.cost && specChanged &&
          (next.specKo.trim() !== src.specKo || next.fruit !== src.fruit)) {
        next.cost = '';
      }
      return { form: next, touched: t };
    });
    setError('');
  }

  // 고친 금액 칸만 확인한다(시트에 '협의'처럼 적혀 있던 칸을 안 건드렸으면 그대로 둔다)
  const badMoney = MONEY_FIELDS.some((f) => !same(norm(f, form[f]), norm(f, init[f])) && Number.isNaN(parseMoney(form[f])));

  function buildChanges() {
    const out = {};
    for (const f of [...PLAIN_FIELDS, ...MONEY_FIELDS]) {
      const v = f === 'buyer' && !original ? buyerToSave : norm(f, form[f]);
      if (original) {
        if (!same(v, norm(f, original[f]))) out[f] = v === null ? '' : v;
      } else {
        // 새 줄은 빈 칸도 ''로 보낸다(응답만 끊겨 다시 보낼 때 그사이 지운 칸도 시트에서 지워지게)
        out[f] = v === null ? '' : v;
      }
    }

    // 물량 확보: 바이어 미정 줄에만 적는다. 바이어를 정하면 창구가 비운다
    const st = isTbdBuyer(buyerToSave) ? form.status : '';
    if (original ? isTbdBuyer(buyerToSave) && st !== original.status : st) out.status = st;

    // 스펙 영어: 사람이 직접 고쳤거나 사전에 없는 스펙일 때만 보낸다.
    // 사전에서 자동으로 채운 값을 보내면, 그사이 시트 스펙 탭에서 고친 영어를 옛 값으로 되돌릴 수 있다.
    // 과일·스펙을 바꿨으면 영어가 같아도 보낸다(안 보내면 창구가 줄의 옛 영어를 지우고, 보내야 스펙 탭에도 더해진다)
    const en = norm('specEn', form.specEn);
    const specMoved = !!original && ('fruit' in out || 'specKo' in out);
    if (en && (touched.specEn || !specInDict) && (!original || specMoved || en !== norm('specEn', original.specEn))) {
      out.specEn = en;
    } else if (original && !en && !specInDict && norm('specEn', original.specEn)) {
      // 사전에 없는 스펙의 영어를 지웠으면 줄에서도 지운다(빈 칸이 있어도 저장, 2026-11-10)
      out.specEn = '';
    }

    // 회사: 바이어 기본 회사와 다를 때만 칸에 적는다(같으면 비워 두어 기본 회사를 따른다).
    // 고치기에서 회사 칸에 직접 적혀 있던 줄이면(열 때 기준) 바꿨을 때만 그대로 적는다.
    const exp = norm('exporter', form.exporter);
    const expDefault = defaultExporter(data, form.buyer);
    if (original && initExporterSet) {
      if (exp !== norm('exporter', original.exporter)) out.exporter = exp;
    } else if (original) {
      if (exp !== norm('exporter', original.exporter) && exp && exp !== expDefault) out.exporter = exp;
    } else if (exp && exp !== expDefault) {
      out.exporter = exp;
    }
    return out;
  }

  /** 비슷한 줄이 있는지: 새 줄과 다음 선적 복제, 그리고 고치기에서 바이어를 바꿨을 때. 번호를 골라 일부러 더하는 선적은 뺀다 */
  function findSimilar() {
    const moving = mode === 'edit' && form.buyer !== init.buyer;
    if (filled || !(mode === 'new' || asNext || moving)) return [];
    const m = noPlan.match;
    return similarRows(data.rows, { ...form, buyer: buyerToSave }, data.today, {
      skipId: mode === 'edit' && src ? src.id : '',
      skipShipment: m ? { buyer: buyerToSave, no: m.no, noYear: m.noYear } : null
    });
  }

  /** 그 줄 채우기: 방금 적은 값을 그 줄의 빈칸에 넣은 고치기 화면으로. 고치는 중이던 줄은 그 줄을 저장한 다음에 뺀다 */
  function fillInto(row) {
    const absorb = mode === 'edit' ? { id: src.id, label: [buyerLabel(src.buyer), src.no ? 'No. ' + src.no : '', '합친 줄 빼기'].filter(Boolean).join(' ') } : null;
    // 저절로 넣은 직전 바이어가는 사람이 적은 값이 아니니 넘기지 않는다
    setFill(row.id, { ...form, price: touched.price ? form.price : '' }, absorb);
    replace('/edit/' + encodeURIComponent(row.id));
  }

  async function save(anyway = false) {
    if (saving) return;
    if (badMoney) {
      setError('금액은 숫자나 17.3/17.8처럼 넣어 주세요.');
      return;
    }
    // 스펙 탭(사전)에 있는 영어는 그 스펙의 모든 줄이 쓰므로 여기서 지워도 그대로 보인다. 말없이 넘어가지 않게 알린다.
    if (specInDict && touched.specEn && !norm('specEn', form.specEn)) {
      setError('이 스펙의 영어는 스펙 탭에 있어서 여기서 비울 수 없어요. 바꾸려면 새 영어를 넣어 주세요.');
      return;
    }
    if (etaBeforeLoad && !window.confirm('ETA가 상차일보다 빨라요. 그래도 저장할까요?')) return;
    if (noVal === '0') {
      setError('No.는 1부터 써 주세요.');
      return;
    }
    if (noVal.includes('|') || noVal.length > 40) {
      setError('No.가 너무 길거나 쓸 수 없는 글자(|)가 있어요.');
      return;
    }
    if (!anyway) {
      const found = findSimilar();
      if (found.length) {
        setSimilar(found);
        return;
      }
    }
    setSimilar(null);
    const changes = buildChanges();
    // 출고리스트에서 들어온 줄을 고칠 것 없이 저장하면 '맞다'는 뜻이다: 확인필요만 뗀다
    if (mode === 'edit' && isUnverified(src.origin) && !Object.keys(changes).length) changes.origin = originName(src.origin);
    const item = { key: saveKey, changes };
    Object.assign(item, noPlan.payload);
    if (mode === 'edit') {
      item.id = src.id;
      if (!Object.keys(changes).length && !item.no && !(filled && filled.absorb)) {
        back(buyerPath(form.buyer));
        return;
      }
    }
    // 번호를 안 보낸 새 줄은 창구가 저장할 때 잠금 안에서 다음 번호를 붙인다(동시에 저장해도 겹치지 않게)
    // 화면은 기다리지 않고 바로 돌아간다. 목록에는 저장 중인 줄을 먼저 보여 준다(2026-10-30 사용자 요청: 저장 로딩이 너무 오래 걸려)
    const shownNo = item.join ? String(item.join.no) : noVal || String(sugg || '');
    const asNo = (v) => (v === '' || v === null || v === undefined ? null : isPlainNo(v) ? Number(v) : v);
    const money = (f) => {
      const v = norm(f, form[f]);
      return v === '' || v === null ? null : v;
    };
    const optimistic = mode === 'edit'
      ? { kind: 'edit', id: src.id, patch: optimisticPatch(changes, item) }
      : {
        kind: 'new',
        row: {
          id: 'tmp-' + saveKey, buyer: buyerToSave, no: asNo(shownNo),
          noAuto: !item.join && !item.no, // 보이는 번호는 미리 채운 값일 뿐(창구가 붙임): 달력 대 수에서 줄마다 1대
          noYear: item.join ? item.join.noYear : etaYear,
          fruit: form.fruit, ship: form.ship, specKo: form.specKo.trim(), specEn: norm('specEn', form.specEn),
          eta: form.etaTbd ? '' : form.eta, loadDate: form.loadDate,
          price: money('price'), cost: money('cost'), workCost: money('workCost'),
          origin: form.origin.trim(), exporter: form.exporter || defaultExporter(data, buyerToSave), status: changes.status || '', qty: '', memo: ''
        }
      };
    const label = [buyerLabel(buyerToSave), shownNo ? 'No. ' + shownNo : '', form.fruit, form.specKo.trim()].filter(Boolean).join(' ');
    setSaving(true);
    const ok = await onSave([item], { buyer: buyerToSave, eta: form.eta, fruit: form.fruit, optimistic, label, after: filled ? filled.absorb : null });
    if (!alive.current) {
      // 그사이 뒤로 가기로 화면을 떠났으면 이동하지 않는다. 실패만 알림으로 알린다(성공 알림은 App이 띄움).
      if (ok !== true && onSaveLost) onSaveLost(ok || '저장하지 못했어요.');
      return;
    }
    setSaving(false);
    const savedBuyer = mode === 'edit' ? form.buyer : buyerToSave;
    const movedBuyer = (mode === 'new' && savedBuyer !== (presetBuyer || '')) || (src && savedBuyer !== src.buyer);
    if (ok !== true) {
      setError(ok || '저장하지 못했어요.');
    } else if (movedBuyer) {
      replace(buyerPath(savedBuyer)); // 홈에서 +로 왔거나 바이어를 바꿨으면 그 바이어 스케줄로
    } else {
      back(buyerPath(savedBuyer));
    }
  }

  async function remove() {
    // 두 번 빠르게 눌러 확인 없이 지워지지 않게, 확인 버튼이 뜬 뒤 잠깐은 누름을 받지 않는다
    if (saving || Date.now() - deleteArmedAt < 600) return;
    // 목록으로 먼저 돌아가고 지운다(지우는 줄이 화면에서 먼저 빠져 이 화면에 '다른 사람이 지웠어요'가 뜨지 않게). 실패 알림은 App이 띄운다
    setSaving(true);
    const id = src.id;
    const label = [buyerLabel(src.buyer), src.no ? 'No. ' + src.no : '', src.fruit, src.specKo, '지우기'].filter(Boolean).join(' ');
    back(buyerPath(src.buyer));
    onRemove(id, label);
  }

  function close() {
    if (saving) return;
    if (dirty && !window.confirm('저장하지 않고 나갈까요?')) return;
    back(form.buyer ? buyerPath(form.buyer) : '/');
  }

  const title = mode === 'edit' ? '스케줄 고치기'
    : mode === 'dup' ? (asNext ? '다음 선적으로 복제' : '같은 컨테이너에 사이즈 추가') : '새 스케줄';
  const subtitle = mode === 'edit'
    ? (src.updatedBy ? `마지막 수정 ${src.updatedBy}${src.updatedAt ? ' · ' + fmtKoDateTime(src.updatedAt) : ''}` : '')
    : mode === 'dup' ? (asNext ? 'ETA와 산지가를 새로 넣어 주세요' : '스펙과 가격만 고쳐 주세요') : '';

  // No. 안내: 쓴 번호가 무엇을 하는지(noPlan). 바이어 미정은 저절로 붙는 번호 안내 대신 물량 확보 버튼(2026-12-31 사용자 요청)
  const tbdBuyer = isTbdBuyer(form.buyer);
  const noHint = tbdBuyer && !touched.no && !noPlan.payload.join ? '' : noPlan.hint;
  const held = tbdBuyer && form.status === HELD;
  // 바이어 미정(@미정)은 맨 앞에 "바이어 미정"으로(2026-10-30 사용자 요청). 바이어 탭에 없어도 고를 수 있다.
  const buyerOptions = [
    ...(form.buyer ? [] : [{ value: '', label: '바이어 고르기', disabled: true }]),
    { value: TBD_BUYER, label: '바이어 미정' },
    ...data.buyers.filter((b) => (!b.archived || b.name === form.buyer) && !isTbdBuyer(b.name)).map((b) => ({
      value: b.name, label: b.country ? `${b.name} · ${b.country}` : b.name
    }))
  ];
  if (form.buyer && !buyerOptions.some((o) => o.value === form.buyer)) {
    buyerOptions.unshift({ value: form.buyer, label: `${form.buyer} (바이어 탭에 없음)` });
  }
  const saveLabel = saving ? '저장 중…' : held ? '물량 확보로 저장' : isTbdBuyer(buyerToSave) ? '바이어 미정으로 저장'
    : form.buyer && form.buyer.length <= 8 ? `${form.buyer} 스케줄에 저장` : '저장';

  return (
    <div className="screen editor with-bottom">
      <header className="page-head">
        <button type="button" className="icon-btn" aria-label="닫기" onClick={close} disabled={saving}><IconClose size={26} /></button>
        <div className="page-title">
          <h1>{title}</h1>
          {subtitle && <div className="sub">{subtitle}</div>}
        </div>
      </header>

      <div className={'form' + (error ? ' has-error' : '')}>
        {rowGone && !saving && (
          <div className="warn-box" role="status">
            <IconAlert size={18} />
            <span>이 줄이 다른 사람에게 지워졌거나 목록에서 빠졌어요. 넣은 값은 그대로 있지만 저장은 안 될 수 있어요.</span>
          </div>
        )}
        {form.buyer && !buyerObj && !isTbdBuyer(form.buyer) && (
          <div className="warn-box" role="status">
            <IconAlert size={18} />
            <span>"{form.buyer}"는 바이어 탭에 없어요. 시트에서 이름이 바뀌었으면 바이어를 다시 골라 주세요.</span>
          </div>
        )}

        {filled && (
          <div className="fill-box" role="status">
            <p>{filled.absorb ? '이미 있던 줄이에요. 저장하면 하나로 합치고 아까 줄은 빼요.' : '이미 있던 줄이에요. 빈칸만 채워 뒀어요.'}</p>
            {filled.diff.filter((x) => String(form[x.field] ?? '').trim() !== x.value).map((x) => (
              <button key={x.field} type="button" className="hint-chip" onClick={() => update({ [x.field]: x.value }, [x.field])}>
                방금 적은 {FILL_NAMES[x.field]} {x.field === 'eta' || x.field === 'loadDate' ? fmtKo(x.value) : x.value} 넣기
              </button>
            ))}
          </div>
        )}

        <div className="row-2 buyer-no">
          <Field label="바이어">
            {/* 바이어 미정·물량 확보 줄에 바이어를 정할 때는 이름이나 나라로 찾는다(2026-12-31 사용자 요청) */}
            {mode === 'edit' && isTbdBuyer(init.buyer) ? (
              <BuyerPicker buyers={data.buyers} value={form.buyer} onPick={(v) => update({ buyer: v })}
                className={held ? 'held' : tbdBuyer ? 'tbd' : ''} />
            ) : (
              <SelectField value={form.buyer} onChange={(v) => update({ buyer: v })} options={buyerOptions} label="바이어"
                className={held ? 'held' : tbdBuyer ? 'tbd' : ''} />
            )}
          </Field>
          <Field label="No.">
            <TextField value={noPlan.shown} onChange={(v) => update({ no: v }, ['no'])} label="No. (인보이스 번호)"
              placeholder={noPlan.placeholder} list="no-list" autoCapitalize="characters"
              className="input num" />
            {/* 그 바이어의 기존 번호(같은 컨테이너에 더할 때) */}
            <datalist id="no-list">
              {pickable.map((c) => <option key={c.value} value={String(c.no)} label={c.label} />)}
            </datalist>
          </Field>
        </div>
        {noHint && <p className="hint">{noHint}</p>}
        {tbdBuyer && (
          <button type="button" className={'held-btn' + (held ? ' on' : '')} aria-pressed={held}
            onClick={() => update({ status: held ? '' : HELD })}>
            {held ? <MarkText>물량 확보</MarkText> : '물량 확보'}
          </button>
        )}

        <Field label="과일">
          <div className="chips">
            {data.fruits.map((f) => (
              <Chip key={f.fruitKo} on={form.fruit === f.fruitKo} onClick={() => update({ fruit: f.fruitKo })}>
                {f.fruitKo}
              </Chip>
            ))}
          </div>
        </Field>

        <Field label="운송">
          <Segmented options={SHIPS} value={form.ship} onChange={(v) => update({ ship: v })} label="운송" />
        </Field>

        <Field label="산지">
          {mode === 'edit' && isUnverified(src.origin) && (
            <p className="hint"><span className="unv-chip">산지 확인필요</span> 출고리스트에서 들어온 줄이에요. 저장하면 확인된 줄이 돼요.</p>
          )}
          {/* 산지 칸 바로 옆에 산지 미정 버튼(2026-10-30 사용자 요청 "산지칸 옆에 산지미정칸").
              누르면 산지 칸에 '미정'이 들어가고 목록에 빨간 꼬리표로 보인다 */}
          <div className="origin-row">
            <TextField value={originTbd ? '' : form.origin} onChange={(v) => update({ origin: v })}
              placeholder={originTbd ? '산지 미정' : '예: 나주'} label="산지" list="origin-list" disabled={originTbd}
              className={'input' + (originTbd ? ' tbd' : '')} />
            <Chip on={originTbd} onClick={() => update({ origin: originTbd ? '' : TBD_ORIGIN })}>산지 미정</Chip>
          </div>
          {/* 전에 쓴 산지 이름을 자동완성으로 */}
          <datalist id="origin-list">
            {origins.map((o) => <option key={o} value={o} />)}
          </datalist>
        </Field>

        <div className="row-2">
          <Field label="스펙" hint="직접 입력">
            <TextField value={form.specKo} onChange={(v) => update({ specKo: v })} placeholder="예: 15kg 18-24" label="스펙" />
          </Field>
          <Field label="영어" hint="JPG용">
            <TextField value={form.specEn} onChange={(v) => update({ specEn: v }, ['specEn'])}
              placeholder={form.specKo ? '예: 15kg, 18-24' : ''} label="스펙 영어"
              className={'input' + (specKnown && !touched.specEn ? ' soft' : '')} />
          </Field>
        </div>
        {/* 자주 쓰는 스펙은 눌러서 넣는다(2026-12-26). 둘 이상 누르면 '4kg/450g*9pack'처럼 이어지고, 직접 써도 된다 */}
        {buttons.length > 0 && (
          <div className="chips">
            {[...buttons, ...extra].map((b) => (
              <Chip key={b} on={hasSpec(form.specKo, b)} onClick={() => update({ specKo: toggleSpec(form.specKo, b) })}>{b}</Chip>
            ))}
            <button type="button" className="chip spec-more" aria-expanded={allSpecs} onClick={() => setAllSpecs(!allSpecs)}>
              {allSpecs ? '접기' : '스펙 더 보기'}
            </button>
          </div>
        )}
        {form.specKo.trim() && form.fruit && (
          <p className="hint">
            {specInDict ? '한 번 쓴 스펙은 영어가 자동으로 채워져요. 고치면 이 스펙 전체에 반영돼요.'
              : specKnown ? '적은 글자 그대로 영어로 나가요. 다르게 쓰려면 고쳐 주세요.'
                : '처음 쓰는 스펙이에요. 영어를 한 번만 넣어 주세요.'}
          </p>
        )}

        <div className="row-2">
          <Field label="상차일">
            <DateField value={form.loadDate} onChange={(v) => update({ loadDate: v })} label="상차일"
              placeholder="정해지면" clearable today={data.today} />
          </Field>
          <Field label="ETA">
            <DateField value={form.eta} onChange={(v) => update({ eta: v })} label="ETA" today={data.today}
              placeholder={form.etaTbd ? 'ETA 미정' : '날짜 고르기'} />
          </Field>
        </div>
        {mode === 'edit' && <MarkNotes src={src} form={form} />}
        <div className="eta-tbd">
          <Chip on={form.etaTbd}
            onClick={() => update(form.etaTbd ? { etaTbd: false } : { etaTbd: true, eta: '' })}>
            ETA 미정
          </Chip>
        </div>
        {etaPast && (
          <p className="warn"><IconAlert size={18} /> {form.eta < seasonStartIso(data.today)
            ? `ETA가 이번 시즌(${seasonLabel(data.today)}부터) 전이에요. 저장하면 앱 목록에는 안 보이고 시트에만 남아요. 해와 날짜를 확인해 주세요.`
            : 'ETA가 지난 날짜예요. 해와 날짜를 확인해 주세요.'}</p>
        )}
        {etaBeforeLoad && (
          <p className="warn"><IconAlert size={18} /> ETA가 상차일보다 빨라요. 날짜를 확인해 주세요.</p>
        )}

        {/* 산지담당 칸(산지가·작업비)과 바이어담당 칸(바이어가·상태)을 한 줄씩 묶었다. 누구나 다 고친다. */}
        <div className="row-2">
          <Field label="산지가" hint={isBerry ? 'kg당' : ''}>
            <MoneyField value={form.cost} onChange={(v) => update({ cost: v }, ['cost'])} symbol="₩" label="산지가" />
          </Field>
          <Field label="작업비" hint={workIn ? '산지가에 포함' : '참고'}>
            <MoneyField value={form.workCost} onChange={(v) => update({ workCost: v })} symbol="₩" label="작업비" />
          </Field>
        </div>
        {isPear && calc && (
          <div className="eta-tbd"><Chip on={workIn} onClick={toggleWorkIn}>작업비가 산지가에 포함</Chip></div>
        )}
        <Guide res={guides.cost} />
        {(hasValue(costHint.cost) && !form.cost) || (hasValue(costHint.workCost) && !form.workCost) ? (
          <div className="hint-chips">
            {hasValue(costHint.cost) && !form.cost && (
              <button type="button" className="hint-chip" onClick={() => update({ cost: moneyInput(costHint.cost, 0) }, ['cost'])}>
                직전 산지가 {fmtWon(costHint.cost)} 넣기
              </button>
            )}
            {hasValue(costHint.workCost) && !form.workCost && (
              <button type="button" className="hint-chip" onClick={() => update({ workCost: moneyInput(costHint.workCost, 0) })}>
                직전 작업비 {fmtWon(costHint.workCost)} 넣기
              </button>
            )}
          </div>
        ) : null}
        <Field label="바이어가" hint={mode === 'new' && !touched.price && form.price ? '직전 값' : ''}>
          <MoneyField value={form.price} onChange={(v) => update({ price: v }, ['price'])}
            symbol={currencySymbol(currency)} decimal label="바이어가" />
        </Field>
        <Guide res={guides.price} />

        {mode === 'edit' && (
          <div className="danger-zone">
            {deleteArmedAt ? (
              <div className="delete-confirm">
                <span>이 줄을 지울까요? 시트에는 삭제 표시만 남아요.</span>
                <div className="row-2">
                  <button type="button" className="btn-secondary" onClick={() => setDeleteArmedAt(0)} disabled={saving}>두기</button>
                  <button type="button" className="btn-danger" onClick={remove} disabled={saving}>
                    <IconTrash size={20} /> 지우기
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="link-btn danger" onClick={() => setDeleteArmedAt(Date.now())} disabled={saving}>
                <IconTrash size={18} /> 이 줄 지우기
              </button>
            )}
          </div>
        )}
      </div>

      {error && <p className="form-error floating" role="alert">{error}</p>}

      <div className="bottom-bar two">
        <button type="button" className="btn-secondary" onClick={close} disabled={saving}>취소</button>
        <button type="button" className="btn-primary" onClick={() => save()} disabled={saving}>{saveLabel}</button>
      </div>

      {similar && (
        <SimilarSheet rows={similar} moving={mode === 'edit'} onFill={fillInto} onAdd={() => save(true)} onClose={() => setSimilar(null)} />
      )}
    </div>
  );
}

/** 지금 확인 표시와 누가 언제 했는지. 날짜를 바꾸면 풀린다는 것도 알린다(누르는 곳은 바이어 화면의 날짜) */
function MarkNotes({ src, form }) {
  const lines = [];
  if (loadChecked(src)) {
    lines.push({ k: 'load', off: form.loadDate !== src.loadDate || form.eta !== src.eta, name: '상차일 확인', by: markBy(src.loadCheckBy) });
  }
  if (etaConfirmed(src)) {
    lines.push({ k: 'eta', off: form.eta !== src.eta || form.buyer !== src.buyer, name: '바이어 컨펌', by: markBy(src.etaConfirmBy) });
  }
  if (!lines.length) return null;
  return (
    <div className="mark-notes">
      {lines.map((l) => (
        <p key={l.k} className={l.k}>
          {l.off ? `저장하면 ${l.name}이 풀려요.` : <><MarkText>{l.name}</MarkText>{l.by && <span>{l.by}</span>}</>}
        </p>
      ))}
    </div>
  );
}

/** 본전 안내. 숫자를 낼 수 없으면 까닭을 작게 적는다(조용히 틀린 값을 보이지 않게) */
function Guide({ res }) {
  if (!res) return null;
  const g = guideText(res);
  if (g) return <div className="guide-wrap" role="status"><PriceGuide guide={g} /></div>;
  return res.reason ? <p className="hint">본전 계산: {res.reason}</p> : null;
}

function hasValue(n) {
  return n !== null && n !== undefined;
}

function defaultExporter(data, buyerName) {
  const b = data.buyers.find((x) => x.name === buyerName);
  return (b && b.exporter) || '';
}

/** 고치기에서 화면에 먼저 보여 줄 칸(저장이 끝나면 창구의 값으로 바뀐다) */
function optimisticPatch(changes, item) {
  const patch = {};
  for (const [f, v] of Object.entries(changes)) {
    patch[f] = MONEY_FIELDS.includes(f) && (v === '' || v === null) ? null : v;
  }
  if (item.no) patch.no = isPlainNo(item.no) ? Number(item.no) : item.no;
  if ('buyer' in changes && !isTbdBuyer(changes.buyer)) patch.status = '';
  if (!item.no && 'buyer' in changes) patch.no = null; // 새 바이어의 번호는 저장할 때 창구가 붙인다
  return patch;
}
