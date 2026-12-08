"use client";

import { useTranslations } from "next-intl";

export default function LazyPart() {
  return useTranslations("lazy")("x");
}
