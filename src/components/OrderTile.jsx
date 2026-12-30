// 홈 바둑판 칸(2026-12-30 사용자 요청): 위에 국기 · 바이어 · (나라)와 예정 수, 가운데에 알림(날짜 바뀜, 미정, 빈칸),
// 아래에 이번 주와 다음 주 상차 대수(2026-12-31 사용자 요청으로 네 주에서 두 주로), 오더가 끊긴 칸은 주황 띠. 무엇을 보일지는 lib/orderFlow.js.
import { flagOf } from '../lib/flags.js';
import { nameSize } from '../lib/tileName.js';
import { fruitToneClass } from '../lib/fruitTone.js';
import { TileMove } from './DateMoves.jsx';
import TbdChip from './TbdChip.jsx';

const WEEK_LABELS = ['이번 주', '다음 주'];

export default function OrderTile({ card, i, onOpen }) {
  const { buyer, flow, move, tbdBuyer, tbdOrigin, count } = card;
  const size = nameSize(buyer.name, buyer.country); // 이름이 길면 세 줄까지 가서 가운데 자리가 좁다
  const alerts = tbdBuyer > 0 || tbdOrigin > 0;
  const cls = ['tile', 'otile', 'is-' + flow.state, move && 'has-move', move && move.lines.length > 1 && 'tight', move && alerts && 'packed'];
  return (
    <button type="button" className={cls.filter(Boolean).join(' ')} style={{ '--i': i }} onClick={onOpen}>
      <div className="tile-top">
        <div className={['tile-name', size].filter(Boolean).join(' ')}>
          {flagOf(buyer.country)} {buyer.name}{buyer.country && <> <span className="tile-in">({buyer.country})</span></>}
        </div>
        <span className={'tile-count' + (count ? '' : ' none')}>
          <span className="num">{count}</span>
          <span>예정</span>
        </span>
      </div>
      <div className="tile-mid">
        {alerts && (
          <div className="tile-alerts">
            {tbdBuyer > 0 && <TbdChip>바이어 미정 {tbdBuyer}건</TbdChip>}
            {tbdOrigin > 0 && <TbdChip>산지 미정 {tbdOrigin}건</TbdChip>}
          </div>
        )}
        {move && <TileMove move={move} />}
        {/* 자리가 하나라 날짜 바뀜이 먼저고, 없을 때만 곧 실을 선적의 빈칸 */}
        {!move && !alerts && flow.blank && (
          <div className="tile-blank">
            {flow.blank.name} <span className="nb">{flow.blank.text}</span>
            {flow.blank.more > 0 && <> <span className="nb">외 {flow.blank.more}건</span></>}
          </div>
        )}
        {!alerts && flow.state === 'ok' && flow.text && !(move && move.lines.length > 1) && <div className="tile-usual">{flow.text}</div>}
        {/* 주황 칸의 빈 곳: 무엇을 얼마마다 싣던 바이어인지 */}
        {!move && !alerts && !flow.blank && flow.state === 'ask' && (
          <div className="tile-usual">
            <div className="tile-fruits">{flow.fruits.map((f, n) => <span key={f}>{n > 0 && '·'}<span className={fruitToneClass(f).trim()}>{f}</span></span>)}</div>
            {flow.gap && !size && <div>보통 {flow.gap}일마다</div>}
          </div>
        )}
      </div>
      {flow.state !== 'rest' && (
        <div className="weeks" role="img" aria-label={'주마다 상차: ' + flow.weeks.map((w, n) => `${WEEK_LABELS[n]} ${w.count}대`).join(', ')}>
          {flow.weeks.map((w, n) => (
            <span key={w.from} className={'wk' + (w.count ? ' on' : '')}>
              <span className="wk-label">{WEEK_LABELS[n]}</span>
              <span className="wk-num num">{w.count}</span>
            </span>
          ))}
        </div>
      )}
      {flow.state !== 'ok' && <div className="tile-state">{flow.text}</div>}
    </button>
  );
}
