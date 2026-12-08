"use client";

import { useTranslations } from "next-intl";

export function ActionPart() {
  return useTranslations("serverAction")("x");
}
