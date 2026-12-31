// 확인 표시(바이어 컨펌 · 확인), 확인필요·물량 확보 꼬리표. 색만으로 구분하지 않게 글자와 ✓를 늘 같이 쓴다. JPG에는 쓰지 않는다.
import { useRef } from 'react';
import { NEED_ETA, allChecked, etaConfirmed, isHeld, isUnverified, loadChecked, needLoadText, needsEta, needsLoad, originName } from '../lib/marks.js';
import { isTbdOrigin } from '../lib/undecided.js';
import { IconCheck } from './icons.jsx';
import TbdChip from './TbdChip.jsx';

const MOVE = 10; // 이만큼 넘게 움직였으면 스크롤로 본다
const HOLD_MS = 450; // 이보다 오래 누르면 표시하지 않는다(0.5초부터는 줄 메뉴)
const SCROLL_MS = 200; // 화면이 막 스크롤됐으면 표시하지 않는다

let lastScroll = 0;
if (typeof window !== 'undefined') window.addEventListener('scroll', () => { lastScroll = Date.now(); }, { passive: true });

/** 날짜 버튼. 줄 누르기(고치기)로는 전해지지 않고, 길게 누르면 줄 메뉴가 그대로 뜬다 */
export function DateMark({ kind, on, text, need, label, onPress, children }) {
  const start = useRef(null);
  return (
    <button type="button" className={`dmark ${kind}${on ? ' on' : need ? ' need' : ''}`} aria-pressed={on} aria-label={label}
      onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY, at: Date.now(), moved: Date.now() - lastScroll < SCROLL_MS }; }}
      onPointerMove={(e) => {
        const s = start.current;
        if (s && (Math.abs(e.clientX - s.x) > MOVE || Math.abs(e.clientY - s.y) > MOVE)) s.moved = true;
      }}
      onPointerCancel={() => { if (start.current) start.current.moved = true; }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }}
      onClick={(e) => {
        e.stopPropagation();
        const s = start.current;
        start.current = null;
        // 키보드·화면 읽기 기능으로 누른 것은 detail이 0
        if (e.detail > 0 && s && (s.moved || Date.now() - s.at > HOLD_MS || lastScroll > s.at)) return;
        onPress();
      }}>
      {children}
      {on ? <MarkText>{text}</MarkText> : need && <span className="need-text">{need}</span>}
    </button>
  );
}

export function MarkText({ children }) {
  return <span className="mark-text"><IconCheck size={12} strokeWidth={3} />{children}</span>;
}

/** 줄 하나의 표시를 작게(상차일로 보기·달력). 둘 다면 "다 확인됨" 하나로. today를 주면 아직 확인이 안 된 것도 */
export function MarkChips({ row, only, today }) {
  if (allChecked(row)) return <span className="mark-chip all"><MarkText>다 확인됨</MarkText></span>;
  if (only === 'all') return null;
  return (
    <>
      {etaConfirmed(row) && <span className="mark-chip eta"><MarkText>바이어 컨펌</MarkText></span>}
      {loadChecked(row) && <span className="mark-chip load"><MarkText>확인</MarkText></span>}
      {needsLoad(row, today) && <span className="need-chip">{needLoadText(row)}</span>}
      {needsEta(row, today) && <span className="need-chip">{NEED_ETA}</span>}
    </>
  );
}

/** 산지 칩과 작은 확인필요 칩 */
export function OriginChips({ origin }) {
  if (isTbdOrigin(origin)) return <TbdChip>산지 미정</TbdChip>;
  const name = originName(origin);
  return (
    <>
      {name && <span className="origin-chip">{name}</span>}
      {isUnverified(origin) && <span className="unv-chip">산지 확인필요</span>}
    </>
  );
}

/** 바이어 미정 줄의 꼬리표: 물량을 잡아 둔 줄은 차분한 "물량 확보", 아니면 빨간 "바이어 미정" */
export function TbdBuyerChip({ row }) {
  return isHeld(row) ? <span className="held-chip">물량 확보</span> : <TbdChip>바이어 미정</TbdChip>;
}
