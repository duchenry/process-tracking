import type { Session } from "../../lib/sessions";

const FIELDS = "id,day,amount_cents,created_at";
const PAGE_SIZE = 500;
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CACHE_HEADERS = { "Cache-Control": "private, no-store" };

type SessionRow = {
  id: string;
  day: string;
  amount_cents: number;
  created_at: string;
};

type SessionInput = {
  id: string;
  amountCents: number;
};

type QuerySessions = (
  filters?: Record<string, string>,
  init?: RequestInit,
) => Promise<Session[]>;

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: CACHE_HEADERS });
}

function error(message: string, status: number): Response {
  return json({ error: message }, status);
}

async function withSupabase(
  run: (query: QuerySessions) => Promise<Response>,
): Promise<Response> {
  // Chỉ bật biến này sau khi hosting đã bảo vệ cả trang và /api/sessions.
  if (process.env.NODE_ENV === "production" && process.env.SESSIONS_PRIVATE_DEPLOYMENT !== "true") {
    return error("API chưa được bật cho bản triển khai.", 503);
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;

  if (!url || !key) {
    return error("Server chưa cấu hình kết nối Supabase.", 503);
  }

  const query: QuerySessions = async (filters = {}, init = {}) => {
    const endpoint = new URL("/rest/v1/sessions", url);
    endpoint.search = new URLSearchParams({ select: FIELDS, ...filters }).toString();

    const headers = new Headers(init.headers);
    headers.set("apikey", key);
    headers.set("Accept", "application/json");
    if (init.body) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(endpoint, {
      ...init,
      headers,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Supabase responded with ${response.status}`);
    }

    const rows = (await response.json()) as SessionRow[];
    return rows.map(({ id, day, amount_cents, created_at }) => ({
      id,
      day,
      amountCents: amount_cents,
      createdAt: created_at,
    }));
  };

  try {
    return await run(query);
  } catch {
    return error("Không thể kết nối hoặc lưu phiên trên Supabase. Hãy thử lại.", 502);
  }
}

async function readInput(request: Request): Promise<SessionInput | null> {
  const mime = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mime !== "application/json") {
    return null;
  }

  try {
    const value: unknown = await request.json();
    if (
      typeof value !== "object" ||
      value === null ||
      !("id" in value) ||
      typeof value.id !== "string" ||
      !UUID_PATTERN.test(value.id) ||
      !("amountCents" in value) ||
      typeof value.amountCents !== "number" ||
      !Number.isSafeInteger(value.amountCents)
    ) {
      return null;
    }

    return { id: value.id.toLowerCase(), amountCents: value.amountCents };
  } catch {
    return null;
  }
}

export async function GET(): Promise<Response> {
  return withSupabase(async (query) => {
    const sessions: Session[] = [];
    let afterId: string | undefined;

    for (;;) {
      const page = await query({
        order: "id.asc",
        limit: String(PAGE_SIZE),
        ...(afterId ? { id: `gt.${afterId}` } : {}),
      });
      const last = page.at(-1);

      if (!last) {
        return json({ sessions });
      }

      sessions.push(...page);
      afterId = last.id;
    }
  });
}

export async function POST(request: Request): Promise<Response> {
  const input = await readInput(request);
  if (!input) {
    return error("Dữ liệu phiên không hợp lệ.", 400);
  }

  return withSupabase(async (query) => {
    const [created] = await query({ on_conflict: "id" }, {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation,missing=default" },
      body: JSON.stringify({ id: input.id, amount_cents: input.amountCents }),
    });

    if (created) {
      return json({ session: created }, 201);
    }

    const [existing] = await query({ id: `eq.${input.id}` });
    return existing
      ? json({ session: existing })
      : error("Không tìm thấy phiên đã lưu.", 404);
  });
}

export async function PATCH(request: Request): Promise<Response> {
  const input = await readInput(request);
  if (!input) {
    return error("Dữ liệu phiên không hợp lệ.", 400);
  }

  return withSupabase(async (query) => {
    const [session] = await query({ id: `eq.${input.id}` }, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ amount_cents: input.amountCents }),
    });

    return session
      ? json({ session })
      : error("Không tìm thấy phiên cần sửa.", 404);
  });
}

export async function DELETE(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !UUID_PATTERN.test(id)) {
    return error("Mã phiên không hợp lệ.", 400);
  }

  return withSupabase(async (query) => {
    const [deleted] = await query({ id: `eq.${id.toLowerCase()}` }, {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });

    return deleted
      ? new Response(null, { status: 204, headers: CACHE_HEADERS })
      : error("Không tìm thấy phiên cần xóa.", 404);
  });
}