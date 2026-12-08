"use client";

import { useTranslations } from "next-intl";

export default function RootError() {
  return useTranslations("errors")("title");
}
