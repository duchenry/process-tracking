import type { CSSProperties } from "react";
import { DAILY_TARGET_CENTS, formatUsd, getProgress } from "../lib/sessions";

const percentFormat = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1,
});

export default function ProgressTube({ totalCents }: { totalCents: number }) {
  const { percent } = getProgress(totalCents);
  const label = percentFormat.format(percent / 100);
  const style: CSSProperties & { "--water-level": string } = {
    "--water-level": `${percent}%`,
  };

  return (
    <div
      className="glass-tube"
      style={style}
      data-empty={percent === 0 ? "" : undefined}
      data-loss={totalCents < 0 ? "" : undefined}
      role="progressbar"
      aria-label="Tiến độ mục tiêu ngày"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${label}, ${formatUsd(totalCents, true)} trên mục tiêu ${formatUsd(DAILY_TARGET_CENTS)}`}
    >
      <div className="glass-tube-shell" aria-hidden="true">
        <div className="glass-tube-water">
          <div className="glass-tube-bubbles" />
          <div className="glass-tube-wave" />
        </div>
      </div>
      <div className="glass-tube-base" aria-hidden="true" />
      <div className="glass-tube-scale" aria-hidden="true">
        <span className="glass-tube-label">{label}</span>
      </div>
    </div>
  );
}