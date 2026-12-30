// 바이어 찾아서 고르기(2026-12-31 사용자 요청 "바이어를 찾아가지고 바이어를 선택을 하면"). 바이어 미정·물량 확보 줄에 바이어를 정할 때 쓴다.
// 이름, 영어 이름, 나라로 찾는다. 자판이 올라와도 목록이 가려지지 않게 화면 위쪽에 띄운다.
import { useEffect, useMemo, useState } from 'react';
import { flagOf } from '../lib/flags.js';
import { findBuyers } from '../lib/buyerSearch.js';
import { TBD_BUYER } from '../lib/undecided.js';
import { IconClose, IconSearch } from './icons.jsx';

export default function BuyerPicker({ buyers, value, onPick, className = '' }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = useMemo(() => findBuyers(buyers, q), [buyers, q]);
  const tbd = value === TBD_BUYER;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const pick = (name) => {
    setOpen(false);
    onPick(name);
  };
  return (
    <>
      <button type="button" className={'input picker-btn' + (className ? ' ' + className : '')} aria-haspopup="dialog"
        aria-label={`바이어 ${tbd ? '미정, 눌러서 찾기' : value}`} onClick={() => { setQ(''); setOpen(true); }}>
        <span>{tbd ? '바이어 찾기' : value}</span>
        <IconSearch size={20} />
      </button>
      {open && (
        <div className="sheet-backdrop picker-back" onClick={() => setOpen(false)}>
          <div className="picker" role="dialog" aria-modal="true" aria-label="바이어 찾기" onClick={(e) => e.stopPropagation()}>
            <div className="picker-head">
              <input className="input" value={q} autoFocus autoComplete="off" placeholder="이름이나 나라로 찾기" aria-label="이름이나 나라로 찾기"
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && list.length === 1) { e.preventDefault(); pick(list[0].name); } }} />
              <button type="button" className="icon-btn" aria-label="닫기" onClick={() => setOpen(false)}><IconClose size={24} /></button>
            </div>
            <div className="picker-list">
              {list.map((b) => (
                <button key={b.name} type="button" className={'picker-item' + (b.name === value ? ' on' : '')} onClick={() => pick(b.name)}>
                  <span className="picker-flag" aria-hidden="true">{flagOf(b.country)}</span>
                  <span className="picker-name">{b.name}</span>
                  {b.country && <span className="picker-country">{b.country}</span>}
                </button>
              ))}
              {!list.length && <p className="hint">찾는 바이어가 없어요. 홈에서 바이어를 먼저 추가해 주세요.</p>}
              {!tbd && <button type="button" className="picker-item" onClick={() => pick(TBD_BUYER)}><span className="picker-flag" /><span className="picker-name">바이어 미정</span></button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
