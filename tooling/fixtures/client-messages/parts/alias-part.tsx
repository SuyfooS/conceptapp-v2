"use client";

import { useTranslations } from "next-intl";

export function AliasPart() {
  return useTranslations("alias")("x");
}
