"use client";

import { useTranslations } from "next-intl";
import { useWords } from "@/app/words";

export function Computed({ namespace }: { namespace: string }) {
  return [useTranslations(namespace)("x"), useWords("wrapped")("x")];
}
