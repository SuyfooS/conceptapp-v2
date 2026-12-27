"use client";

import type { SaleKind } from "@domain/register";
import { Card } from "@ui/card";
import { ActionCard, CountCard, KindTile } from "@ui/register";
import { BagPicture, CallPicture, TablePicture } from "@ui/register-pictures";
import {
  ChartNoAxesColumn,
  CookingPot,
  Moped,
  ReceiptText,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import type { OrderFilter } from "./orders-view";
import { useRegisterWords } from "./parts";

const KINDS: { kind: SaleKind; picture: ReactNode }[] = [
  { kind: "here", picture: <TablePicture /> },
  { kind: "pickup", picture: <BagPicture /> },
  { kind: "phone", picture: <CallPicture /> },
];

/**
 * The register's first screen: a new sale, the one thing it is for, in the
 * business's colour, and beside it what waits and where else to go.
 */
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
    <div className="flex flex-1 flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] lg:items-stretch xl:gap-8">
        <Card
          tone="hero"
          padding="none"
          className="flex flex-col gap-5 p-5 xl:p-7"
        >
          <div className="flex flex-col">
            <h2 className="font-bold text-2xl">{t("home.newSale")}</h2>
            <p>{t("home.newSaleText")}</p>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-3 xl:gap-4">
            {KINDS.map(({ kind, picture }) => (
              <KindTile
                key={kind}
                picture={picture}
                label={t(`kinds.${kind}`)}
                onClick={() => onSale(kind)}
              />
            ))}
          </div>
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <h2 className="font-bold text-lg">{t("home.waiting")}</h2>
          <div className="grid grid-cols-2 gap-3">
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
          </div>
          <h2 className="pt-2 font-bold text-lg">{t("home.places")}</h2>
          <ActionCard
            icon={<ReceiptText />}
            title={t("home.orders")}
            text={t("home.ordersText")}
            onClick={() => onOrders("all")}
          />
          <ActionCard
            icon={<Moped />}
            title={t("home.deliveries")}
            text={t("home.deliveriesText")}
            onClick={() => onOrders("delivery")}
          />
          <ActionCard
            icon={<ChartNoAxesColumn />}
            title={t("home.reports")}
            text={t("home.reportsText")}
            onClick={onReports}
          />
        </div>
      </div>
      <p className="mt-auto text-center text-base text-ink-2">
        {t("subtitle")}
      </p>
    </div>
  );
}
