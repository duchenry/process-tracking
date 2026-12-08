import { formatDay, formatUsd, type DaySummary, type Session } from "../lib/sessions";

type DayHistoryProps = {
  days: readonly DaySummary[];
  today: string;
  selectedDay: string;
  onSelectDay: (day: string) => void;
  onEditSession: (session: Session) => void;
  onDeleteSession: (id: string) => void;
};

const shortDate = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

const sessionTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default function DayHistory({
  days,
  today,
  selectedDay,
  onSelectDay,
  onEditSession,
  onDeleteSession,
}: DayHistoryProps) {
  const visibleDays: readonly DaySummary[] = today && !days.some(({ day }) => day === today)
    ? [{ day: today, totalCents: 0, sessions: [] }, ...days]
    : days;
  const selectedSummary = visibleDays.find(({ day }) => day === selectedDay);

  return (
    <aside className="day-history results-sidebar" aria-label="Lịch sử">

      <section className="results-card" aria-label="Các ngày gần đây">
        <h2 className="results-title">
          <span className="results-calendar" aria-hidden="true" />
          Lịch sử
        </h2>

        <ul className="results-days">
          {visibleDays.map(({ day, totalCents }) => (
            <li key={day}>
              <button
                type="button"
                className="results-day"
                aria-pressed={day === selectedDay}
                onClick={() => onSelectDay(day)}
              >
                <span className="results-dot" aria-hidden="true" />
                <time dateTime={day} aria-current={day === today ? "date" : undefined}>
                  {shortDate.format(new Date(`${day}T00:00:00Z`))}
                </time>
                <span className="results-amount" data-loss={totalCents < 0 ? "" : undefined}>
                  {formatUsd(totalCents, true)}
                </span>
                <span className="results-chevron" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {selectedSummary && (
        <section className="results-card" aria-label="Các phiên của ngày đang xem">
          <h3 className="results-title results-detail-title">
            Các phiên · {formatDay(selectedSummary.day)}
          </h3>
          {selectedSummary.sessions.length === 0 ? (
            <p className="results-empty">Chưa có phiên nào trong ngày này.</p>
          ) : (
            <ul className="results-sessions">
              {selectedSummary.sessions.map((session) => {
                const time = sessionTime.format(new Date(session.createdAt));
                const amount = formatUsd(session.amountCents, true);

                return (
                  <li key={session.id} className="results-session">
                    <div className="results-session-detail">
                      <time dateTime={session.createdAt}>{time}</time>
                      <span
                        className="results-amount"
                        data-loss={session.amountCents < 0 ? "" : undefined}
                      >
                        {amount}
                      </span>
                    </div>
                    <div className="results-actions">
                      <button
                        type="button"
                        aria-label={`Sửa phiên lúc ${time}, ${amount}`}
                        onClick={() => onEditSession(session)}
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa phiên lúc ${time}, ${amount}`}
                        onClick={() => {
                          if (window.confirm(`Xóa phiên ${amount} lúc ${time}?`)) {
                            onDeleteSession(session.id);
                          }
                        }}
                      >
                        Xóa
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </aside>
  );
}

