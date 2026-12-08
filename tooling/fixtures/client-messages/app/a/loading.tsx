"use client";

import { useTranslations } from "next-intl";

export default function Loading() {
  return useTranslations("loading")("x");
}
