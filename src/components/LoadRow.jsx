// 홈 '상차일로 보기'·'달력으로 보기'의 한 줄(바이어 · No. · 과일 · 운송 · 스펙 · 산지). 누르면 그 줄 고치기.
// eta: 상차일로 보기에서 같은 날 줄의 ETA가 서로 다를 때만 줄 끝에 "(ETA 1월 8일)"(2026-12-26 사용자 요청)
// 바이어 칩은 모두 같은 색(2026-10-20 사용자 요청: 바이어마다 색이 다르면 헷갈림)
import { fmtKo, fmtKoShort } from '../lib/dates.js';
import { shortNo } from '../lib/schedule.js';
import { navigate } from '../router.js';
import { fruitToneClass } from '../lib/fruitTone.js';
import { isTbdBuyer, isTbdRow } from '../lib/undecided.js';
import { allChecked, isHeld } from '../lib/marks.js';
import { MarkChips, OriginChips, TbdBuyerChip } from './Marks.jsx';

export default function LoadRow({ r, eta, today }) {
  const no = shortNo(r.no);
  return (
    <button type="button" className={'lrow' + (isTbdRow(r) && !isHeld(r) ? ' tbd' : allChecked(r) ? ' checked' : '') + (r.pending ? ' pending' : '')}
      disabled={!!r.pending}
      aria-label={`${r.buyer} No. ${r.no || ''} ${r.fruit} ${r.specKo} 상차 ${fmtKo(r.loadDate) || '미정'}${eta ? ' ETA ' + fmtKo(eta) : ''}`}
      onClick={() => navigate('/edit/' + encodeURIComponent(r.id))}>
      {isTbdBuyer(r.buyer) ? <TbdBuyerChip row={r} /> : <span className="lrow-buyer">{r.buyer}</span>}
      {no && <span className="lrow-no num">No.{no}</span>}
      <span className={'lrow-fruit' + fruitToneClass(r.fruit)}>{r.fruit || '과일 없음'}</span>
      {r.pending && <span className="pending-tag">저장 중</span>}
      {r.ship && <span className="ship-chip">{r.ship}</span>}
      {r.specKo && <span className="lrow-spec">{r.specKo}</span>}
      <OriginChips origin={r.origin} />
      <MarkChips row={r} today={today} />
      {eta && <span className="lrow-eta num">(ETA {fmtKoShort(eta)})</span>}
    </button>
  );
}
