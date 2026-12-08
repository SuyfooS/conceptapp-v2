import { useTranslations } from "next-intl";
import { AliasPart } from "@/parts/alias-part";
import type { TypedPart } from "../../parts/typed";
import { Reexported } from "../../parts/reexport";
import { save } from "../../parts/actions";
import { Shared } from "../../parts/shared";
import { Renamed } from "../../parts/renamed";
import { Leafy } from "../../parts/leafy";

export default function APage() {
  const t = useTranslations("server");
  const lazy = import("../../parts/lazy-part");
  const typed: TypedPart | null = null;
  return [t("x"), AliasPart, Reexported, save, Shared, Renamed, Leafy, lazy, typed];
}
