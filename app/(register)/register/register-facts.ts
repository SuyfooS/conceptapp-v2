"use client";

import type { BillLine, SaleKind } from "@domain/register";
import { ISRAEL_TIME_ZONE } from "@domain/shabbat";
import { createContext, useContext } from "react";

/** What every part of the register reads of its business. */
export type RegisterFacts = {
  timeZone: string;
  /** The VAT inside its prices, in percent; 0 for one that charges none. */
  vatPercent: number;
  /** The sample at /design/register, whose papers say so. */
  sample: boolean;
  /** Runs the register, and doesn't only sell: past days, refunds, the close. */
  runs: boolean;
};

export const RegisterFactsContext = createContext<RegisterFacts>({
  timeZone: ISRAEL_TIME_ZONE,
  vatPercent: 18,
  sample: false,
  runs: true,
});

export const useRegisterFacts = () => useContext(RegisterFactsContext);

/** An order waiting to be paid. */
export type OpenBill = {
  id: string;
  kind: SaleKind;
  title: string;
  /** Who or where it is for. */
  customer: string | null;
  at: number;
  lines: readonly BillLine[];
  discountPercent: number;
  /** How many sit together, to split between; and a word for whoever makes it. */
  guests: number;
  note: string;
  /** How many are not served yet. */
  pending: number;
};
