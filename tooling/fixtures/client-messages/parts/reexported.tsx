"use client";

import { useTranslations } from "next-intl";

export function Reexported() {
  return useTranslations("reexported")("x");
}
