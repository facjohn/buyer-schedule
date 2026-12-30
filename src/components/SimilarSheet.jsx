// 저장하기 전에 비슷한 줄이 이미 있으면 먼저 보여 준다(2026-12-31 사용자 요청: 같은 선적이 두 줄로 적히지 않게).
import { fmtKo } from '../lib/dates.js';
import { isUnverified } from '../lib/marks.js';
import { shortNo } from '../lib/schedule.js';
import { isTbdBuyer } from '../lib/undecided.js';
import { MarkChips, OriginChips, TbdBuyerChip } from './Marks.jsx';

/**
 * moving: 고치기에서 바이어를 바꾸는 중(물량 확보 줄에 바이어 정하기 포함)
 * onFill(row): 그 줄 채우기 / 그 줄에 합치기, onAdd(): 따로 저장, onClose(): 돌아가서 고치기
 */
export default function SimilarSheet({ rows, moving, onFill, onAdd, onClose }) {
  const auto = moving && rows.every((r) => isUnverified(r.origin));
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet similar" role="dialog" aria-modal="true" aria-label="이미 있어요" onClick={(e) => e.stopPropagation()}>
        <h2 className="similar-title">이미 있어요</h2>
        <p className="similar-sub">
          {auto ? '출고리스트에서 들어온 같은 선적 같아요. 저장하면 다음 출고리스트 확인 때 이 줄만 남기고, 날짜가 많이 다르면 먼저 여쭤봐요.'
            : '날짜가 비슷한 줄이 있어요. 같은 선적이면 그 줄에 적어 주세요.'}
        </p>
        <div className="similar-list">
          {rows.slice(0, 3).map((r) => (
            <div key={r.id} className="similar-card">
              <div className="similar-top">
                {isTbdBuyer(r.buyer) ? <TbdBuyerChip row={r} /> : <strong>{r.buyer}</strong>}
                {shortNo(r.no) && <strong className="num">No.{shortNo(r.no)}</strong>}
                <span>{r.fruit}</span>
                {r.ship && <span className="ship-chip">{r.ship}</span>}
                {r.specKo && <span>{r.specKo}</span>}
                <OriginChips origin={r.origin} />
                <MarkChips row={r} />
              </div>
              <div className="num">상차 {fmtKo(r.loadDate) || '미정'} · ETA {fmtKo(r.eta) || '미정'}</div>
              <div className="similar-by">
                {isUnverified(r.origin) ? '출고리스트에서 들어온 줄이에요' : r.updatedBy ? `마지막으로 고친 사람 ${r.updatedBy}` : ''}
              </div>
              {!auto && !r.pending && (
                <button type="button" className="btn-secondary" onClick={() => onFill(r)}>{moving ? '그 줄에 합치기' : '그 줄 채우기'}</button>
              )}
            </div>
          ))}
        </div>
        <button type="button" className={auto ? 'btn-primary' : 'btn-secondary'} onClick={onAdd}>
          {auto ? '저장' : moving ? '다른 선적이에요. 그대로 저장' : '다른 선적이에요. 따로 추가'}
        </button>
        <button type="button" className="sheet-btn cancel" onClick={onClose}>돌아가서 고치기</button>
      </div>
    </div>
  );
}
