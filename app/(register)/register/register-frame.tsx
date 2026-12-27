"use client";

import { Button } from "@ui/button";
import { EmptyState } from "@ui/empty-state";
import { LiquidBackdrop } from "@ui/liquid";
import { HeaderPill, RegisterHeader } from "@ui/register";
import {
  BadgePercent,
  Eraser,
  Search,
  TabletSmartphone,
  UserRoundPlus,
} from "lucide-react";
import Link from "next/link";
import { type CSSProperties, type ReactNode, type Ref, useState } from "react";
import { useRegisterWords } from "./parts";
import type { PayStep } from "./pay-view";

export type RegisterScreen = "home" | "orders" | "sale" | "reports";

/** The screens in the order they lie: the dock's three, then a sale. */
const PLACES: readonly RegisterScreen[] = ["home", "orders", "reports", "sale"];
/** A payment's steps lie further in. */
const PAY_STEPS: readonly PayStep[] = [
  "choose",
  "cash",
  "declined",
  "terminal",
];

/** How far in a screen is, for the side the next one comes in from. */
export const registerPlace = (
  screen: RegisterScreen,
  paying: PayStep | "paid" | null,
): number => {
  if (paying === null) return PLACES.indexOf(screen);
  return (
    PLACES.length +
    (paying === "paid" ? PAY_STEPS.length : PAY_STEPS.indexOf(paying))
  );
};

/**
 * What stands around every screen of the register: the backdrop, the header
 * with its way back and its pills, and the dock. For a tablet and a computer
 * only: a phone says so instead, with the way out.
 */
export function RegisterFrame({
  accent,
  place,
  quiet,
  exit,
  back,
  eyebrow,
  title,
  headingRef,
  pills,
  children,
  dock,
  overlays,
}: {
  /** The business's colour (`accentProps`). */
  accent: { style: CSSProperties };
  /** How far in this screen is (`registerPlace`). */
  place: number;
  quiet: boolean;
  /** Where a phone goes back to. */
  exit: { href: string; label: string };
  back: ReactNode;
  eyebrow: ReactNode;
  title: ReactNode;
  headingRef: Ref<HTMLHeadingElement>;
  pills: ReactNode;
  children: ReactNode;
  dock: ReactNode;
  /** Its sheets and what it says. */
  overlays: ReactNode;
}) {
  const { t } = useRegisterWords();
  // Which side the next screen comes in from: further in, or back.
  const [came, setCame] = useState({ place, way: 0 });
  if (came.place !== place) {
    setCame({ place, way: place > came.place ? 1 : -1 });
  }
  return (
    <div
      {...accent}
      className="relative isolate min-h-dvh touch-manipulation overflow-x-clip"
      style={{ ...accent.style, "--way": came.way } as CSSProperties}
    >
      <LiquidBackdrop quiet={quiet} />
      <main className="flex min-h-dvh flex-col justify-center md:hidden">
        <EmptyState
          icon={<TabletSmartphone />}
          title={t("small.title")}
          body={t("small.body")}
        >
          <Button asChild variant="secondary">
            <Link href={exit.href}>{exit.label}</Link>
          </Button>
        </EmptyState>
      </main>
      <div className="flex min-h-dvh flex-col max-md:hidden">
        <RegisterHeader
          back={back}
          eyebrow={eyebrow}
          title={title}
          headingRef={headingRef}
        >
          {pills}
        </RegisterHeader>
        {children}
        {dock}
      </div>
      {overlays}
    </div>
  );
}

/** What is done to a whole bill as it is built: who, search, discount, empty. */
export function SalePills({
  customer,
  discountPercent,
  searching,
  empty,
  onCustomer,
  onSearch,
  onDiscount,
  onClear,
}: {
  customer: string | null;
  discountPercent: number;
  searching: boolean;
  empty: boolean;
  onCustomer: () => void;
  onSearch: () => void;
  onDiscount: () => void;
  onClear: () => void;
}) {
  const { t } = useRegisterWords();
  return (
    <>
      <HeaderPill
        icon={<UserRoundPlus />}
        label={customer ?? t("customer.guest")}
        hint={t(customer ? "customer.change" : "customer.add")}
        onClick={onCustomer}
      />
      <HeaderPill
        icon={<Search />}
        label={t(searching ? "sale.searchClose" : "sale.searchOpen")}
        onClick={onSearch}
      />
      <HeaderPill
        icon={<BadgePercent />}
        label={
          discountPercent > 0
            ? t("discount.percent", { percent: discountPercent })
            : t("discount.open")
        }
        onClick={onDiscount}
      />
      <HeaderPill
        icon={<Eraser />}
        label={t("sale.clear")}
        disabled={empty}
        onClick={onClear}
      />
    </>
  );
}
