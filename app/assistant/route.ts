import {
  addOwnMessage,
  addReply,
  beginQuestion,
  endQuestion,
  getConversation,
  getLatestConversation,
  getMemories,
  monthSpent,
  recordUsage,
  startConversation,
} from "@db/assistant";
import { type CurrentMember, getCurrentMember } from "@db/session";
import {
  type Answer,
  ASSISTANT_RULES,
  budgetMicros,
  contextPrompt,
  conversationTitle,
  costMicros,
  historyWithin,
  memoryPrompt,
  overBudget,
  type PanelState,
  questionSchema,
  runQuestion,
  type StoredMessage,
  shownTurns,
  toolsFor,
  wellFormed,
} from "@domain/assistant";
import { dateIn } from "@domain/availability";
import {
  enabledModules,
  holdsPermission,
  readModuleSettings,
} from "@domain/modules";
import { manifestFor, manifests, permissions } from "@modules/registry";
import { getLocale } from "next-intl/server";
import { sameOriginRequest } from "@/app/origin";
import { assistantModel } from "./model";
import { runTool } from "./tools";

/** A question reads a few times and calls the model up to five: room for it. */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** A question's body is a few KB at most: anything longer isn't read. */
const BODY_MAX = 16_384;

function status(code: 400 | 401 | 403 | 404 | 413 | 500): Response {
  return new Response(null, { status: code, headers: NO_STORE });
}

function json(body: Answer | PanelState): Response {
  return Response.json(body, { headers: NO_STORE });
}

type Place = {
  member: CurrentMember;
  businessId: string;
  modules: string[];
  keeper: boolean;
  budget: number;
};

/**
 * Who may talk to the assistant here: someone signed in, in a business (the
 * one the app opens for them), not a view session, with the module on and
 * `assistant.use` held (owners and managers by default; a worker when the
 * business gives it). The database checks the same again with every write.
 */
async function placeOf(): Promise<Place | 401 | 404> {
  const member = await getCurrentMember(permissions);
  if (!member) return 401;
  const membership = member.membership;
  if (member.viewing || !membership) return 404;
  const modules = enabledModules(manifests, membership.business.modules);
  const viewer = { role: membership.role, perms: membership.perms };
  if (
    !modules.includes("assistant") ||
    !holdsPermission(viewer, "assistant.use")
  ) {
    return 404;
  }
  const row = membership.business.modules.find((m) => m.key === "assistant");
  const settings = readModuleSettings(
    manifestFor("assistant"),
    row?.settings,
  ) as {
    monthlyBudgetUsd?: unknown;
  };
  return {
    member,
    businessId: membership.business.id,
    modules,
    keeper: holdsPermission(viewer, "manage.edit"),
    budget: budgetMicros(settings.monthlyBudgetUsd),
  };
}

/** Only an error's code, never what anyone wrote. */
function logFailure(what: string, error: unknown) {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : error instanceof Error
        ? error.name
        : "unknown";
  console.error(`assistant: ${what} failed (${code})`);
}

/**
 * The panel as it opens: the person's newest conversation in this business,
 * as questions and answers, whether the model is connected, and whether the
 * month's cap was reached. 401 signed out, 404 where the assistant isn't
 * theirs to use. Never cached.
 */
export async function GET(request: Request): Promise<Response> {
  if (!(await sameOriginRequest(request))) return status(403);
  try {
    const place = await placeOf();
    if (typeof place === "number") return status(place);
    const [conversation, spent] = await Promise.all([
      getLatestConversation(place.businessId),
      monthSpent(place.businessId),
    ]);
    const messages = conversation
      ? ((await getConversation(place.businessId, conversation)) ?? [])
      : [];
    return json({
      conversation,
      turns: shownTurns(messages),
      ready: assistantModel() !== null,
      overBudget: overBudget(spent, place.budget),
    });
  } catch (error) {
    logFailure("opening", error);
    return status(500);
  }
}

/**
 * A question: `{ conversation, text }`, the conversation to carry on or null
 * for a new one. The model gets the fixed rules, the business's part (its
 * name, today, its modules, the person's language) and its memories, the
 * newest of the conversation within `HISTORY_MAX_CHARS`, and the tools this
 * person may have (`toolsFor`); each tool runs under the person's own
 * session for this business alone (`runTool`). Every turn is kept as it
 * comes and every call counted against the month (`recordUsage`), so a
 * failure halfway costs nothing twice. The question begins in the database
 * (`beginQuestion`), which keeps one at a time per person, 30 an hour, and
 * the month's cap with what the questions on their way may still cost, and
 * ends there however it went. Answers `{ ok: true, conversation, text }`, or
 * `{ ok: false, reason }`: "offline" before the key is set, "budget",
 * "busy", "rate", "failed" or "tooLong". 400 for a question that isn't one,
 * 413 for a body past 16 KB, 403 from another site, 404 for a conversation
 * that isn't theirs or where the assistant isn't theirs to use, all before
 * anything is kept.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await sameOriginRequest(request))) return status(403);
  if (Number(request.headers.get("content-length") ?? 0) > BODY_MAX) {
    return status(413);
  }
  let conversation: string | null = null;
  let ask: { actor: string; id: number } | null = null;
  try {
    // Who asks before anything of theirs is read.
    const place = await placeOf();
    if (typeof place === "number") return status(place);
    const raw = await request.text();
    if (raw.length > BODY_MAX) return status(413);
    const body = questionSchema.safeParse(parseJson(raw));
    if (!body.success) return status(400);
    const question = body.data;
    conversation = question.conversation;
    const model = assistantModel();
    if (!model) return json({ ok: false, reason: "offline", conversation });
    const begun = await beginQuestion(
      place.member.userId,
      place.businessId,
      place.budget,
    );
    if (begun.outcome !== "ok") {
      return json({ ok: false, reason: begun.outcome, conversation });
    }
    ask = { actor: place.member.userId, id: begun.ask };

    let history: StoredMessage[] = [];
    if (conversation) {
      const kept = await getConversation(place.businessId, conversation);
      if (!kept) return status(404);
      history = kept;
    } else {
      conversation = await startConversation(
        place.businessId,
        conversationTitle(question.text),
      );
    }
    const asked: StoredMessage = {
      role: "user",
      content: [{ type: "text", text: question.text }],
    };
    await addOwnMessage(conversation, asked);

    const business = place.member.membership?.business;
    if (!business) return status(404);
    const [memories, locale] = await Promise.all([
      place.keeper ? getMemories(place.businessId) : Promise.resolve([]),
      getLocale(),
    ]);
    const id = conversation;
    const userId = place.member.userId;
    const end = await runQuestion({
      model,
      system: {
        rules: ASSISTANT_RULES,
        context: contextPrompt({
          businessName: business.name,
          locale: locale === "en" ? "en" : "he",
          today: dateIn(new Date(), business.place.timeZone),
          timezone: business.place.timeZone,
          modules: place.modules,
        }),
        memory: memoryPrompt(memories),
      },
      tools: toolsFor(place.modules, place.keeper),
      messages: historyWithin(wellFormed([...history, asked])),
      runTool: (name, input) => runTool(place.businessId, name, input),
      keep: (message) =>
        message.role === "assistant"
          ? addReply(userId, id, message)
          : addOwnMessage(id, message),
      spend: (usage) => recordUsage(place.businessId, usage, costMicros(usage)),
    });
    return json(
      end.ok
        ? { ok: true, conversation: id, text: end.text }
        : { ok: false, reason: end.reason, conversation: id },
    );
  } catch (error) {
    logFailure("answering", error);
    return json({ ok: false, reason: "failed", conversation });
  } finally {
    if (ask) {
      const { actor, id } = ask;
      await endQuestion(actor, id).catch((error: unknown) =>
        logFailure("ending", error),
      );
    }
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
