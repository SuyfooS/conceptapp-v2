"use client";

import { choiceNames } from "@domain/order-screens";
import { unitAgorot } from "@domain/order-taking";
import { type BillLine, toPayAgorot } from "@domain/register";
import {
  type CounterItem,
  type CounterMenu,
  counterItem,
} from "@domain/register-screens";
import { Button } from "@ui/button";
import { LiquidGlass } from "@ui/liquid";
import { GroupPill, ProductCard, SearchPill } from "@ui/register";
import { Plus, ShoppingBasket } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChoiceSheet } from "../../(app)/orders/choice-sheet";
import { newId } from "../../(app)/orders/new-id";
import {
  type OrderFacts,
  OrderFactsContext,
} from "../../(app)/orders/order-facts";
import { BillLines, BillSum } from "./bill-parts";
import { Money, useRegisterWords } from "./parts";
import { useRegisterFacts } from "./register-facts";

const NEW = { mode: "new" } as const;

/**
 * A sale being built: the menu, whole or a group of it, and the bill beside
 * it in glass, with the way on held at its foot.
 */
export function SaleView({
  menu,
  lines,
  discountPercent,
  searching,
  closed,
  busy = false,
  onAdd,
  onFreeItem,
  onQuantity,
  onRemove,
  onSave,
  onPay,
}: {
  /** The business's own menu, as every screen that sells reads it. */
  menu: CounterMenu;
  lines: readonly BillLine[];
  discountPercent: number;
  /** The search is open over the items. */
  searching: boolean;
  /** The day is closed: nothing is charged. */
  closed: boolean;
  /** It is being saved. */
  busy?: boolean;
  onAdd: (line: BillLine) => void;
  onFreeItem: () => void;
  onQuantity: (id: string, quantity: number) => void;
  onRemove: (id: string) => void;
  onSave: () => void;
  onPay: () => void;
}) {
  const { t } = useRegisterWords();
  const { timeZone, runs } = useRegisterFacts();
  /** What the menu's choice sheet reads of its business. */
  const facts = useMemo<OrderFacts>(
    () => ({
      timeZone,
      departments: {},
      names: {},
      lateAfterMinutes: 0,
      now: 0,
    }),
    [timeZone],
  );
  /** The group shown, or null for the whole menu. */
  const [category, setCategory] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<CounterItem | null>(null);
  const [query, setQuery] = useState("");
  const looked = searching ? query.trim() : "";
  const groups = menu.categories
    .filter((one) => looked !== "" || category === null || one.id === category)
    .map((one) => ({
      ...one,
      items: menu.items.filter(
        (item) => item.category === one.id && item.name.includes(looked),
      ),
    }))
    .filter((one) => one.items.length > 0);
  const inBill = (item: string) =>
    lines
      .filter((line) => line.item === item)
      .reduce((sum, line) => sum + line.quantity, 0);
  const total = toPayAgorot(lines, discountPercent);
  const empty = lines.length === 0;
  // The item just added is always in sight, however long the bill.
  const list = useRef<HTMLDivElement>(null);
  const held = useRef(lines.length);
  useEffect(() => {
    if (lines.length > held.current) {
      list.current?.scrollTo({ top: list.current.scrollHeight });
    }
    held.current = lines.length;
  }, [lines.length]);

  return (
    <div className="mx-auto grid w-full max-w-[90rem] flex-1 grid-cols-[minmax(0,1fr)_19rem] items-start gap-5 px-6 pt-2 pb-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem] xl:gap-6 xl:px-10">
      <section
        aria-label={t("sale.items")}
        className="flex min-w-0 flex-col gap-5"
      >
        <LiquidGlass className="sticky top-[calc(var(--register-header,5.6rem)+0.9rem)] z-10 mb-1 flex w-fit max-w-full items-center rounded-full p-1">
          <fieldset
            aria-label={t("sale.groups")}
            className="m-0 flex min-w-0 flex-1 overflow-x-auto rounded-full border-0 p-0"
          >
            <GroupPill
              label={t("sale.all")}
              pressed={looked === "" && category === null}
              onClick={() => {
                setCategory(null);
                setQuery("");
              }}
            />
            {menu.categories.map((one) => (
              <GroupPill
                key={one.id}
                label={one.name}
                pressed={looked === "" && one.id === category}
                onClick={() => {
                  setCategory(one.id);
                  setQuery("");
                }}
              />
            ))}
          </fieldset>
        </LiquidGlass>
        {searching ? (
          <SearchPill
            label={t("sale.search")}
            autoFocus
            value={query}
            onChange={setQuery}
          />
        ) : null}
        {groups.length === 0 ? (
          <p className="py-8 text-center text-ink-2">
            {t(menu.items.length === 0 ? "home.noMenu" : "sale.noMatch")}
          </p>
        ) : null}
        {groups.map((group) => (
          <section key={group.id} className="flex flex-col gap-3">
            <h2 className="px-1 font-bold text-lg">{group.name}</h2>
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
              {group.items.map((item) => (
                <li key={item.id} className="flex">
                  <ProductCard
                    name={item.name}
                    price={<Money agorot={item.priceAgorot} />}
                    count={inBill(item.id)}
                    countLabel={t("sale.inBill")}
                    soldOut={item.available ? null : t("sale.soldOut")}
                    opens={item.optionGroups.length > 0}
                    onPick={() => {
                      if (item.optionGroups.length > 0) setChoosing(item);
                      else
                        onAdd({
                          id: newId(),
                          item: item.id,
                          name: item.name,
                          choices: [],
                          unitAgorot: item.priceAgorot,
                          quantity: 1,
                        });
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Button
          variant="secondary"
          className="self-start px-5"
          onClick={onFreeItem}
        >
          <Plus aria-hidden="true" />
          {t("free.open")}
        </Button>
      </section>

      <section
        aria-label={t("bill.title")}
        className="liquid liquid-thick sticky top-[calc(var(--register-header,5.6rem)+0.9rem)] flex h-[calc(100dvh-var(--register-header,5.6rem)-2.4rem)] min-h-96 min-w-0 flex-col gap-3 rounded-sheet p-5"
      >
        <h2 className="font-bold text-lg">{t("bill.title")}</h2>
        {empty ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center text-ink-2">
            <ShoppingBasket
              aria-hidden="true"
              className="size-12 stroke-[1.4] text-accent"
            />
            <p>{t("bill.empty")}</p>
          </div>
        ) : (
          <>
            <div
              ref={list}
              className="-mx-2 min-h-0 flex-1 px-2 overflow-y-auto"
            >
              <BillLines
                lines={lines}
                onQuantity={onQuantity}
                onRemove={onRemove}
              />
            </div>
            <BillSum lines={lines} discountPercent={discountPercent} />
          </>
        )}
        {closed ? (
          <p className="rounded-control bg-warning-soft px-3 py-2 text-base">
            {t(runs ? "bill.closed" : "bill.closedAsk")}
          </p>
        ) : null}
        <Button
          size="lg"
          disabled={total <= 0 || closed || busy}
          onClick={onPay}
        >
          {t("bill.pay")}
          <Money agorot={total} />
        </Button>
        <Button variant="ghost" disabled={total <= 0 || busy} onClick={onSave}>
          {t(busy ? "saving" : "bill.later")}
        </Button>
      </section>

      <OrderFactsContext.Provider value={facts}>
        <ChoiceSheet
          item={choosing ? counterItem(choosing) : null}
          target={choosing ? NEW : null}
          onAdd={(item, picks, quantity) => {
            const unit = unitAgorot(item, picks);
            if (unit === null) return;
            onAdd({
              id: newId(),
              item: item.id,
              picks,
              name: item.name,
              choices: choiceNames(item, picks),
              unitAgorot: unit,
              quantity,
            });
            setChoosing(null);
          }}
          onSave={() => setChoosing(null)}
          onClose={() => setChoosing(null)}
        />
      </OrderFactsContext.Provider>
    </div>
  );
}
