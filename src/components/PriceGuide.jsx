// 본전 가격 안내: 까만 바탕 흰 글자(2026-12-26 사용자 요청). 보여 주기만 하고 칸에는 넣지 않는다. JPG에는 쓰지 않는다.
export default function PriceGuide({ guide }) {
  const many = guide.lines.length > 1 || guide.lines[0].label;
  return (
    <div className="guide">
      <div className="guide-main">
        <span className="guide-title">{guide.title}</span>
        {!many && <span className="guide-value num">{guide.lines[0].text}</span>}
      </div>
      {many && guide.lines.map((l) => (
        <div className="guide-main" key={l.label}>
          <span className="guide-place">{l.label}</span>
          <span className="guide-value num">{l.text}</span>
        </div>
      ))}
      {guide.small && <div className="guide-small">{guide.small}</div>}
    </div>
  );
}

/** 화면 읽어 주기용 한 줄 */
export function guideLabel(guide) {
  return guide.title + ' ' + guide.lines.map((l) => (l.label ? l.label + ' ' : '') + l.text).join(', ');
}
