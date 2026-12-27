"use client";

import type { SaleKind } from "@domain/register";
import { ActionCard, CountCard, KindTile } from "@ui/register";
import { BagPicture, CallPicture, TablePicture } from "@ui/register-pictures";
import { ChartNoAxesColumn, Moped, ReceiptText } from "lucide-react";
import type { ReactNode } from "react";
import type { OrderFilter } from "./orders-view";
import { useRegisterWords } from "./parts";

const KINDS: { kind: SaleKind; picture: ReactNode }[] = [
  { kind: "here", picture: <TablePicture /> },
  { kind: "pickup", picture: <BagPicture /> },
  { kind: "phone", picture: <CallPicture /> },
];

/** The register's first screen: where to go, what to sell, what waits. */
export function HomeView({
  preparing,
  ready,
  onOrders,
  onReports,
  onSale,
}: {
  preparing: number;
  ready: number;
  onOrders: (filter: OrderFilter) => void;
  onReports: () => void;
  onSale: (kind: SaleKind) => void;
}) {
  const { t } = useRegisterWords();
  return (
    <div className="flex flex-1 flex-col gap-4 xl:gap-6">
      <section
        aria-label={t("home.places")}
        className="grid grid-cols-3 gap-4 xl:gap-6"
      >
        <ActionCard
          icon={<ReceiptText />}
          title={t("home.orders")}
          text={t("home.ordersText")}
          onClick={() => onOrders("all")}
        />
        <ActionCard
          icon={<ChartNoAxesColumn />}
          title={t("home.reports")}
          text={t("home.reportsText")}
          onClick={onReports}
        />
        <ActionCard
          icon={<Moped />}
          title={t("home.deliveries")}
          text={t("home.deliveriesText")}
          onClick={() => onOrders("delivery")}
        />
      </section>
      <section
        aria-label={t("home.newSale")}
        className="grid flex-1 grid-cols-3 gap-4 xl:gap-6"
      >
        {KINDS.map(({ kind, picture }) => (
          <KindTile
            key={kind}
            picture={picture}
            label={t(`kinds.${kind}`)}
            onClick={() => onSale(kind)}
          />
        ))}
      </section>
      <section
        aria-label={t("home.waiting")}
        className="grid grid-cols-2 gap-4 xl:gap-6"
      >
        <CountCard
          count={preparing}
          label={t("home.preparing")}
          onClick={() => onOrders("preparing")}
        />
        <CountCard
          count={ready}
          label={t("home.ready")}
          onClick={() => onOrders("unpaid")}
        />
      </section>
      <p className="pt-2 text-center text-base text-ink-2">{t("subtitle")}</p>
    </div>
  );
}
