"use client";

// JavaScript of the app's own with its typings beside it: TypeScript
// resolves the import to legacy.d.ts, the bundler to legacy.js. Unresolved.
import { useTranslations } from "next-intl";

export function Legacy() {
  return useTranslations("legacy")("x");
}
