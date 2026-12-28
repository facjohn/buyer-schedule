// 날짜 바뀜 표시: 노란 바탕 까만 글자(2026-12-26 사용자 요청). 무엇을 보일지는 lib/dateMoves.js.
import { fmtKo } from '../lib/dates.js';

/** '→' 뒤에서만 줄이 바뀌게 */
function Dates({ dates }) {
  return <><span className="nb">{dates[0]}→</span><wbr /><span className="nb">{dates[1]}</span></>;
}

/** 홈 바둑판 칸 가운데 */
export function TileMove({ move }) {
  return (
    <div className="tile-move">
      <div className="tile-move-title"><span className="nb">{move.title}</span>{move.more > 0 && <> <span className="nb">외 {move.more}건</span></>}</div>
      {move.lines.map((l) => (
        <div key={l.label} className="tile-move-dates num">{l.label && l.label + ' '}<Dates dates={l.dates} /></div>
      ))}
    </div>
  );
}

/** 바이어 화면 맨 위: 바뀐 것 모두 */
export default function MoveList({ ships }) {
  if (!ships.length) return null;
  return (
    <div className="move-list">
      {ships.map((s) => s.moves.map((m) => (
        <div key={s.key + m.key} className="num">
          <b>{[s.name, ...s.fruits].filter((x, i, a) => a.indexOf(x) === i).join(' ')}</b> {m.label} 바뀜: <Dates dates={[fmtKo(m.from), fmtKo(m.to)]} />
        </div>
      )))}
    </div>
  );
}
