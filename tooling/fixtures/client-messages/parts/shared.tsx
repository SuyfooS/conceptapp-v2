"use client";

import { useTranslations } from "next-intl";

export function Shared() {
  return useTranslations("shared")("x");
}
