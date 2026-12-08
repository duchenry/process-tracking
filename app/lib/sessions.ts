export const DAILY_TARGET_CENTS = 3000;

const STORAGE_KEY = "process-tracking:sessions:v1";
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const vietnamDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dayLabel = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "UTC",
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const signedDollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  signDisplay: "exceptZero",
});

export type Session = {
  id: string;
  day: string;
  amountCents: number;
  createdAt: string;
};

export type DaySummary = {
  day: string;
  totalCents: number;
  sessions: Session[];
};

export function getDayKey(date = new Date()): string {
  const parts = Object.fromEntries(
    vietnamDate.formatToParts(date).map(({ type, value }) => [type, value]),
  );

  return [parts.year, parts.month, parts.day].join("-");
}

export function formatDay(day: string): string {
  return dayLabel.format(new Date(day + "T00:00:00Z"));
}

export function formatUsd(cents: number, showSign = false): string {
  return (showSign ? signedDollars : dollars).format(cents / 100);
}

export function parseAmountCents(input: string): number | null {
  const normalized = input.trim().replace(/^−/, "-").replace(",", ".");

  if (!/^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) {
    return null;
  }

  const [whole, fraction = ""] = normalized.replace(/^[+-]/, "").split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  if (!Number.isSafeInteger(cents)) {
    return null;
  }

  return cents === 0 ? 0 : normalized.startsWith("-") ? -cents : cents;
}

export function createSession(amountCents: number, date = new Date()): Session {
  return {
    id: crypto.randomUUID(),
    day: getDayKey(date),
    amountCents,
    createdAt: date.toISOString(),
  };
}

export function getDailySummaries(sessions: readonly Session[]): DaySummary[] {
  const byDay = new Map<string, DaySummary>();

  for (const session of sessions) {
    const summary = byDay.get(session.day) ?? {
      day: session.day,
      totalCents: 0,
      sessions: [],
    };
    summary.totalCents += session.amountCents;
    summary.sessions.push(session);
    byDay.set(session.day, summary);
  }

  const days = [...byDay.values()];
  for (const day of days) {
    day.sessions.sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    );
  }

  return days.sort((left, right) => right.day.localeCompare(left.day));
}

export function getProgress(totalCents: number) {
  return {
    percent: Math.max(0, Math.min(100, (totalCents / DAILY_TARGET_CENTS) * 100)),
    remainingCents: Math.max(0, DAILY_TARGET_CENTS - totalCents),
    exceededCents: Math.max(0, totalCents - DAILY_TARGET_CENTS),
  };
}

function isSession(value: unknown): value is Session {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const session = value as Partial<Session>;
  return (
    typeof session.id === "string" &&
    session.id.length > 0 &&
    typeof session.amountCents === "number" &&
    Number.isSafeInteger(session.amountCents) &&
    typeof session.day === "string" &&
    DAY_KEY_PATTERN.test(session.day) &&
    typeof session.createdAt === "string" &&
    Number.isFinite(Date.parse(session.createdAt)) &&
    getDayKey(new Date(session.createdAt)) === session.day
  );
}

export function readSessions(): Session[] {
  const stored = window.localStorage.getItem(STORAGE_KEY);

  if (stored === null) {
    return [];
  }

  const sessions: unknown = JSON.parse(stored);
  if (!Array.isArray(sessions) || !sessions.every(isSession)) {
    throw new Error("Dữ liệu phiên đã lưu không hợp lệ.");
  }

  return sessions;
}

export function saveSessions(sessions: readonly Session[]): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}
