"use client";

import { useTranslations } from "next-intl";

export default function NotFound() {
  return useTranslations("notFound")("x");
}
