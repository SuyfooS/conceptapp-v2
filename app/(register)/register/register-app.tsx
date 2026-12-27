"use client";

import { accentTokens } from "@domain/color";
import { signInPath } from "@domain/passive-sign-in";
import {
  addLine,
  type BillLine,
  leftAgorot,
  type NameRule,
  type Payment,
  type RefundReason,
  type Sale,
  type SaleKind,
  toPayAgorot,
  vatPercentOn,
} from "@domain/register";
import type {
  DaySumsRecord,
  RegisterDayRecord,
  RegisterMenu,
  SaleRecord,
} from "@domain/register-records";
import {
  type DayRange,
  type DayReport,
  presetRange,
  rangeDays,
} from "@domain/register-report";
import {
  daySumsOf,
  draftOf,
  paymentsOf,
  type RegisterDraft,
  reportOf,
  saleInputOf,
  saleOf,
} from "@domain/register-screens";
import {
  REPORT_DAYS_MOST,
  type RegisterQuestion,
  type RegisterSaid,
  type RegisterWriteInput,
  registerSaid,
} from "@domain/register-sync";
import { accentProps } from "@ui/accent";
import { announce } from "@ui/announcer";
import { useConfirm } from "@ui/confirm-dialog";
import { IconButton } from "@ui/icon-button";
import { HeaderPill, RegisterDock } from "@ui/register";
import { StatusToast } from "@ui/status-toast";
import {
  ArrowLeft,
  ChartNoAxesColumn,
  Fingerprint,
  ReceiptText,
  ShoppingBag,
  UserRoundPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { newId } from "../../(app)/orders/new-id";
import { useHeldWrite } from "../../(app)/use-held-write";
import {
  type Counted,
  type DayAction,
  DaySheet,
  OpeningSheet,
} from "./day-sheets";
import { HomeView } from "./home-view";
import { type OrderFilter, type OrderRow, OrdersView } from "./orders-view";
import { ltr, useRegisterWords } from "./parts";
import { type PayStep, type PayTile, PayView } from "./pay-view";
import { readRegister, sendWrite, type WriteAnswer } from "./register-client";
import { type RegisterFacts, RegisterFactsContext } from "./register-facts";
import {
  ProblemLine,
  RegisterFrame,
  type RegisterScreen,
  registerPlace,
  SalePills,
} from "./register-frame";
import { type ReportKind, ReportSheet } from "./report-sheet";
import { ReportsView } from "./reports-view";
import { SaleSheet } from "./sale-sheet";
import {
  DetailsSheet,
  DiscountSheet,
  FreeItemSheet,
  NameSheet,
  OrderSheet,
} from "./sale-sheets";
import { SaleView } from "./sale-view";

export type RegisterAppProps = {
  business: { id: string; name: string; accent: string; timeZone: string };
  userId: string;
  /** Refunds, cancels, closes the day and reads its sums and past days. */
  runs: boolean;
  settings: { nameRule: NameRule; openingAgorot: number; vatExempt: boolean };
  /** Null where there is no such screen for them. */
  settingsHref: string | null;
  clockHref: string | null;
  /** As the page was drawn; the screen reads them again by itself. */
  menu: RegisterMenu;
  day: RegisterDayRecord;
};

/** A bill at its payment. */
type Paying = {
  draft: RegisterDraft;
  /** It has what the database doesn't yet: the first payment saves it. */
  changed: boolean;
  payments: readonly Payment[];
  /** Once all of it is paid. */
  sale: Sale | null;
};

type Naming = {
  to: "pay" | "later";
  goOn: (customer: string | null) => void;
};

/** What wasn't recorded or is left to do, until the next press. */
type Problem = { text: string; signIn: boolean };

type Said = {
  text: string;
  stamp: string;
  undo: (() => void) | null;
  after: RefObject<HTMLHeadingElement | null> | null;
};

/** A row pressed: it shows at once, and its sale as it arrives. */
type Opened = { row: OrderRow; sale: SaleRecord | null };

const TILES: readonly PayTile[] = ["card", "cash", "app", "transfer", "later"];
const FILTERS: readonly OrderFilter[] = ["all", "unpaid", "delivery"];
const ACTIONS: readonly DayAction[] = ["count", "now", "close"];

/** How often a register left open reads the day again. */
const AGAIN_MS = 30_000;

const newDraft = (kind: SaleKind): RegisterDraft => ({
  key: newId(),
  revision: 0,
  kind,
  customer: null,
  lines: [],
  discountPercent: 0,
  guests: 1,
  note: "",
});

/**
 * The register (R2 of docs/agent/plans/register-plan.md), for whoever holds
 * it: the design approved as the sample at /design/register, with the same
 * views, on the database. A bill is on this screen until its first payment
 * or its press "for later", which save it whole; every write carries its own
 * key, so one with no answer is pressed again and recorded once, and the
 * screen says only what was recorded. Another device's sales come in every
 * half a minute and as the screen comes back.
 */
export function RegisterApp(props: RegisterAppProps) {
  const { business, settings, day, runs } = props;
  const vatPercent = settings.vatExempt ? 0 : vatPercentOn(day.today);
  const facts = useMemo<RegisterFacts>(
    () => ({ timeZone: business.timeZone, vatPercent, sample: false, runs }),
    [business.timeZone, vatPercent, runs],
  );
  return (
    <RegisterFactsContext value={facts}>
      <Register {...props} />
    </RegisterFactsContext>
  );
}

function Register({
  business,
  userId,
  runs,
  settings,
  settingsHref,
  clockHref,
  menu: menuDrawn,
  day: dayDrawn,
}: RegisterAppProps) {
  const { t, day: dayText, shekels } = useRegisterWords();
  const router = useRouter();
  const accent = accentProps(accentTokens(business.accent));

  const [day, setDay] = useState(dayDrawn);
  const [menu, setMenu] = useState(menuDrawn);
  const [screen, setScreen] = useState<RegisterScreen>("home");
  const [filter, setFilter] = useState<OrderFilter>("all");
  /** An earlier day the orders are read for, null while it loads. */
  const [past, setPast] = useState<{
    day: string;
    read: RegisterDayRecord | null;
  } | null>(null);
  const [draft, setDraft] = useState<RegisterDraft>(() => newDraft("here"));
  const [paying, setPaying] = useState<Paying | null>(null);
  const [payStep, setPayStep] = useState<PayStep>("choose");
  const [opened, setOpened] = useState<Opened | null>(null);
  const [asking, setAsking] = useState<"customer" | "free" | "discount" | null>(
    null,
  );
  const [naming, setNaming] = useState<Naming | null>(null);
  const [counted, setCounted] = useState<Counted | null>(null);
  const [action, setAction] = useState<DayAction | null>(null);
  /** The drawer's opening, or an earlier day nobody closed, in its sheet. */
  const [dayEnd, setDayEnd] = useState<
    // As it was when it opened: a read meanwhile never changes a sheet.
    | { end: "opening"; seen: number | null }
    | { end: "leftOpen"; sums: DaySumsRecord }
    | null
  >(null);
  const [confirming, confirm] = useConfirm();
  const [report, setReport] = useState<{
    kind: ReportKind;
    range: DayRange;
    days: DayReport[];
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** A write is on its way: nothing else is pressed until it answers. */
  const [busy, setBusy] = useState(false);
  const [securing, setSecuring] = useState(false);
  const writing = useRef(false);
  /** A bill whose save or payment got no answer: it may be recorded. */
  const unanswered = useRef<string | null>(null);
  /** The register is being opened anew: nothing asks to stay. */
  const leaving = useRef(false);

  const heading = useRef<HTMLHeadingElement>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const land = (on = heading) =>
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      on.current?.focus({ preventScroll: true });
    });
  const say = (
    text: string,
    undo: Said["undo"] = null,
    after: Said["after"] = null,
  ) => setSaid({ text, stamp: newId(), undo, after });
  const warn = (text: string, signIn = false) => {
    setSaid(null);
    setProblem({ text, signIn });
  };
  const refuse = (why: RegisterSaid) =>
    warn(t(`failures.${why}`), why === "signedOut");

  const ask = async <Q extends RegisterQuestion>(question: Q) => {
    const read = await readRegister(business.id, userId, question);
    return read.ok ? read.value : undefined;
  };
  // Whoever opened this register no longer has it: signed out, someone else
  // signed in, taken off the team, or the module switched off. What it shows
  // goes, and the page decides again. A bill half built waits for a sign-in.
  const over = (status: number | null) => {
    if (status !== 401 && status !== 404 && status !== 409) return;
    if (status === 401 && unsaved) {
      setOpened(null);
      setReport(null);
      setPast(null);
      setAction(null);
      setDayEnd(null);
      if (!paying) setScreen("sale");
      refuse("signedOut");
      return;
    }
    leaving.current = true;
    window.location.replace("/register");
  };

  // The day as it is now: after each write, every half a minute while the
  // screen shows, and as it comes back. An answer older than the last asked
  // for is let go.
  const asked = useRef(0);
  const readDay = async () => {
    asked.current += 1;
    const mine = asked.current;
    const read = await readRegister(business.id, userId, { ask: "day" });
    if (mine !== asked.current) return;
    if (read.ok) setDay(read.value);
    else over(read.status);
  };
  const readMenu = async () => {
    const now = await ask({ ask: "menu", version: menu.version });
    if (now) setMenu(now);
  };
  const again = useEffectEvent(() => {
    if (document.visibilityState !== "visible" || writing.current) return;
    void readDay();
    void readMenu();
  });
  useEffect(() => {
    const timer = setInterval(() => again(), AGAIN_MS);
    const back = () => again();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, []);

  // A bill half built is on this screen alone: closing the page asks first.
  const unsaved =
    (paying ? paying.changed : draft.lines.length > 0) && !paying?.sale;
  useEffect(() => {
    if (!unsaved) return;
    const stay = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [unsaved]);

  const send = (one: RegisterWriteInput) => sendWrite(business.id, userId, one);
  /** One write at a time. A refusal is said, and what it is about read again. */
  const write = async (
    one: RegisterWriteInput,
  ): Promise<WriteAnswer | null> => {
    if (writing.current) return null;
    writing.current = true;
    setBusy(true);
    setProblem(null);
    announce(t("saving"));
    const answer = await send(one);
    writing.current = false;
    setBusy(false);
    if (answer.ok) {
      void readDay();
      return answer;
    }
    const why = registerSaid(answer.failure);
    if (why === "changed" && one.do === "close") refuse("dayMoved");
    else if (why === "dayClosed" && one.do === "close") refuse("dayOver");
    else if (
      one.do === "opening" &&
      ["changed", "dayClosed", "noAccess"].includes(why)
    ) {
      refuse("openingMoved");
    } else if (
      one.do === "pay" &&
      !["offline", "changed", "signedOut"].includes(why)
    ) {
      warn(`${t(`failures.${why}`)} ${t("failures.notRecorded")}`);
    } else refuse(why);
    if (why === "menu") void readMenu();
    if (why !== "offline") void readDay();
    return answer;
  };

  const go = (to: RegisterScreen) => {
    setProblem(null);
    setScreen(to);
    setSearching(false);
    if (to !== "orders") setPast(null);
    land();
  };
  const kindTitle = (kind: SaleKind) => t(`kinds.${kind}`);
  const paidTitle = (number: number) => t("orders.number", { number });
  const saleAs = (sale: SaleRecord) =>
    saleOf(sale, sale.number === null ? "" : paidTitle(sale.number));

  const closed = day.closedAt !== null;
  const opening = day.openingAgorot ?? settings.openingAgorot;
  const sums = daySumsOf(day.sums, opening);

  // An open order let go waits for its undo, off the list meanwhile.
  const cancelling = useHeldWrite(async (sale: string) => {
    setDay((now) => ({
      ...now,
      open: now.open.filter((one) => one.id !== sale),
    }));
    const answer = await send({ do: "cancelSale", sale });
    if (!answer.ok) refuse(registerSaid(answer.failure));
    await readDay();
  });
  const waiting = day.open.filter((one) => one.id !== cancelling.held);
  const shown = past ? past.read : day;
  const orders: OrderRow[] | null = shown && [
    ...(past ? [] : waiting).map(
      (one): OrderRow => ({
        key: one.id,
        title: kindTitle(one.kind),
        kind: one.kind,
        customer: one.customer,
        at: Date.parse(one.openedAt),
        totalAgorot: one.totalAgorot,
        method: null,
        state: "ready",
      }),
    ),
    ...shown.sales.map(
      (one): OrderRow => ({
        key: one.id,
        title: paidTitle(one.number),
        kind: one.kind,
        customer: one.customer,
        at: Date.parse(one.paidAt),
        totalAgorot: one.totalAgorot,
        method:
          one.methods.length === 1 ? (one.methods[0] ?? "split") : "split",
        state: one.refundedAt ? "refunded" : "paid",
      }),
    ),
  ];
  const goToDay = async (to: string) => {
    if (to >= day.today) {
      setPast(null);
      return;
    }
    setPast({ day: to, read: null });
    const read = await ask({ ask: "day", day: to });
    if (!read) {
      refuse("read");
      setPast((now) => (now?.day === to ? null : now));
      return;
    }
    setPast((now) => (now?.day === to ? { day: to, read } : now));
  };
  const open = async (key: string) => {
    const row = orders?.find((one) => one.key === key);
    if (!row) return;
    setOpened({ row, sale: null });
    const sale = await ask({ ask: "sale", sale: key });
    if (!sale) {
      setOpened((now) => (now?.row.key === key ? null : now));
      refuse("read");
      return;
    }
    setOpened((now) => (now?.row.key === key ? { row, sale } : now));
  };

  /** Empties the bill and offers it back, as it was. */
  const letGo = (
    words: string,
    back: () => void,
    after: Said["after"] = null,
  ) => {
    if (draft.lines.length === 0) return;
    say(
      words,
      () => {
        setDraft(draft);
        back();
      },
      after,
    );
  };
  const leave = () => {
    if (screen === "sale") {
      // One saved before is on the list as it was.
      letGo(t(draft.revision > 0 ? "sale.leftSaved" : "sale.left"), () =>
        go("sale"),
      );
      setDraft(newDraft(draft.kind));
    }
    go("home");
  };
  const toStep = (step: PayStep) => {
    setPayStep(step);
    land(stepHeading);
  };
  /** Asks who an order is for, as the business set, and goes on with it. */
  const named = (
    customer: string | null,
    to: Naming["to"],
    goOn: Naming["goOn"],
  ) => {
    if (customer !== null || settings.nameRule === "never") goOn(customer);
    else setNaming({ to, goOn });
  };
  const startPaying = (
    bill: RegisterDraft,
    changed: boolean,
    payments: readonly Payment[] = [],
  ) => {
    setPaying({ draft: bill, changed, payments, sale: null });
    setPayStep("choose");
    land();
  };
  /** A bill as the database has it: paid, part paid, open or cancelled. */
  const show = (sale: SaleRecord) => {
    if (sale.status === "cancelled") {
      setPaying(null);
      setDraft(newDraft(sale.kind));
      go("orders");
      warn(t("failures.gone"));
      return;
    }
    setPaying({
      draft: draftOf(sale),
      changed: false,
      payments: paymentsOf(sale),
      sale: saleAs(sale),
    });
    toStep("choose");
    warn(t(sale.status === "paid" ? "pay.already" : "failures.changed"));
  };
  /**
   * Saves a bill, or saves and pays it. One the database has otherwise is
   * read and shown as it is there, never written over: another device's, or
   * this one's own after an answer that never came. Only an edit made after
   * a save that got no answer goes on from that save, once.
   */
  const settle = async (
    bill: RegisterDraft,
    toWrite: (revision: number) => RegisterWriteInput,
  ): Promise<SaleRecord | null> => {
    let answer = await write(toWrite(bill.revision));
    if (!answer) return null;
    const lost = unanswered.current === bill.key;
    if (!answer.ok && registerSaid(answer.failure) === "changed") {
      const sale = await ask({ ask: "sale", sale: bill.key });
      if (!sale) return null;
      const ownSave =
        lost &&
        sale.status === "open" &&
        sale.leftAgorot === sale.totalAgorot &&
        sale.revision === bill.revision + 1;
      if (!ownSave) {
        unanswered.current = null;
        show(sale);
        return null;
      }
      answer = await write(toWrite(sale.revision));
      if (!answer) return null;
    }
    if (!answer.ok) {
      if (registerSaid(answer.failure) === "offline") {
        unanswered.current = bill.key;
      }
      return null;
    }
    unanswered.current = null;
    return answer.sale;
  };
  /** Saves it; one found paid or cancelled is shown so. */
  const kept = async (bill: RegisterDraft): Promise<SaleRecord | null> => {
    const sale = await settle(bill, (revision) => ({
      do: "save",
      key: bill.key,
      revision,
      sale: saleInputOf(bill),
    }));
    if (!sale) return null;
    if (sale.status === "open" && sale.leftAgorot === sale.totalAgorot) {
      return sale;
    }
    show(sale);
    return null;
  };
  const save = async (bill: RegisterDraft) => {
    if (!(await kept(bill))) return;
    setPaying(null);
    setDraft(newDraft(bill.kind));
    setFilter("unpaid");
    go("orders");
    say(t("sale.saved", { title: bill.customer ?? kindTitle(bill.kind) }));
  };
  // A card is charged outside the register, so its bill is saved first: one
  // the database refuses is refused before anyone paid.
  const toPayStep = async (step: PayStep) => {
    setProblem(null);
    toStep(step);
    if (step !== "terminal" || !paying?.changed) return;
    const bill = paying.draft;
    setSecuring(true);
    const sale = await kept(bill);
    setSecuring(false);
    if (!sale) {
      toStep("choose");
      return;
    }
    setPaying({
      ...paying,
      draft: { ...bill, revision: sale.revision },
      changed: false,
    });
  };

  const takePayment = async (payment: Payment): Promise<boolean> => {
    if (!paying) return false;
    const { draft: bill, changed, payments } = paying;
    const total = toPayAgorot(bill.lines, bill.discountPercent);
    const now = await settle(bill, (revision) => ({
      do: "pay",
      key: bill.key,
      bill: changed ? { revision, sale: saleInputOf(bill) } : null,
      payment: {
        ...payment,
        totalAgorot: total,
        leftAgorot: leftAgorot(total, payments),
      },
    }));
    if (!now) {
      land(stepHeading);
      return false;
    }
    // The lines stay as the screen has them: what was paid by items goes by
    // their ids here.
    setPaying({
      draft: { ...bill, revision: now.revision },
      changed: false,
      payments: paymentsOf(now),
      sale: saleAs(now),
    });
    toStep("choose");
    const left = now.leftAgorot;
    if (left > 0) {
      const back = payment.receivedAgorot - payment.amountAgorot;
      say(
        back > 0
          ? t("pay.partWithChange", {
              back: shekels(back),
              left: shekels(left),
            })
          : t("pay.part", { left: shekels(left) }),
      );
    } else setSaid(null); // What the last part left isn't left any more.
    return true;
  };
  const cancelPayment = async (key: string) => {
    const method = paying?.payments.find((one) => one.key === key)?.method;
    const answer = await write({ do: "cancelPayment", payment: key });
    const now = answer?.ok ? answer.sale : null;
    if (!now || !method) {
      land(stepHeading);
      return;
    }
    setPaying((one) => (one ? { ...one, payments: paymentsOf(now) } : one));
    warn(t(`pay.cancelledNote.${method}`));
    land(stepHeading);
  };
  const donePaying = () => {
    setPaying(null);
    setDraft(newDraft(draft.kind));
    go("home");
  };
  const refund = async (reason: RefundReason) => {
    const sale = opened?.sale;
    if (!sale) return;
    const answer = await write({ do: "refund", sale: sale.id, reason });
    if (!answer?.ok) return;
    setOpened(null);
    if (past) void goToDay(past.day);
    say(t("refund.said", { title: opened.row.title }));
  };

  const reopenDay = async () => {
    const answer = await write({ do: "reopen", day: day.today });
    if (answer?.ok) setAction(null);
  };
  const closeDay = async (countedAgorot: number) => {
    const answer = await write({
      do: "close",
      day: day.today,
      close: { countedAgorot, drawerAgorot: sums.drawer },
    });
    if (!answer) return;
    // What was counted was for another sum.
    if (!answer.ok) setCounted(null);
    else {
      setCounted({ at: Date.now(), agorot: countedAgorot });
      setAction(null);
      say(t("day.closedSaid"), () => void reopenDay());
    }
  };
  const saveOpening = async (openingAgorot: number) => {
    if (dayEnd?.end !== "opening") return;
    const answer = await write({
      do: "opening",
      day: day.today,
      openingAgorot,
      seenAgorot: dayEnd.seen,
    });
    if (!answer) return;
    if (!answer.ok) {
      // Counted by someone else, or a new day: the count is another one now.
      if (registerSaid(answer.failure) !== "offline") setDayEnd(null);
      return;
    }
    // At once: the read that follows says the same.
    setDay((now) => ({
      ...now,
      openingAgorot,
      openingSet: true,
      asksOpening: false,
    }));
    setDayEnd(null);
    say(t("dayOpening.said"));
  };
  const openOpening = () =>
    setDayEnd({ end: "opening", seen: day.openingSet ? opening : null });
  const { leftOpen } = day;
  // It can't be opened again, so it asks once, with what the count says.
  const closeLeftOpen = async (countedAgorot: number) => {
    if (dayEnd?.end !== "leftOpen") return;
    const { sums: left } = dayEnd;
    const gap = countedAgorot - left.drawerAgorot;
    const sure = await confirm({
      title: t("day.pastSure", { day: dayText(left.day) }),
      body: (
        <>
          {t.rich("day.pastCounted", { sum: shekels(countedAgorot), ltr })}{" "}
          {gap === 0
            ? t("day.even")
            : t.rich(gap < 0 ? "day.short" : "day.over", {
                sum: shekels(Math.abs(gap)),
                ltr,
              })}
          {". "}
          {t("day.pastFinal")}
        </>
      ),
      confirm: t("day.closePast"),
      cancel: t("day.pastBack"),
      tone: "accent",
    });
    if (!sure) return;
    const answer = await write({
      do: "close",
      day: left.day,
      close: { countedAgorot, drawerAgorot: left.drawerAgorot },
    });
    if (!answer) return;
    if (!answer.ok) {
      if (registerSaid(answer.failure) !== "offline") setDayEnd(null);
      return;
    }
    setDay((now) => ({ ...now, leftOpen: null }));
    setDayEnd(null);
    say(t("day.pastClosedSaid", { day: dayText(left.day) }));
  };
  /** As it closed, whichever device closed it; else as counted here. */
  const lastCount: Counted | null =
    day.closedAt && day.sums?.countedAgorot != null
      ? { at: Date.parse(day.closedAt), agorot: day.sums.countedAgorot }
      : counted;
  const showReport = async (kind: ReportKind, range: DayRange) => {
    if (rangeDays(range) > REPORT_DAYS_MOST) {
      say(t("reports.tooLong"));
      return;
    }
    setBusy(true);
    const read = await ask({ ask: "report", ...range });
    setBusy(false);
    if (read) setReport({ kind, range, days: read.map(reportOf).toReversed() });
    else refuse("read");
  };

  const problemLine = (className: string) =>
    problem ? (
      <ProblemLine
        text={problem.text}
        signIn={problem.signIn ? signInPath : null}
        className={className}
        onClose={() => setProblem(null)}
      />
    ) : null;
  const started = paying !== null && paying.payments.length > 0;
  const back = (
    <IconButton
      directional
      icon={<ArrowLeft />}
      {...(paying
        ? {
            label: t(payStep === "choose" ? "pay.back" : "pay.backToWays"),
            disabled: busy || paying.sale !== null,
            onClick: () => {
              if (payStep !== "choose") {
                toStep("choose");
                return;
              }
              // Part of it was paid: it is on the list, with what is left.
              if (started) {
                setPaying(null);
                setDraft(newDraft(draft.kind));
                setFilter("unpaid");
                go("orders");
                return;
              }
              // Its bill again, as it was; one saved keeps its place in line.
              setDraft(paying.draft);
              setPaying(null);
              go("sale");
            },
          }
        : screen === "home"
          ? { href: "/home", label: t("home.exit") }
          : { label: t("home.back"), onClick: leave })}
    />
  );
  const pills = paying ? (
    paying.sale ? null : (
      <HeaderPill
        icon={<UserRoundPlus />}
        label={paying.draft.customer ?? t("customer.guest")}
        hint={t("customer.receiptName")}
        disabled={busy || started}
        onClick={() => setAsking("customer")}
      />
    )
  ) : screen === "sale" ? (
    <SalePills
      customer={draft.customer}
      discountPercent={draft.discountPercent}
      searching={searching}
      empty={draft.lines.length === 0}
      onCustomer={() => setAsking("customer")}
      onSearch={() => setSearching(!searching)}
      onDiscount={() => setAsking("discount")}
      onClear={() => {
        letGo(t("sale.cleared"), () => {}, heading);
        setDraft({ ...draft, lines: [], discountPercent: 0 });
      }}
    />
  ) : clockHref ? (
    <HeaderPill
      icon={<Fingerprint />}
      label={t("bar.clock")}
      href={clockHref}
    />
  ) : null;

  const saleTitle = kindTitle((paying?.draft ?? draft).kind);
  const openedBill = opened && opened.row.method === null ? opened : null;
  const openedSale = opened && opened.row.method !== null ? opened : null;
  const paidAgorot = openedBill?.sale
    ? openedBill.sale.totalAgorot - openedBill.sale.leftAgorot
    : 0;

  return (
    <RegisterFrame
      accent={accent}
      place={registerPlace(
        screen,
        paying ? (paying.sale ? "paid" : payStep) : null,
      )}
      quiet={paying !== null || screen !== "home"}
      exit={{ href: "/home", label: t("home.exit") }}
      back={back}
      eyebrow={
        paying
          ? saleTitle
          : screen === "sale"
            ? t(draft.revision > 0 ? "sale.savedBill" : "home.newSale")
            : `${dayText(day.today)} · ${business.name}`
      }
      title={
        paying
          ? t("pay.title")
          : screen === "sale"
            ? saleTitle
            : screen === "home"
              ? t("title")
              : t(`${screen}.title`)
      }
      headingRef={heading}
      pills={pills}
      dock={
        paying || screen === "sale" ? null : (
          <RegisterDock
            label={t("dock.label")}
            current={screen}
            onGo={go}
            items={[
              {
                key: "home" as const,
                label: t("dock.home"),
                icon: <ShoppingBag />,
              },
              {
                key: "orders" as const,
                label: t("orders.title"),
                icon: <ReceiptText />,
                count: {
                  value: waiting.length,
                  label: t("dock.waiting", { count: waiting.length }),
                },
              },
              ...(runs
                ? [
                    {
                      key: "reports" as const,
                      label: t("reports.title"),
                      icon: <ChartNoAxesColumn />,
                    },
                  ]
                : []),
            ]}
          />
        )
      }
      problem={problemLine("mx-6 mt-4 xl:mx-10")}
      overlays={
        <>
          {confirming}
          {asking === "customer" ? (
            <DetailsSheet
              details={paying?.draft ?? draft}
              asksGuests={(paying?.draft ?? draft).kind === "here"}
              needsName={paying !== null && settings.nameRule === "always"}
              onSave={(details) => {
                if (paying) {
                  setPaying({
                    ...paying,
                    draft: { ...paying.draft, ...details },
                    changed: true,
                  });
                } else setDraft({ ...draft, ...details });
                setAsking(null);
              }}
              onClose={() => setAsking(null)}
            />
          ) : null}
          {asking === "free" ? (
            <FreeItemSheet
              onAdd={(line) => {
                setDraft({ ...draft, lines: addLine(draft.lines, line) });
                setAsking(null);
              }}
              onClose={() => setAsking(null)}
            />
          ) : null}
          {asking === "discount" ? (
            <DiscountSheet
              percent={draft.discountPercent}
              onSave={(discountPercent) => {
                setDraft({ ...draft, discountPercent });
                setAsking(null);
              }}
              onClose={() => setAsking(null)}
            />
          ) : null}
          {naming ? (
            <NameSheet
              goOn={t(`name.${naming.to}`)}
              skips={settings.nameRule === "ask"}
              returnFocus={
                screen === "orders" ? () => heading.current : undefined
              }
              onName={(customer) => {
                setNaming(null);
                naming.goOn(customer);
              }}
              onClose={() => setNaming(null)}
            />
          ) : null}

          {openedBill && !paying ? (
            <OrderSheet
              bill={{
                id: openedBill.row.key,
                title: openedBill.row.title,
                at: openedBill.row.at,
                pending: 0,
                ...(openedBill.sale
                  ? draftOf(openedBill.sale)
                  : {
                      ...newDraft(openedBill.row.kind),
                      customer: openedBill.row.customer,
                    }),
              }}
              loading={openedBill.sale === null}
              closed={closed}
              paidAgorot={paidAgorot}
              onPay={() => {
                const { sale } = openedBill;
                if (!sale) return;
                setOpened(null);
                // One a payment was taken on goes on with the name it has.
                if (paidAgorot > 0) {
                  startPaying(draftOf(sale), false, paymentsOf(sale));
                  return;
                }
                named(sale.customer, "pay", (customer) =>
                  startPaying(
                    { ...draftOf(sale), customer },
                    customer !== sale.customer,
                  ),
                );
              }}
              onEdit={
                paidAgorot > 0
                  ? undefined
                  : () => {
                      if (!openedBill.sale) return;
                      setDraft(draftOf(openedBill.sale));
                      setOpened(null);
                      go("sale");
                    }
              }
              onCancel={
                runs && paidAgorot === 0
                  ? () => {
                      const { key } = openedBill.row;
                      setOpened(null);
                      cancelling.hold(key);
                      say(
                        t("orders.cancelled"),
                        () => {
                          cancelling.release();
                        },
                        heading,
                      );
                    }
                  : undefined
              }
              onClose={() => setOpened(null)}
            />
          ) : null}
          {openedSale ? (
            <SaleSheet
              key={openedSale.row.key}
              title={openedSale.row.title}
              sale={openedSale.sale ? saleAs(openedSale.sale) : null}
              closed={!runs || closed}
              busy={busy}
              problem={problemLine("mx-2 mb-3")}
              onRefund={(reason) => void refund(reason)}
              onClose={() => {
                setProblem(null);
                setOpened(null);
              }}
            />
          ) : null}

          {action ? (
            <DaySheet
              key={action}
              action={action}
              sums={sums}
              openBills={waiting.length}
              counted={lastCount}
              closedAt={day.closedAt ? Date.parse(day.closedAt) : null}
              busy={busy}
              problem={problemLine("")}
              onCount={(agorot) => {
                setCounted({ at: Date.now(), agorot });
                setAction(null);
                say(t("day.countSaid"));
              }}
              onDayClose={(agorot) => void closeDay(agorot)}
              onReopen={() => void reopenDay()}
              onClose={() => {
                setProblem(null);
                setAction(null);
              }}
            />
          ) : null}
          {dayEnd?.end === "opening" ? (
            <OpeningSheet
              counted={dayEnd.seen}
              usual={settings.openingAgorot}
              once={!runs}
              busy={busy}
              problem={problemLine("")}
              returnFocus={
                screen === "home" ? () => heading.current : undefined
              }
              onSave={(agorot) => void saveOpening(agorot)}
              onClose={() => {
                setProblem(null);
                setDayEnd(null);
              }}
            />
          ) : null}
          {dayEnd?.end === "leftOpen" ? (
            <DaySheet
              action="close"
              past={dayEnd.sums.day}
              sums={daySumsOf(dayEnd.sums, dayEnd.sums.openingAgorot)}
              openBills={0}
              counted={null}
              closedAt={null}
              busy={busy}
              problem={problemLine("")}
              returnFocus={
                screen === "home" ? () => heading.current : undefined
              }
              onCount={() => {}}
              onDayClose={(agorot) => void closeLeftOpen(agorot)}
              onReopen={() => {}}
              onClose={() => {
                setProblem(null);
                setDayEnd(null);
              }}
            />
          ) : null}
          {report && runs ? (
            <ReportSheet {...report} onClose={() => setReport(null)} />
          ) : null}

          <StatusToast
            message={said?.text ?? null}
            stamp={said?.stamp}
            duration={said?.undo ? 8000 : 5000}
            focusAction={said?.undo != null && said.after != null}
            onWaitingChange={(held) =>
              held ? cancelling.pause() : cancelling.resume()
            }
            onFocusLeave={() =>
              (said?.after ?? heading).current?.focus({ preventScroll: true })
            }
            action={
              said?.undo
                ? {
                    label: t("undo"),
                    onClick: () => {
                      said.undo?.();
                      setSaid(null);
                    },
                  }
                : null
            }
          />
        </>
      }
    >
      {paying ? (
        <main className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col px-6 pt-4 pb-6 xl:px-10">
          <PayView
            key={paying.draft.key}
            lines={paying.draft.lines}
            discountPercent={paying.draft.discountPercent}
            guests={Math.max(2, paying.draft.guests)}
            payments={paying.payments}
            sale={paying.sale}
            step={payStep}
            tiles={TILES}
            busy={busy}
            securing={securing}
            landing={stepHeading}
            onStep={(step) => void toPayStep(step)}
            onPaid={takePayment}
            onCancel={runs ? (key) => void cancelPayment(key) : undefined}
            onLater={() => void save(paying.draft)}
            onDone={donePaying}
          />
        </main>
      ) : screen === "sale" ? (
        <main className="register-in flex flex-1 flex-col">
          <SaleView
            menu={menu}
            lines={draft.lines}
            discountPercent={draft.discountPercent}
            searching={searching}
            closed={closed}
            busy={busy}
            onAdd={(line) =>
              setDraft((one) => ({ ...one, lines: addLine(one.lines, line) }))
            }
            onFreeItem={() => setAsking("free")}
            onQuantity={(id, quantity) =>
              setDraft((one) => ({
                ...one,
                lines: one.lines.map((line) =>
                  line.id === id ? { ...line, quantity } : line,
                ),
              }))
            }
            onRemove={(id) => {
              const at = draft.lines.findIndex((line) => line.id === id);
              const removed: BillLine | undefined = draft.lines[at];
              if (!removed) return;
              setDraft({
                ...draft,
                lines: draft.lines.filter((line) => line.id !== id),
              });
              say(
                t("sale.removed", { name: removed.name }),
                () =>
                  setDraft((one) => ({
                    ...one,
                    lines: one.lines.toSpliced(at, 0, removed),
                  })),
                heading,
              );
            }}
            onSave={() =>
              named(draft.customer, "later", (customer) => {
                const bill = { ...draft, customer };
                setDraft(bill);
                void save(bill);
              })
            }
            onPay={() =>
              named(draft.customer, "pay", (customer) => {
                const bill = { ...draft, customer };
                setDraft(bill);
                startPaying(bill, true);
              })
            }
          />
        </main>
      ) : (
        <main
          key={screen}
          className="register-in mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-5 px-6 pt-4 pb-28 xl:px-10"
        >
          {screen === "home" ? (
            <HomeView
              preparing={null}
              ready={waiting.length}
              leftOpen={
                leftOpen
                  ? {
                      label:
                        leftOpen.day ===
                        presetRange("yesterday", day.today).from
                          ? t("home.yesterdayOpen")
                          : t("day.leftOpen", { day: dayText(leftOpen.day) }),
                      onClick: () =>
                        setDayEnd({ end: "leftOpen", sums: leftOpen }),
                    }
                  : null
              }
              onOpening={day.asksOpening && !closed ? openOpening : undefined}
              note={t("home.note")}
              onOrders={(next) => {
                setFilter(next);
                go("orders");
              }}
              onSale={(kind) => {
                setDraft(newDraft(kind));
                go("sale");
              }}
            />
          ) : null}
          {screen === "orders" ? (
            <OrdersView
              orders={orders}
              day={past?.day ?? day.today}
              today={day.today}
              filter={filter}
              filters={FILTERS}
              onFilter={setFilter}
              onDay={runs ? (to) => void goToDay(to) : undefined}
              onOpen={(key) => void open(key)}
            />
          ) : null}
          {screen === "reports" && runs ? (
            <ReportsView
              today={day.today}
              closedAt={day.closedAt ? Date.parse(day.closedAt) : null}
              countedAt={lastCount?.at ?? null}
              opening={
                closed || day.openingAgorot === null
                  ? undefined
                  : {
                      agorot: opening,
                      counted: day.openingSet,
                      onClick: openOpening,
                    }
              }
              actions={ACTIONS}
              busy={busy}
              onReport={(kind, range) => void showReport(kind, range)}
              onAction={setAction}
              onSettings={
                settingsHref ? () => router.push(settingsHref) : undefined
              }
            />
          ) : null}
        </main>
      )}
    </RegisterFrame>
  );
}
