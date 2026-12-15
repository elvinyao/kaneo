type Props = {
  kind: "frame" | "item" | "kid";
  id: string;
  x: number;
  width: number;
  y: number;
  height: number;
};

const SIZE = 7;
// Narrower than this, the handles sit outside the bar so it can still be
// grabbed in the middle.
const SHORT = 28;

// Grips at both ends of the selected bar (or of a Sprint) to change its dates.
export function Handles({ kind, id, x, width, y, height }: Props) {
  const outside = width < SHORT;
  const at = {
    start: outside ? x - SIZE - 1 : x - SIZE / 2,
    end: outside ? x + width + 1 : x + width - SIZE / 2,
  };
  return (
    <>
      {(["start", "end"] as const).map((mode) => (
        <rect
          key={mode}
          className="ksg-handle"
          data-hit="handle"
          data-kind={kind}
          data-id={id}
          data-mode={mode}
          x={at[mode]}
          y={y + 2}
          width={SIZE}
          height={Math.max(height - 4, 10)}
          rx={2}
        />
      ))}
    </>
  );
}
