"use client";

import { choiceNames } from "@domain/order-screens";
import { type MenuItem, unitAgorot } from "@domain/order-taking";
import type { BillLine } from "@domain/register";
import { ISRAEL_TIME_ZONE } from "@domain/shabbat";
import { MenuItemList, MenuItemRow } from "@ui/menu-item-row";
import { PageSection } from "@ui/page";
import { useState } from "react";
import { ChoiceSheet } from "../../(app)/orders/choice-sheet";
import { newId } from "../../(app)/orders/new-id";
import {
  type OrderFacts,
  OrderFactsContext,
} from "../../(app)/orders/order-facts";
import { DEMO_START, demoSoldOut, orderDemoMenu } from "../order-taking/data";
import { twinMenu } from "../order-taking/real-menu";
import { Money, useRegisterWords } from "./parts";

/** The business's own menu, as waiter mode reads it: one list of prices. */
const menu = twinMenu({ menu: orderDemoMenu, soldOut: demoSoldOut }, 1);

const NEW = { mode: "new" } as const;

/** What the menu's choice sheet reads of its business. */
const facts: OrderFacts = {
  timeZone: ISRAEL_TIME_ZONE,
  departments: {},
  names: {},
  lateAfterMinutes: 15,
  now: DEMO_START,
};

/**
 * What can be sold, by category: one tap adds it to the bill, and an item
 * with a choice to make opens the menu's own choice sheet.
 */
export function SaleItems({
  lines,
  onAdd,
}: {
  lines: readonly BillLine[];
  onAdd: (line: BillLine) => void;
}) {
  const { t } = useRegisterWords();
  const [choosing, setChoosing] = useState<MenuItem | null>(null);
  const inBill = (name: string) =>
    lines
      .filter((line) => line.name === name)
      .reduce((sum, line) => sum + line.quantity, 0);
  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
        {menu.categories.map((category) => (
          <PageSection key={category.id} title={category.name}>
            <MenuItemList>
              {menu.items
                .filter((item) => item.category === category.id)
                .map((item) => (
                  <MenuItemRow
                    key={item.id}
                    name={item.name}
                    detail={<Money agorot={item.priceAgorot} />}
                    count={inBill(item.name)}
                    countLabel={t("sale.inBill")}
                    soldOut={item.available ? null : t("sale.soldOut")}
                    opens={item.optionGroups.length > 0}
                    onPick={() => {
                      if (item.optionGroups.length > 0) setChoosing(item);
                      else
                        onAdd({
                          id: newId(),
                          name: item.name,
                          choices: [],
                          unitAgorot: item.priceAgorot,
                          quantity: 1,
                        });
                    }}
                  />
                ))}
            </MenuItemList>
          </PageSection>
        ))}
      </div>
      <OrderFactsContext.Provider value={facts}>
        <ChoiceSheet
          item={choosing}
          target={choosing ? NEW : null}
          onAdd={(item, picks, quantity) => {
            const unit = unitAgorot(item, picks);
            if (unit === null) return;
            onAdd({
              id: newId(),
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
    </>
  );
}
