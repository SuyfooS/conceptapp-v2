"use client";

import type { SaleKind } from "@domain/register";
import { CountCard, KindTile } from "@ui/register";
import { BagPicture, CallPicture, TablePicture } from "@ui/register-pictures";
import { CookingPot, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import type { OrderFilter } from "./orders-view";
import { useRegisterWords } from "./parts";

const KINDS: { kind: SaleKind; picture: ReactNode }[] = [
  { kind: "here", picture: <TablePicture /> },
  { kind: "pickup", picture: <BagPicture /> },
  { kind: "phone", picture: <CallPicture /> },
];

/**
 * The register's first screen: a new sale, the one thing it is for, in three
 * large pieces of glass over the backdrop, and under them what waits.
 */
export function HomeView({
  preparing,
  ready,
  onOrders,
  onSale,
}: {
  preparing: number;
  ready: number;
  onOrders: (filter: OrderFilter) => void;
  onSale: (kind: SaleKind) => void;
}) {
  const { t } = useRegisterWords();
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col items-center gap-1 pt-2 text-center xl:pt-6">
        <h2 className="font-bold text-2xl">{t("home.newSale")}</h2>
        <p>{t("home.newSaleText")}</p>
      </div>
      <div className="grid max-h-[27rem] flex-1 grid-cols-3 gap-4 xl:gap-6">
        {KINDS.map(({ kind, picture }) => (
          <KindTile
            key={kind}
            picture={picture}
            label={t(`kinds.${kind}`)}
            onClick={() => onSale(kind)}
          />
        ))}
      </div>
      <section
        aria-label={t("home.waiting")}
        className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-4"
      >
        <CountCard
          icon={<CookingPot />}
          tone="warning"
          count={preparing}
          label={t("home.preparing")}
          onClick={() => onOrders("preparing")}
        />
        <CountCard
          icon={<Wallet />}
          tone="accent"
          count={ready}
          label={t("home.ready")}
          onClick={() => onOrders("unpaid")}
        />
      </section>
      <p className="mt-auto text-center text-base">{t("subtitle")}</p>
    </div>
  );
}
