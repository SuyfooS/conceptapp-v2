"use client";

import { placeTitleKind } from "@domain/order-screens";
import { useTranslations } from "next-intl";
import { useCallback } from "react";

/*
 * A place in words, apart from the mode's other parts (./orders-parts.tsx):
 * the frame draws it on every screen (the outbox, signing out, the station's
 * lock), so it brings only `app.orders.place` with it, never the rest of the
 * mode's words (fix F8, each screen only the words it reads).
 */

/** Where an order is, as the reads name it. */
export type Where = { placeName: string | null; takeaway: number | null };

/**
 * A place in words (default 15): a number takes the word ("שולחן 4"), a
 * name stands alone ("בר 3"); a takeaway by its number, or a new one.
 */
export function usePlaceWords() {
  const t = useTranslations("app.orders.place");
  const placeTitle = useCallback(
    (where: Where) => {
      if (where.placeName !== null) {
        return placeTitleKind(where.placeName) === "numbered"
          ? t("numbered", { name: where.placeName })
          : t("named", { name: where.placeName });
      }
      return where.takeaway === null
        ? t("newTakeaway")
        : t("takeaway", { number: where.takeaway });
    },
    [t],
  );
  return { placeTitle };
}
