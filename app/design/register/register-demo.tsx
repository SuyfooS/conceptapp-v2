"use client";

import { BRAND_TOKENS } from "@domain/color";
import {
  addLine,
  addPayment,
  type BillLine,
  daySums,
  leftAgorot,
  type NameRule,
  type Payment,
  paidBy,
  recordSale,
  recordWhole,
  refundSale,
  type Sale,
  type SaleKind,
  toPayAgorot,
} from "@domain/register";
import { type DayRange, dayReport } from "@domain/register-report";
import { ISRAEL_TIME_ZONE } from "@domain/shabbat";
import { accentProps } from "@ui/accent";
import { IconButton } from "@ui/icon-button";
import { HeaderPill, RegisterDock } from "@ui/register";
import { StatusToast } from "@ui/status-toast";
import {
  ArrowLeft,
  ChartNoAxesColumn,
  Fingerprint,
  Inbox,
  ReceiptText,
  ShoppingBag,
  UserRoundPlus,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type RefObject, useEffect, useRef, useState } from "react";
import { newId } from "../../(app)/orders/new-id";
import {
  type Counted,
  type DayAction,
  DaySheet,
} from "../../(register)/register/day-sheets";
import { HomeView } from "../../(register)/register/home-view";
import {
  type OrderFilter,
  type OrderRow,
  OrdersView,
} from "../../(register)/register/orders-view";
import { useRegisterWords } from "../../(register)/register/parts";
import {
  type PayStep,
  type PayTile,
  PayView,
} from "../../(register)/register/pay-view";
import {
  type RegisterFacts,
  RegisterFactsContext,
} from "../../(register)/register/register-facts";
import {
  RegisterFrame,
  type RegisterScreen,
  registerPlace,
  SalePills,
} from "../../(register)/register/register-frame";
import {
  type ReportKind,
  ReportSheet,
} from "../../(register)/register/report-sheet";
import { ReportsView } from "../../(register)/register/reports-view";
import { SaleSheet } from "../../(register)/register/sale-sheet";
import {
  type Details,
  DetailsSheet,
  DiscountSheet,
  FreeItemSheet,
  NameSheet,
  OrderSheet,
  SettingsSheet,
} from "../../(register)/register/sale-sheets";
import { SaleView } from "../../(register)/register/sale-view";
import {
  DEMO_DAY,
  DEMO_START,
  demoBills,
  demoCart,
  demoCounted,
  demoDays,
  demoDrawer,
  demoMenu,
  demoSales,
  demoSalesOf,
  OPENING_AGOROT,
  VAT_PERCENT,
} from "./data";

const FACTS: RegisterFacts = {
  timeZone: ISRAEL_TIME_ZONE,
  runs: true,
  vatPercent: VAT_PERCENT,
  sample: true,
};

const TILES: readonly PayTile[] = ["card", "cash", "typed", "meal", "later"];

/** A sale being built at the register. */
type Draft = Details & {
  kind: SaleKind;
  lines: readonly BillLine[];
  discountPercent: number;
};

/** A payment on its way: its own key, so it is written once. */
type Paying = Draft & {
  key: string;
  /** The order it pays, or null for the sale built here. */
  order: string | null;
  title: string;
  /** Taken so far; the sale is written once they come to its total. */
  payments: readonly Payment[];
};

type Naming = {
  to: "pay" | "later";
  goOn: (customer: string | null) => void;
};

type Said = {
  text: string;
  stamp: string;
  undo: (() => void) | null;
  /** What was pressed is gone: the focus goes to the undo, and from it here. */
  after: RefObject<HTMLHeadingElement | null> | null;
};

const accent = accentProps(BRAND_TOKENS);

const emptyDraft = (kind: SaleKind): Draft => ({
  kind,
  customer: null,
  lines: [],
  discountPercent: 0,
  guests: 1,
  note: "",
});

const OPENS: Record<string, RegisterScreen> = {
  orders: "orders",
  order: "orders",
  refund: "orders",
  sale: "sale",
  discount: "sale",
  pay: "sale",
  cash: "sale",
  part: "sale",
  declined: "sale",
  paid: "sale",
  reports: "reports",
  report: "reports",
  closing: "reports",
  closed: "reports",
};

/**
 * The register's sample, whole: its first screen, the day's orders, a sale,
 * and the reports with the day's close. Everything is in memory, and a
 * reload starts again. It is made for a tablet and a computer: a phone says
 * so instead. `?state=` opens it on one screen (`OPENS`).
 */
export function RegisterDemo() {
  return (
    <RegisterFactsContext value={FACTS}>
      <Demo />
    </RegisterFactsContext>
  );
}

function Demo() {
  const own = useTranslations("design.register");
  const { t, day, shekels } = useRegisterWords();
  const [state] = useState(useSearchParams().get("state"));
  const [screen, setScreen] = useState<RegisterScreen>(
    OPENS[state ?? ""] ?? "home",
  );
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [bills, setBills] = useState(demoBills);
  const [draft, setDraft] = useState<Draft>(() => ({
    ...emptyDraft("here"),
    lines: OPENS[state ?? ""] === "sale" ? demoCart() : [],
  }));
  /** The next sale built here, for its title. */
  const [number, setNumber] = useState(1);
  const [sales, setSales] = useState(() =>
    state === "paid"
      ? recordWhole(demoSales(), {
          ...emptyDraft("here"),
          key: "opened",
          title: t("sale.title", { kind: t("kinds.here"), number: 1 }),
          at: DEMO_START,
          method: "cash",
          receivedAgorot: 10_000,
          lines: demoCart(),
        })
      : demoSales(),
  );
  const [counted, setCounted] = useState<Counted | null>(() =>
    state === "closed"
      ? { at: DEMO_START, agorot: demoCounted(demoSales()) }
      : null,
  );
  const [closedAt, setClosedAt] = useState<number | null>(
    state === "closed" ? DEMO_START : null,
  );
  const saleTitle = t("sale.title", { kind: t(`kinds.${draft.kind}`), number });
  const [paying, setPaying] = useState<Paying | null>(() =>
    state === "pay" ||
    state === "cash" ||
    state === "part" ||
    state === "declined" ||
    state === "paid"
      ? {
          ...draft,
          key: "opened",
          order: null,
          title: saleTitle,
          payments:
            state === "part"
              ? [
                  {
                    key: "half",
                    method: "card",
                    amountAgorot: 4700,
                    receivedAgorot: 4700,
                  },
                ]
              : [],
        }
      : null,
  );
  const [openBill, setOpenBill] = useState<string | null>(
    state === "order" ? "delivery-1" : null,
  );
  /** A sale opened from the list, and whether its day is over. */
  const [viewed, setViewed] = useState<{ sale: Sale; past: boolean } | null>(
    () => {
      const sale = demoSales().find((one) => one.key === "demo-4");
      return state === "refund" && sale ? { sale, past: false } : null;
    },
  );
  const [asking, setAsking] = useState<
    "customer" | "free" | "discount" | "settings" | null
  >(state === "discount" ? "discount" : null);
  const [nameRule, setNameRule] = useState<NameRule>("always");
  /** A bill that ended and waits for its customer's name to go on. */
  const [naming, setNaming] = useState<Naming | null>(null);
  const [action, setAction] = useState<DayAction | null>(
    state === "closing" || state === "closed" ? "close" : null,
  );
  const [report, setReport] = useState<{
    kind: ReportKind;
    range: DayRange;
  } | null>(
    state === "report"
      ? { kind: "sales", range: { from: "2026-11-15", to: DEMO_DAY } }
      : null,
  );
  /** The day the orders are read for. */
  const [ordersDay, setOrdersDay] = useState(DEMO_DAY);
  const [searching, setSearching] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  // The demo's clock: 20:42 as it opened, moving with real time.
  const opened = useRef(0);
  useEffect(() => {
    opened.current = Date.now();
  }, []);
  const now = () => DEMO_START + (Date.now() - opened.current);

  const [payStep, setPayStep] = useState<PayStep>(
    state === "declined" || state === "cash" ? state : "choose",
  );

  const heading = useRef<HTMLHeadingElement>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const land = (on = heading) =>
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      on.current?.focus({ preventScroll: true });
    });
  const go = (to: RegisterScreen) => {
    setScreen(to);
    setSearching(false);
    land();
  };
  const say = (
    text: string,
    undo: Said["undo"] = null,
    after: Said["after"] = null,
  ) => setSaid({ text, stamp: newId(), undo, after });

  const waiting = bills.find((bill) => bill.id === openBill) ?? null;
  const paidSale = paying
    ? (sales.find((sale) => sale.key === paying.key) ?? null)
    : null;
  const preparing = bills.filter((bill) => bill.pending > 0).length;

  /** Empties the sale and offers it back, as it was. */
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
      letGo(t("sale.left"), () => go("sale"));
      setDraft(emptyDraft(draft.kind));
    }
    go("home");
  };

  /** A payment over: its order or sale is done with. */
  const donePaying = () => {
    if (paying?.order) {
      setBills((open) => open.filter((bill) => bill.id !== paying.order));
    } else {
      setDraft(emptyDraft(draft.kind));
      setNumber(number + 1);
      go("home");
    }
    setPaying(null);
    land();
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
    if (customer !== null || nameRule === "never") goOn(customer);
    else setNaming({ to, goOn });
  };
  const saveForLater = (customer: string | null) => {
    setBills((open) => [
      {
        ...draft,
        customer,
        id: newId(),
        title: saleTitle,
        at: now(),
        pending: 0,
      },
      ...open,
    ]);
    setNumber(number + 1);
    setDraft(emptyDraft(draft.kind));
    setFilter("unpaid");
    go("orders");
    say(t("sale.saved", { title: saleTitle }));
  };
  const takePayment = (one: Payment): boolean => {
    if (!paying) return false;
    const total = toPayAgorot(paying.lines, paying.discountPercent);
    const payments = addPayment(paying.payments, total, one);
    if (payments === paying.payments) return false;
    const next = { ...paying, payments };
    setPaying(next);
    toStep("choose");
    const left = leftAgorot(total, payments);
    if (left === 0) {
      setSales(recordSale(sales, { ...next, at: now() }));
      return true;
    }
    const back = one.receivedAgorot - one.amountAgorot;
    say(
      back > 0
        ? t("pay.partWithChange", { back: shekels(back), left: shekels(left) })
        : t("pay.part", { left: shekels(left) }),
    );
    return true;
  };
  const startPaying = (to: Omit<Paying, "key" | "payments">) => {
    setPaying({ ...to, key: newId(), payments: [] });
    setPayStep("choose");
    land();
  };
  const back = (
    <IconButton
      directional
      icon={<ArrowLeft />}
      {...(paying
        ? {
            label: t(payStep === "cash" ? "pay.backToWays" : "pay.back"),
            disabled:
              payStep === "terminal" ||
              paidSale !== null ||
              (payStep !== "cash" && paying.payments.length > 0),
            onClick: () => {
              if (payStep === "cash") {
                toStep("choose");
                return;
              }
              setPaying(null);
              land();
            },
          }
        : screen === "home"
          ? { href: "/design/order-taking", label: own("back") }
          : { label: t("home.back"), onClick: leave })}
    />
  );
  const daySales = ordersDay === DEMO_DAY ? sales : demoSalesOf(ordersDay);
  const orders: OrderRow[] = [
    ...(ordersDay === DEMO_DAY ? bills : []).map(
      (bill): OrderRow => ({
        ...bill,
        key: bill.id,
        totalAgorot: toPayAgorot(bill.lines, bill.discountPercent),
        method: null,
        state: bill.pending > 0 ? "preparing" : "ready",
      }),
    ),
    ...daySales.map(
      (sale): OrderRow => ({
        ...sale,
        method: paidBy(sale),
        state: sale.refund ? "refunded" : "paid",
      }),
    ),
  ];
  const today = `${day(DEMO_DAY)} · ${t("bar.place")}, ${t("bar.main")}`;
  const titles = {
    home: t("title"),
    orders: t("orders.title"),
    reports: t("reports.title"),
    sale: saleTitle,
  };

  const pills = paying ? (
    paidSale ? null : (
      <HeaderPill
        icon={<UserRoundPlus />}
        label={paying.customer ?? t("customer.guest")}
        hint={t("customer.receiptName")}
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
  ) : (
    <>
      <HeaderPill
        icon={<Fingerprint />}
        label={t("bar.clock")}
        href="/design/shell/clock"
      />
      <HeaderPill
        icon={<Inbox />}
        label={t("bar.drawer")}
        onClick={() => say(t("bar.drawerSaid"))}
      />
    </>
  );

  return (
    <RegisterFrame
      accent={accent}
      place={registerPlace(
        screen,
        paying ? (paidSale ? "paid" : payStep) : null,
      )}
      quiet={paying !== null || screen !== "home"}
      exit={{ href: "/design/order-taking", label: own("back") }}
      back={back}
      eyebrow={
        paying ? paying.title : screen === "sale" ? t("home.newSale") : today
      }
      title={paying ? t("pay.title") : titles[screen]}
      headingRef={heading}
      pills={pills}
      dock={
        paying || screen === "sale" ? null : (
          <RegisterDock
            label={t("dock.label")}
            current={screen}
            onGo={go}
            items={[
              { key: "home", label: t("dock.home"), icon: <ShoppingBag /> },
              {
                key: "orders",
                label: t("orders.title"),
                icon: <ReceiptText />,
                count: {
                  value: bills.length,
                  label: t("dock.waiting", { count: bills.length }),
                },
              },
              {
                key: "reports",
                label: t("reports.title"),
                icon: <ChartNoAxesColumn />,
              },
            ]}
          />
        )
      }
      overlays={
        <>
          {asking === "customer" ? (
            <DetailsSheet
              details={paying ?? draft}
              asksGuests={(paying ?? draft).kind === "here"}
              onSave={(details) => {
                if (paying) setPaying({ ...paying, ...details });
                if (!paying?.order) setDraft({ ...draft, ...details });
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

          {asking === "settings" ? (
            <SettingsSheet
              nameRule={nameRule}
              onSave={(rule) => {
                setNameRule(rule);
                setAsking(null);
                say(t("settings.saved"));
              }}
              onClose={() => setAsking(null)}
            />
          ) : null}
          {naming ? (
            <NameSheet
              goOn={t(`name.${naming.to}`)}
              skips={nameRule === "ask"}
              // An order's own sheet, which asked, is gone.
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

          {waiting && !paying ? (
            <OrderSheet
              bill={waiting}
              closed={closedAt !== null}
              onPay={() => {
                setOpenBill(null);
                named(waiting.customer, "pay", (customer) => {
                  setBills((open) =>
                    open.map((bill) =>
                      bill.id === waiting.id ? { ...bill, customer } : bill,
                    ),
                  );
                  startPaying({ ...waiting, customer, order: waiting.id });
                });
              }}
              onClose={() => setOpenBill(null)}
            />
          ) : null}

          {viewed ? (
            <SaleSheet
              key={viewed.sale.key}
              sale={viewed.sale}
              title={viewed.sale.title}
              closed={viewed.past || closedAt !== null}
              refunding={state === "refund" && viewed.sale.key === "demo-4"}
              onRefund={(reason) => {
                const at = now();
                setSales((written) =>
                  refundSale(written, viewed.sale.key, { reason, at }),
                );
                setViewed(null);
                say(t("refund.said", { title: viewed.sale.title }));
              }}
              onClose={() => setViewed(null)}
            />
          ) : null}

          {action ? (
            <DaySheet
              key={action}
              action={action}
              sums={daySums(sales, OPENING_AGOROT)}
              openBills={bills.length}
              counted={counted}
              closedAt={closedAt}
              onCount={(agorot) => {
                setCounted({ at: now(), agorot });
                setAction(null);
                say(t("day.countSaid"));
              }}
              onDayClose={(agorot) => {
                const before = counted;
                setCounted({ at: now(), agorot });
                setClosedAt(now());
                setAction(null);
                say(t("day.closedSaid"), () => {
                  setClosedAt(null);
                  setCounted(before);
                });
              }}
              onReopen={() => {
                setClosedAt(null);
                setAction(null);
              }}
              onClose={() => setAction(null)}
            />
          ) : null}

          {report ? (
            <ReportSheet
              {...report}
              days={[
                ...demoDays(),
                dayReport(
                  DEMO_DAY,
                  sales,
                  closedAt && counted
                    ? counted.agorot - demoDrawer(sales)
                    : null,
                ),
              ]}
              onClose={() => setReport(null)}
            />
          ) : null}

          <StatusToast
            message={said?.text ?? null}
            stamp={said?.stamp}
            duration={said?.undo ? 8000 : 4000}
            focusAction={said?.after != null}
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
            key={paying.key}
            lines={paying.lines}
            discountPercent={paying.discountPercent}
            guests={Math.max(2, paying.guests)}
            payments={paying.payments}
            sale={paidSale}
            step={payStep}
            tiles={TILES}
            landing={stepHeading}
            onStep={toStep}
            onPaid={takePayment}
            onCancel={(key) => {
              setPaying({
                ...paying,
                payments: paying.payments.filter((one) => one.key !== key),
              });
              say(
                t("pay.cancelled"),
                () =>
                  setPaying((now) =>
                    now?.key === paying.key
                      ? { ...now, payments: paying.payments }
                      : now,
                  ),
                stepHeading,
              );
            }}
            onLater={() => {
              setPaying(null);
              if (paying.order === null) saveForLater(paying.customer);
              else {
                say(t("sale.saved", { title: paying.title }));
                land();
              }
            }}
            onDone={donePaying}
          />
        </main>
      ) : screen === "sale" ? (
        <main className="register-in flex flex-1 flex-col">
          <SaleView
            menu={demoMenu}
            lines={draft.lines}
            discountPercent={draft.discountPercent}
            searching={searching}
            closed={closedAt !== null}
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
              const removed = draft.lines[at];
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
            onSave={() => named(draft.customer, "later", saveForLater)}
            onPay={() =>
              named(draft.customer, "pay", (customer) => {
                setDraft({ ...draft, customer });
                startPaying({
                  ...draft,
                  customer,
                  order: null,
                  title: saleTitle,
                });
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
              preparing={preparing}
              ready={bills.length - preparing}
              note={own("subtitle")}
              onOrders={(next) => {
                setFilter(next);
                go("orders");
              }}
              onSale={(kind) => {
                setDraft(emptyDraft(kind));
                go("sale");
              }}
            />
          ) : null}
          {screen === "orders" ? (
            <OrdersView
              orders={orders}
              day={ordersDay}
              today={DEMO_DAY}
              filter={filter}
              onFilter={setFilter}
              onDay={setOrdersDay}
              onOpen={(key) => {
                const sale = daySales.find((one) => one.key === key);
                if (sale) setViewed({ sale, past: ordersDay !== DEMO_DAY });
                else setOpenBill(key);
              }}
            />
          ) : null}
          {screen === "reports" ? (
            <ReportsView
              today={DEMO_DAY}
              closedAt={closedAt}
              countedAt={counted?.at ?? null}
              onReport={(kind, range) => setReport({ kind, range })}
              onAction={setAction}
              onSettings={() => setAsking("settings")}
            />
          ) : null}
        </main>
      )}
    </RegisterFrame>
  );
}
