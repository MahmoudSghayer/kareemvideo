import type { CSSProperties } from "react";
import { A_PATH, A_X, CAP_HEIGHT, DOT, INK, K_PATH, K_X, MARK_WIDTH, ORANGE } from "./mark";

interface BrandMarkProps {
  /** Height of the letters in px; width follows the mark's proportions. */
  size?: number;
  glow?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function BrandMark({ size = 20, glow = false, className, style }: BrandMarkProps) {
  const unit = size / CAP_HEIGHT;
  const dot = DOT.r * 2 * unit;

  return (
    <span
      role="img"
      aria-label="Kareem Anis"
      className={className}
      // The mark is a logotype: it must not mirror inside RTL layouts.
      dir="ltr"
      style={{ position: "relative", display: "inline-block", lineHeight: 0, color: INK, ...style }}
    >
      {glow && (
        // A box-shadow behind the dot: CSS filters on SVG child elements are unreliable in Safari.
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            left: (DOT.cx - DOT.r) * unit,
            top: (CAP_HEIGHT - DOT.cy - DOT.r) * unit,
            width: dot,
            height: dot,
            borderRadius: "50%",
            boxShadow: `0 0 ${dot * 1.4}px ${ORANGE}`,
          }}
        />
      )}
      <svg
        aria-hidden="true"
        width={MARK_WIDTH * unit}
        height={size}
        viewBox={`0 0 ${MARK_WIDTH} ${CAP_HEIGHT}`}
        style={{ position: "relative", display: "block" }}
      >
        <g transform={`translate(0 ${CAP_HEIGHT}) scale(1 -1)`} fill="currentColor">
          <path transform={`translate(${K_X} 0)`} d={K_PATH} />
          <path transform={`translate(${A_X} 0)`} d={A_PATH} />
        </g>
        <circle cx={DOT.cx} cy={CAP_HEIGHT - DOT.cy} r={DOT.r} fill={ORANGE} />
      </svg>
    </span>
  );
}
