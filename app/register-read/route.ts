import {
  getRegisterDay,
  getRegisterMenu,
  getRegisterReport,
  getRegisterSale,
} from "@db/register";
import { getOwnPlace } from "@db/session";
import {
  REPORT_DAYS_MOST,
  type RegisterQuestion,
  readRegisterQuestion,
} from "@domain/register-sync";
import { sameOriginRequest } from "@/app/origin";

const NO_STORE = { "Cache-Control": "no-store" } as const;

const status = (code: 400 | 401 | 403 | 404 | 409 | 500): Response =>
  new Response(null, { status: code, headers: NO_STORE });

/** Undefined for whoever it isn't for. */
async function answer(
  business: string,
  asked: RegisterQuestion,
): Promise<unknown> {
  switch (asked.ask) {
    case "day":
      return (await getRegisterDay(business, asked.day)) ?? undefined;
    case "sale":
      return (await getRegisterSale(asked.sale)) ?? undefined;
    case "report":
      return (
        (await getRegisterReport(business, asked.from, asked.to)) ?? undefined
      );
    case "menu": {
      const menu = await getRegisterMenu(business, asked.version);
      return menu === "same" ? null : (menu ?? undefined);
    }
  }
}

/**
 * What the register's screen reads after it opened (R2): a day, a sale whole,
 * a report's days, or the menu when it moved (`registerReadHref`). Under the
 * person's own session, so the database's read functions decide what comes
 * back, a view session's included. 404 for anyone it isn't for and while the
 * module is off, 401 signed out, 409 when the session is someone else's than
 * the screen's, 400 for a question that isn't one, 403 from
 * another site. Never kept anywhere, and nothing is logged but an error's
 * code.
 */
export async function GET(request: Request): Promise<Response> {
  if (!(await sameOriginRequest(request))) return status(403);
  const question = readRegisterQuestion(new URL(request.url).searchParams);
  if (!question) return status(400);
  const { asked, business, user } = question;
  if (asked.ask === "report") {
    const days = (Date.parse(asked.to) - Date.parse(asked.from)) / 86_400_000;
    if (days < 0 || days >= REPORT_DAYS_MOST) return status(400);
  }
  try {
    const own = await getOwnPlace();
    if (!own) return status(401);
    // Someone else signed in on the counter's tablet since the screen opened.
    if (user.toLowerCase() !== own.userId.toLowerCase()) return status(409);
    const read = await answer(business, asked);
    return read === undefined
      ? status(404)
      : Response.json(read, { headers: NO_STORE });
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code: unknown }).code)
        : "without a code";
    console.error("reading the register failed", code);
    return status(500);
  }
}
