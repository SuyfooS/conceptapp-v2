"use client";

import { ACCENT_PRESETS, accentTokens, BRAND } from "@domain/color";
import {
  addLine,
  type BillLine,
  billAgorot,
  billCount,
  recordSale,
  refundSale,
} from "@domain/register";
import { accentProps } from "@ui/accent";
import { Button } from "@ui/button";
import { cn } from "@ui/cn";
import { EmptyState } from "@ui/empty-state";
import { floatingButtonClass } from "@ui/floating-action";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader } from "@ui/page";
import { glowClass } from "@ui/page-glow";
import { Segmented } from "@ui/segmented";
import { StatusToast } from "@ui/status-toast";
import { CircleCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { newId } from "../../(app)/orders/new-id";
import { BillPanel } from "./bill-panel";
import {
  DEMO_START,
  demoBills,
  demoCart,
  demoCounted,
  demoSales,
} from "./data";
import { type DayClose, DayView } from "./day-view";
import { Money, useRegisterWords } from "./parts";
import { PaySheet } from "./pay-sheet";
import { SaleItems } from "./sale-items";
import { SaleSheet } from "./sale-sheet";

type Tab = "orders" | "sale" | "day";

/** A payment on its way: its own key, so it is written once. */
type Paying = {
  key: string;
  /** The order it pays, or null for the sale built here. */
  order: string | null;
  title: string;
  lines: readonly BillLine[];
};

type Said = { text: string; stamp: string; undo: (() => void) | null };

const accent = accentProps(accentTokens(ACCENT_PRESETS[0]?.hex ?? BRAND));

const DAY_STATES = ["day", "closed", "refund"];
const SALE_STATES = ["sale", "bill", "pay", "declined", "paid"];

/**
 * The register's sample, whole: the orders waiting to be paid, a sale at the
 * counter, and the day. Everything is in memory, and a reload starts again.
 * `?state=` opens it on one screen: `sale` with a bill half built, `bill`
 * the same bill on a phone, `pay`, `declined` and `paid` its payment,
 * `day`, `closed` and `refund`.
 */
export function RegisterDemo() {
  const { t, billTitle } = useRegisterWords();
  const [state] = useState(useSearchParams().get("state"));
  const starts = (...states: string[]) =>
    state !== null && states.includes(state);

  const [tab, setTab] = useState<Tab>(
    starts(...DAY_STATES) ? "day" : starts(...SALE_STATES) ? "sale" : "orders",
  );
  const [bills, setBills] = useState(demoBills);
  const [chosen, setChosen] = useState<string | null>(null);
  const [cart, setCart] = useState<BillLine[]>(() =>
    starts(...SALE_STATES) ? demoCart() : [],
  );
  const [sales, setSales] = useState(() =>
    state === "paid"
      ? recordSale(demoSales(), {
          key: "opened",
          title: t("sale.counter"),
          at: DEMO_START,
          method: "cash",
          receivedAgorot: 10_000,
          lines: demoCart(),
        })
      : demoSales(),
  );
  const [close, setClose] = useState<DayClose | null>(() =>
    state === "closed"
      ? { at: DEMO_START, countedAgorot: demoCounted(demoSales()) }
      : null,
  );
  const [paying, setPaying] = useState<Paying | null>(() =>
    starts("pay", "declined", "paid")
      ? {
          key: "opened",
          order: null,
          title: t("sale.counter"),
          lines: demoCart(),
        }
      : null,
  );
  const [viewed, setViewed] = useState<string | null>(
    state === "refund" ? "demo-4" : null,
  );
  /** On a phone, the bill in the list's place. */
  const [billShown, setBillShown] = useState(state === "bill");
  const [said, setSaid] = useState<Said | null>(null);

  // The demo's clock: 20:42 as it opened, moving with real time.
  const opened = useRef(0);
  useEffect(() => {
    opened.current = Date.now();
  }, []);
  const now = () => DEMO_START + (Date.now() - opened.current);

  const heading = useRef<HTMLHeadingElement>(null);
  const showBill = () => {
    setBillShown(true);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      heading.current?.focus({ preventScroll: true });
    });
  };
  const say = (text: string, undo: Said["undo"] = null) =>
    setSaid({ text, stamp: newId(), undo });

  const order = bills.find((bill) => bill.id === chosen) ?? bills[0] ?? null;
  const paidSale = paying
    ? (sales.find((sale) => sale.key === paying.key) ?? null)
    : null;
  const viewedSale = sales.find((sale) => sale.key === viewed) ?? null;
  const columns =
    "grid gap-6 md:grid-cols-[minmax(0,1fr)_21rem] md:items-start md:gap-8 xl:grid-cols-[minmax(0,1fr)_26rem]";

  const pay = (of: Omit<Paying, "key">) => setPaying({ ...of, key: newId() });

  return (
    <div {...accent} className={cn("min-h-dvh", glowClass)}>
      <PageBody className="max-md:pb-28">
        <PageHeader
          back={{ href: "/design/order-taking", label: t("back") }}
          eyebrow={t("eyebrow")}
          title={t("title")}
          subtitle={t("subtitle")}
          menu={false}
        />
        <Segmented
          label={t("tabs.label")}
          className="w-full md:max-w-md"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setBillShown(false);
          }}
          options={[
            { value: "orders", label: t("tabs.orders") },
            { value: "sale", label: t("tabs.sale") },
            { value: "day", label: t("tabs.day") },
          ]}
        />

        {tab === "orders" ? (
          order === null ? (
            <EmptyState
              headingLevel="h2"
              icon={<CircleCheck />}
              title={t("orders.emptyTitle")}
              body={t("orders.empty")}
            >
              <Button onClick={() => setTab("sale")}>
                {t("orders.toSale")}
              </Button>
            </EmptyState>
          ) : (
            <div className={columns}>
              <section
                aria-label={t("tabs.orders")}
                className={cn(billShown && "max-md:hidden")}
              >
                <ListGroup>
                  {bills.map((bill) => (
                    <ListRow
                      key={bill.id}
                      current={bill.id === order.id ? "wide" : false}
                      onClick={() => {
                        setChosen(bill.id);
                        showBill();
                      }}
                      title={billTitle(bill)}
                      subtitle={[
                        bill.label,
                        t("items", { count: billCount(bill.lines) }),
                        bill.pending > 0
                          ? t("orders.pending", { count: bill.pending })
                          : t("orders.served"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      trailing={
                        <span className="font-semibold">
                          <Money agorot={billAgorot(bill.lines)} />
                        </span>
                      }
                    />
                  ))}
                </ListGroup>
              </section>
              <div className={cn(!billShown && "max-md:hidden")}>
                <BillPanel
                  title={billTitle(order)}
                  subtitle={order.label}
                  lines={order.lines}
                  pending={order.pending}
                  closed={close !== null}
                  headingRef={heading}
                  onBack={() => setBillShown(false)}
                  onPay={() =>
                    pay({
                      order: order.id,
                      title: billTitle(order),
                      lines: order.lines,
                    })
                  }
                />
              </div>
            </div>
          )
        ) : null}

        {tab === "sale" ? (
          <div className={columns}>
            <section
              aria-label={t("tabs.sale")}
              className={cn(billShown && "max-md:hidden")}
            >
              <SaleItems
                lines={cart}
                onAdd={(line) => setCart((lines) => addLine(lines, line))}
              />
            </section>
            <div className={cn(!billShown && "max-md:hidden")}>
              <BillPanel
                title={t("sale.counter")}
                lines={cart}
                closed={close !== null}
                headingRef={heading}
                onQuantity={(id, quantity) =>
                  setCart((lines) =>
                    lines.map((line) =>
                      line.id === id ? { ...line, quantity } : line,
                    ),
                  )
                }
                onRemove={(id) => {
                  const at = cart.findIndex((line) => line.id === id);
                  const removed = cart[at];
                  if (!removed) return;
                  setCart(cart.filter((line) => line.id !== id));
                  say(t("sale.removed", { name: removed.name }), () =>
                    setCart((lines) => lines.toSpliced(at, 0, removed)),
                  );
                }}
                onBack={() => setBillShown(false)}
                onPay={() =>
                  pay({ order: null, title: t("sale.counter"), lines: cart })
                }
              />
            </div>
          </div>
        ) : null}

        {tab === "day" ? (
          <DayView
            sales={sales}
            openBills={bills.length}
            close={close}
            onClose={(countedAgorot) => {
              setClose({ at: now(), countedAgorot });
              say(t("day.closedSaid"), () => setClose(null));
            }}
            onReopen={() => setClose(null)}
            onSale={setViewed}
          />
        ) : null}
      </PageBody>

      {tab === "sale" && !billShown && cart.length > 0 ? (
        <div className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+14px)] z-30 md:hidden">
          <Button
            size="lg"
            className={cn("w-full", floatingButtonClass)}
            onClick={showBill}
          >
            {t("sale.toBill")}
            <span className="font-medium text-base">
              {t("items", { count: billCount(cart) })}
            </span>
            <Money agorot={billAgorot(cart)} />
          </Button>
        </div>
      ) : null}

      {paying ? (
        <PaySheet
          key={paying.key}
          open
          title={paying.title}
          totalAgorot={billAgorot(paying.lines)}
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
              if (paying.order === null) setCart([]);
              else
                setBills((open) =>
                  open.filter((bill) => bill.id !== paying.order),
                );
              setChosen(null);
              setBillShown(false);
            }
            setPaying(null);
          }}
        />
      ) : null}

      {viewedSale ? (
        <SaleSheet
          key={viewedSale.key}
          sale={viewedSale}
          closed={close !== null}
          refunding={state === "refund" && viewedSale.key === "demo-4"}
          onRefund={(reason) => {
            const at = now();
            setSales((written) =>
              refundSale(written, viewedSale.key, { reason, at }),
            );
            setViewed(null);
            say(t("refund.said", { title: viewedSale.title }));
          }}
          onClose={() => setViewed(null)}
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
