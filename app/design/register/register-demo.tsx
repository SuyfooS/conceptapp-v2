"use client";

import { accentTokens } from "@domain/color";
import {
  addLine,
  type BillLine,
  recordSale,
  refundSale,
  type Sale,
  type SaleKind,
  toPayAgorot,
} from "@domain/register";
import { type DayRange, dayReport } from "@domain/register-report";
import { accentProps } from "@ui/accent";
import { Button } from "@ui/button";
import { EmptyState } from "@ui/empty-state";
import { IconButton } from "@ui/icon-button";
import { BarPill, BarPlace, RegisterBar } from "@ui/register";
import { StatusToast } from "@ui/status-toast";
import {
  Armchair,
  ArrowLeft,
  BadgePercent,
  Eraser,
  Fingerprint,
  Headset,
  Inbox,
  Moped,
  Search,
  ShoppingBag,
  TabletSmartphone,
  UserRoundPlus,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { newId } from "../../(app)/orders/new-id";
import {
  DEMO_ACCENT,
  DEMO_DAY,
  DEMO_START,
  demoBills,
  demoCart,
  demoCounted,
  demoDays,
  demoDrawer,
  demoSales,
} from "./data";
import { type Counted, type DayAction, DaySheet } from "./day-sheets";
import { HomeView } from "./home-view";
import { type OrderFilter, OrdersView } from "./orders-view";
import { ltr, useRegisterWords } from "./parts";
import { PaySheet } from "./pay-sheet";
import { type ReportKind, ReportSheet } from "./report-sheet";
import { ReportsView } from "./reports-view";
import { SaleSheet } from "./sale-sheet";
import {
  CustomerSheet,
  DiscountSheet,
  FreeItemSheet,
  OrderSheet,
} from "./sale-sheets";
import { SaleView } from "./sale-view";

type Screen = "home" | "orders" | "sale" | "reports";

/** A sale being built at the register. */
type Draft = {
  kind: SaleKind;
  customer: string | null;
  lines: readonly BillLine[];
  discountPercent: number;
};

/** A payment on its way: its own key, so it is written once. */
type Paying = Draft & {
  key: string;
  /** The order it pays, or null for the sale built here. */
  order: string | null;
  title: string;
};

type Said = { text: string; stamp: string; undo: (() => void) | null };

const accent = accentProps(accentTokens(DEMO_ACCENT));

const KIND_ICONS: Record<SaleKind, ReactNode> = {
  here: <Armchair />,
  pickup: <ShoppingBag />,
  phone: <Headset />,
  delivery: <Moped />,
};

const emptyDraft = (kind: SaleKind): Draft => ({
  kind,
  customer: null,
  lines: [],
  discountPercent: 0,
});

const OPENS: Record<string, Screen> = {
  orders: "orders",
  order: "orders",
  refund: "orders",
  sale: "sale",
  discount: "sale",
  pay: "sale",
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
  const { t, time } = useRegisterWords();
  const [state] = useState(useSearchParams().get("state"));
  const [screen, setScreen] = useState<Screen>(OPENS[state ?? ""] ?? "home");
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
      ? recordSale(demoSales(), {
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
    state === "pay" || state === "declined" || state === "paid"
      ? { ...draft, key: "opened", order: null, title: saleTitle }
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
  const [asking, setAsking] = useState<"customer" | "free" | "discount" | null>(
    state === "discount" ? "discount" : null,
  );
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
  const [searching, setSearching] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  // The demo's clock: 20:42 as it opened, moving with real time.
  const opened = useRef(0);
  useEffect(() => {
    opened.current = Date.now();
  }, []);
  const now = () => DEMO_START + (Date.now() - opened.current);

  const heading = useRef<HTMLHeadingElement>(null);
  const land = () =>
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      heading.current?.focus({ preventScroll: true });
    });
  const go = (to: Screen) => {
    setScreen(to);
    setSearching(false);
    land();
  };
  const say = (text: string, undo: Said["undo"] = null) =>
    setSaid({ text, stamp: newId(), undo });

  const waiting = bills.find((bill) => bill.id === openBill) ?? null;
  const paidSale = paying
    ? (sales.find((sale) => sale.key === paying.key) ?? null)
    : null;
  const preparing = bills.filter((bill) => bill.pending > 0).length;

  /** Empties the sale and offers it back, as it was. */
  const letGo = (words: string, back: () => void) => {
    if (draft.lines.length === 0) return;
    say(words, () => {
      setDraft(draft);
      back();
    });
  };
  const leave = () => {
    if (screen === "sale") {
      letGo(t("sale.left"), () => go("sale"));
      setDraft(emptyDraft(draft.kind));
    }
    go("home");
  };

  const round = "bg-surface text-accent hover:bg-surface-2";
  const back =
    screen === "home" ? (
      <IconButton
        href="/design/order-taking"
        label={t("back")}
        directional
        icon={<ArrowLeft />}
        className={round}
      />
    ) : (
      <IconButton
        label={t("home.back")}
        directional
        icon={<ArrowLeft />}
        className={round}
        onClick={leave}
      />
    );

  return (
    <div {...accent} className="min-h-dvh bg-bg">
      <main className="flex min-h-dvh flex-col justify-center md:hidden">
        <EmptyState
          icon={<TabletSmartphone />}
          title={t("small.title")}
          body={t("small.body")}
        >
          <Button asChild variant="secondary">
            <Link href="/design/order-taking">{t("back")}</Link>
          </Button>
        </EmptyState>
      </main>
      <div className="flex min-h-dvh flex-col max-md:hidden">
        {screen === "sale" ? (
          <RegisterBar
            start={
              <>
                {back}
                <BarPill
                  icon={<UserRoundPlus />}
                  label={draft.customer ?? t("customer.guest")}
                  hint={t(draft.customer ? "customer.change" : "customer.add")}
                  onClick={() => setAsking("customer")}
                />
                <p className="flex min-h-12 items-center gap-2.5 rounded-full bg-surface py-1 ps-3 pe-4 text-ink">
                  <span
                    aria-hidden="true"
                    className="text-accent [&_svg]:size-6"
                  >
                    {KIND_ICONS[draft.kind]}
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="font-semibold text-base">
                      {t(`kinds.${draft.kind}`)}
                    </span>
                    <span className="text-ink-2 text-sm">
                      {ltr(time(DEMO_START))}
                    </span>
                  </span>
                </p>
              </>
            }
            center={
              <>
                <BarPill
                  icon={<Search />}
                  label={t(searching ? "sale.searchClose" : "sale.searchOpen")}
                  onClick={() => setSearching(!searching)}
                />
                <BarPill
                  icon={<BadgePercent />}
                  label={
                    draft.discountPercent > 0
                      ? t("discount.percent", {
                          percent: draft.discountPercent,
                        })
                      : t("discount.open")
                  }
                  onClick={() => setAsking("discount")}
                />
                <BarPill
                  icon={<Eraser />}
                  label={t("sale.clear")}
                  disabled={draft.lines.length === 0}
                  onClick={() => {
                    letGo(t("sale.cleared"), () => {});
                    setDraft({ ...draft, lines: [], discountPercent: 0 });
                  }}
                />
              </>
            }
          />
        ) : (
          <RegisterBar
            start={back}
            center={
              <>
                <BarPill
                  icon={<Fingerprint />}
                  label={t("bar.clock")}
                  href="/design/shell/clock"
                />
                <BarPill
                  icon={<Inbox />}
                  label={t("bar.drawer")}
                  onClick={() => say(t("bar.drawerSaid"))}
                />
              </>
            }
            end={
              <BarPlace
                number={1}
                numberLabel={t("bar.number")}
                name={t("bar.place")}
                detail={t("bar.main")}
              />
            }
          />
        )}

        {screen === "sale" ? (
          <main className="flex flex-1 flex-col">
            <h1
              ref={heading}
              tabIndex={-1}
              data-focus-landing=""
              className="sr-only"
            >
              {t("sale.heading")}
            </h1>
            <SaleView
              title={saleTitle}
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
                say(t("sale.removed", { name: removed.name }), () =>
                  setDraft((one) => ({
                    ...one,
                    lines: one.lines.toSpliced(at, 0, removed),
                  })),
                );
              }}
              onSave={() => {
                setBills((open) => [
                  {
                    ...draft,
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
              }}
              onPay={() =>
                setPaying({
                  ...draft,
                  key: newId(),
                  order: null,
                  title: saleTitle,
                })
              }
            />
          </main>
        ) : (
          <main className="mx-auto flex w-full max-w-[96rem] flex-1 flex-col gap-5 px-6 py-6 xl:px-10 xl:py-8">
            {screen === "home" ? (
              <>
                <h1
                  ref={heading}
                  tabIndex={-1}
                  data-focus-landing=""
                  className="sr-only"
                >
                  {t("title")}
                </h1>
                <HomeView
                  preparing={preparing}
                  ready={bills.length - preparing}
                  onOrders={(next) => {
                    setFilter(next);
                    go("orders");
                  }}
                  onReports={() => go("reports")}
                  onSale={(kind) => {
                    setDraft(emptyDraft(kind));
                    go("sale");
                  }}
                />
              </>
            ) : null}
            {screen === "orders" ? (
              <OrdersView
                bills={bills}
                sales={sales}
                filter={filter}
                onFilter={setFilter}
                headingRef={heading}
                onBill={setOpenBill}
                onSale={(sale, day) =>
                  setViewed({ sale, past: day !== DEMO_DAY })
                }
              />
            ) : null}
            {screen === "reports" ? (
              <ReportsView
                headingRef={heading}
                closedAt={closedAt}
                countedAt={counted?.at ?? null}
                onReport={(kind, range) => setReport({ kind, range })}
                onAction={setAction}
              />
            ) : null}
          </main>
        )}
      </div>

      {asking === "customer" ? (
        <CustomerSheet
          customer={draft.customer}
          onSave={(customer) => {
            setDraft({ ...draft, customer });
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

      {waiting && !paying ? (
        <OrderSheet
          bill={waiting}
          closed={closedAt !== null}
          onPay={() => {
            setPaying({ ...waiting, key: newId(), order: waiting.id });
            setOpenBill(null);
          }}
          onClose={() => setOpenBill(null)}
        />
      ) : null}

      {paying ? (
        <PaySheet
          key={paying.key}
          open
          title={paying.title}
          totalAgorot={toPayAgorot(paying.lines, paying.discountPercent)}
          sale={paidSale}
          opensOn={
            state === "declined" && paying.key === "opened"
              ? "declined"
              : "choose"
          }
          onPaid={(method, receivedAgorot) => {
            const at = now();
            setSales((written) =>
              recordSale(written, { ...paying, method, receivedAgorot, at }),
            );
          }}
          onClose={() => {
            if (paidSale) {
              if (paying.order === null) {
                setDraft(emptyDraft(draft.kind));
                setNumber(number + 1);
                go("home");
              } else {
                setBills((open) =>
                  open.filter((bill) => bill.id !== paying.order),
                );
                land();
              }
            }
            setPaying(null);
          }}
        />
      ) : null}

      {viewed ? (
        <SaleSheet
          key={viewed.sale.key}
          sale={viewed.sale}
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
          sales={sales}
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
              closedAt && counted ? counted.agorot - demoDrawer(sales) : null,
            ),
          ]}
          onClose={() => setReport(null)}
        />
      ) : null}

      <StatusToast
        message={said?.text ?? null}
        stamp={said?.stamp}
        duration={said?.undo ? 8000 : 4000}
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
    </div>
  );
}
