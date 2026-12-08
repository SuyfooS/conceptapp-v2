import { useTranslations } from "next-intl";

export function useLeaves(namespace: string, _leaves: readonly string[]) {
  return useTranslations(namespace);
}
