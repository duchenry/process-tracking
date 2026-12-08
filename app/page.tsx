"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import DayHistory from "./components/day-history";
import ProgressTube from "./components/progress-tube";
import {
  DAILY_TARGET_CENTS,
  formatDay,
  formatUsd,
  getDailySummaries,
  getDayKey,
  getProgress,
  parseAmountCents,
  type Session,
} from "./lib/sessions";
import styles from "./page.module.css";

const QUICK_AMOUNTS = ["+5", "+10", "+25", "-10"] as const;
const API_PATH = "/api/sessions";
const CONNECTION_ERROR = "Không thể kết nối để tải hoặc lưu phiên. Hãy thử lại.";

const percentFormat = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1,
});

function subscribeToDay(onChange: () => void) {
  const timer = window.setInterval(onChange, 1000);
  window.addEventListener("focus", onChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", onChange);
  };
}

function getServerDay() {
  return "";
}

async function requestSessions(path = "", init: RequestInit = {}) {
  const response = await fetch(API_PATH + path, { ...init, cache: "no-store" });

  if (response.ok) return response;

  const payload = await response.json().catch(() => null) as { error?: string } | null;
  if (
    init.method === "DELETE" &&
    response.status === 404 &&
    payload?.error === "Không tìm thấy phiên cần xóa."
  ) {
    return response;
  }

  throw new Error(payload?.error || CONNECTION_ERROR);
}

function messageFor(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message
    : CONNECTION_ERROR;
}

export default function HomePage() {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [viewedDay, setViewedDay] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const amountInput = useRef<HTMLInputElement>(null);
  const draftId = useRef<string | null>(null);
  const activeRead = useRef<AbortController | null>(null);
  const writePending = useRef(false);
  const today = useSyncExternalStore(subscribeToDay, getDayKey, getServerDay);

  const refreshSessions = useCallback(async () => {
    if (writePending.current) return;

    activeRead.current?.abort();
    const controller = new AbortController();
    activeRead.current = controller;

    try {
      const response = await requestSessions("", { signal: controller.signal });
      const data = await response.json() as { sessions: Session[] };
      if (!Array.isArray(data.sessions)) throw new Error(CONNECTION_ERROR);

      if (!controller.signal.aborted) {
        setSessions(data.sessions);
        setLoadError("");
      }
    } catch (cause) {
      if (!controller.signal.aborted) setLoadError(messageFor(cause));
    } finally {
      if (activeRead.current === controller) activeRead.current = null;
    }
  }, []);

  useEffect(() => {
    const onFocus = () => void refreshSessions();
    onFocus();
    window.addEventListener("focus", onFocus);

    return () => {
      activeRead.current?.abort();
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshSessions]);

  const days = getDailySummaries(sessions ?? []);
  const selectedDay = viewedDay && days.some(({ day }) => day === viewedDay) ? viewedDay : today;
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
    : selectedDay === today ? "Thêm phiên" : "Thêm phiên hôm nay";

  function changeAmount(value: string) {
    setAmount(value);
    setError("");
  }

  function resetEditor() {
    draftId.current = null;
    setEditingId(null);
    changeAmount("");
  }

  async function runMutation(action: () => Promise<void>) {
    if (writePending.current || sessions === null) return;

    writePending.current = true;
    activeRead.current?.abort();
    setBusy(true);
    setError("");

    try {
      await action();
      setLoadError("");
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      writePending.current = false;
      setBusy(false);
    }
  }

  function submitSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = parseAmountCents(amount);

    if (cents === null) {
      setError("Nhập số tiền hợp lệ, ví dụ +12.50 hoặc -10.");
      amountInput.current?.focus();
      return;
    }

    void runMutation(async () => {
      // Giữ ID của phiên mới khi gửi lại sau lỗi mạng.
      const id = editingId ?? (draftId.current ??= crypto.randomUUID());
      const response = await requestSessions("", {
        method: editingId === null ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, amountCents: cents }),
      });
      const { session } = await response.json() as { session: Session };

      setSessions((current) => [
        ...(current ?? []).filter((item) => item.id !== session.id),
        session,
      ]);
      if (editingId === null) {
        setViewedDay(session.day === getDayKey() ? null : session.day);
      }

      if (session.amountCents !== cents) {
        draftId.current = null;
        setEditingId(session.id);
        setError("Phiên này đã được lưu trước đó. Bấm lưu lần nữa để cập nhật số tiền đang nhập.");
        amountInput.current?.focus();
        return;
      }

      resetEditor();
      amountInput.current?.focus();
    });
  }

  if (!today || sessions === null) {
    return (
      <main className={`dashboard ${styles.dashboardStyles}`}>
        <section className="goal-main">
          <div className="goal-form" aria-busy={!loadError}>
            <h1>Theo dõi mục tiêu</h1>
            {loadError ? (
              <>
                <p className="goal-error" role="alert">{loadError}</p>
                <button className="goal-cancel" type="button" onClick={() => void refreshSessions()}>
                  Tải lại dữ liệu
                </button>
              </>
            ) : (
              <p role="status">Đang tải các phiên…</p>
            )}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={`dashboard ${styles.dashboardStyles}`}>
      <section className="goal-main" aria-label="Mục tiêu ngày">
        <div className="goal-hero">
          <div className="goal-summary">
            <header>
              {selectedDay === today && <p className="goal-preview-label">{formatDay(today)}</p>}
              <h1>
                <time dateTime={selectedDay}>
                  {selectedDay === today ? "Hôm nay" : formatDay(selectedDay)}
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

        <form className="goal-form" onSubmit={submitSession} aria-labelledby="session-heading" aria-busy={busy}>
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
                aria-disabled={busy}
                readOnly={busy}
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
                  disabled={busy}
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

            <button
              className="goal-submit"
              type="submit"
              disabled={busy}
              aria-label="Lưu phiên"
              title="Lưu phiên"
            >
              <span aria-hidden="true" />
            </button>
          </div>

          {editingId !== null && (
            <button type="button" className="goal-cancel" disabled={busy} onClick={resetEditor}>Hủy sửa</button>
          )}
          {busy && <p role="status">Đang lưu thay đổi…</p>}
          {error && <p id="session-error" className="goal-error" role="alert">{error}</p>}
          {loadError && (
            <>
              <p className="goal-error" role="alert">{loadError}</p>
              <button className="goal-cancel" type="button" disabled={busy} onClick={() => void refreshSessions()}>
                Tải lại dữ liệu
              </button>
            </>
          )}
        </form>
      </section>

      <DayHistory
        days={days}
        today={today}
        selectedDay={selectedDay}
        onSelectDay={(day) => {
          if (writePending.current || day === selectedDay) return;
          resetEditor();
          setViewedDay(day === today ? null : day);
        }}
        onEditSession={(session) => {
          if (writePending.current) return;
          draftId.current = null;
          setEditingId(session.id);
          changeAmount((session.amountCents / 100).toFixed(2));
          amountInput.current?.focus();
        }}
        onDeleteSession={(id) => {
          void runMutation(async () => {
            await requestSessions(`?id=${encodeURIComponent(id)}`, { method: "DELETE" });
            setSessions((current) => (current ?? []).filter((session) => session.id !== id));
            if (id === editingId) resetEditor();
          });
        }}
      />
    </main>
  );
}