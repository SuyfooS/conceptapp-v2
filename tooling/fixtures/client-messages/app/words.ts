import { useTranslations } from "next-intl";

export function useWords(namespace: string) {
  return useTranslations(namespace);
}
