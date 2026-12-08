"use client";

import { useTranslations } from "next-intl";

export type TypedPart = string;

export function Typed() {
  return useTranslations("typed")("x");
}
