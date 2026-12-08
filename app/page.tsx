"use client";

import { useRef, useState, type FormEvent } from "react";
import DayHistory from "./components/day-history";
import ProgressTube from "./components/progress-tube";
import {
  DAILY_TARGET_CENTS,
  createSession,
  formatDay,
  formatUsd,
  getDailySummaries,
  getDayKey,
  getProgress,
  parseAmountCents,
  type Session,
} from "./lib/sessions";
import styles from "./page.module.css";

const PREVIEW_DAY = "2026-12-08";
const QUICK_AMOUNTS = ["+5", "+10", "+25", "-10"] as const;

const previewEntries: [day: string, time: string, cents: number][] = [
  [PREVIEW_DAY, "15:10", 1250],
  [PREVIEW_DAY, "12:30", -500],
  [PREVIEW_DAY, "10:15", 1400],
  ["2026-12-07", "17:45", 1500],
  ["2026-12-06", "18:20", -1200],
  ["2026-12-05", "14:30", 3200],
  ["2026-12-04", "16:05", 800],
];

const previewSessions: Session[] = previewEntries.map(([day, time, amountCents], index) => ({
  id: `preview-${index}`,
  day,
  amountCents,
  createdAt: new Date(`${day}T${time}:00+07:00`).toISOString(),
}));

const percentFormat = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1,
});

function createPreviewSession(amountCents: number) {
  const now = new Date();
  const todayStart = Date.parse(`${getDayKey(now)}T00:00:00+07:00`);
  const previewStart = Date.parse(`${PREVIEW_DAY}T00:00:00+07:00`);
  return createSession(amountCents, new Date(previewStart + (now.getTime() - todayStart)));
}

export default function HomePage() {
  const [sessions, setSessions] = useState(previewSessions);
  const [selectedDay, setSelectedDay] = useState(PREVIEW_DAY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const amountInput = useRef<HTMLInputElement>(null);

  const days = getDailySummaries(sessions);
  const selectedSummary = days.find(({ day }) => day === selectedDay);
  const total = selectedSummary?.totalCents ?? 0;
  const sessionCount = selectedSummary?.sessions.length ?? 0;
  const { percent, remainingCents, exceededCents } = getProgress(total);
  const target = formatUsd(DAILY_TARGET_CENTS);
  const status = total >= DAILY_TARGET_CENTS ? "Đã đạt mục tiêu"
    : sessionCount === 0 ? "Chưa có phiên" : "Đang theo dõi";
  const caption = exceededCents > 0 ? `Vượt ${formatUsd(exceededCents)}`
    : remainingCents > 0 ? `Còn ${formatUsd(remainingCents)}` : "Đã đạt mục tiêu";
  const formTitle = editingId !== null ? "Sửa phiên"
    : selectedDay === PREVIEW_DAY ? "Thêm phiên" : "Thêm phiên hôm nay";

  function changeAmount(value: string) {
    setAmount(value);
    setError("");
  }

  function resetEditor() {
    setEditingId(null);
    changeAmount("");
  }

  function submitSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = parseAmountCents(amount);

    if (cents === null) {
      setError("Nhập số tiền hợp lệ, ví dụ +12.50 hoặc -10.");
      amountInput.current?.focus();
      return;
    }

    if (editingId === null) {
      const session = createPreviewSession(cents);
      setSessions((current) => [...current, session]);
      setSelectedDay(PREVIEW_DAY);
    } else {
      setSessions((current) => current.map((session) =>
        session.id === editingId ? { ...session, amountCents: cents } : session,
      ));
    }

    resetEditor();
    amountInput.current?.focus();
  }

  return (
    <main className={`dashboard ${styles.dashboardStyles}`}>
      <section className="goal-main" aria-label="Mục tiêu ngày">
        <div className="goal-hero">
          <div className="goal-summary">
            <header>
              <p className="goal-preview-label">Dữ liệu mẫu</p>
              <h1>
                <time dateTime={selectedDay}>
                  {selectedDay === PREVIEW_DAY ? "Hôm nay" : formatDay(selectedDay)}
                </time>
              </h1>
            </header>

            <div className="goal-reading" aria-live="polite" aria-atomic="true">
              <p className="goal-total" data-loss={total < 0 ? "" : undefined}>
                {formatUsd(total, true)}
              </p>
              <p className="goal-target" aria-label={`Mục tiêu ${target}`}>/ {target}</p>
              <div className="goal-progress">
                <span className="goal-percentage">{percentFormat.format(percent / 100)}</span>
                <span>{caption}</span>
              </div>
            </div>

            <dl className="goal-stats">
              <div><dt>Số phiên</dt><dd>{sessionCount}</dd></div>
              <div><dt>Trạng thái</dt><dd>{status}</dd></div>
              <div><dt>Mục tiêu ngày</dt><dd>{target}</dd></div>
            </dl>
          </div>

          <ProgressTube totalCents={total} />
        </div>

        <form className="goal-form" onSubmit={submitSession} aria-labelledby="session-heading">
          <h2 id="session-heading">
            <span className="goal-form-icon" aria-hidden="true">{editingId === null ? "+" : "↺"}</span>
            {formTitle}
          </h2>

          <div className="goal-entry">
            <label className="goal-input-wrap">
              <span className="goal-input-unit" aria-hidden="true">$</span>
              <input
                ref={amountInput}
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="12.00"
                aria-label="Số tiền (USD)"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "session-error" : undefined}
                value={amount}
                onChange={(event) => changeAmount(event.target.value)}
              />
            </label>

            <div className="goal-presets" role="group" aria-label="Nhập nhanh số tiền">
              {QUICK_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-selected={amount === preset ? "" : undefined}
                  onClick={() => {
                    changeAmount(preset);
                    amountInput.current?.focus();
                  }}
                >
                  {preset.replace("-", "−")}
                </button>
              ))}
            </div>

            <button className="goal-submit" type="submit" aria-label="Lưu phiên" title="Lưu phiên">
              <span aria-hidden="true" />
            </button>
          </div>

          {editingId !== null && (
            <button type="button" className="goal-cancel" onClick={resetEditor}>Hủy sửa</button>
          )}
          {error && <p id="session-error" className="goal-error" role="alert">{error}</p>}
        </form>
      </section>

      <DayHistory
        days={days}
        today={PREVIEW_DAY}
        selectedDay={selectedDay}
        onSelectDay={(day) => {
          if (day !== selectedDay) resetEditor();
          setSelectedDay(day);
        }}
        onEditSession={(session) => {
          setEditingId(session.id);
          changeAmount((session.amountCents / 100).toFixed(2));
          amountInput.current?.focus();
        }}
        onDeleteSession={(id) => {
          setSessions((current) => current.filter((session) => session.id !== id));
          if (id === editingId) resetEditor();
        }}
      />
    </main>
  );
}