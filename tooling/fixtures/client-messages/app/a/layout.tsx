import type { ReactNode } from "react";
import { ClientMessages } from "../client-messages";

export default function ALayout({ children }: { children: ReactNode }) {
  return <ClientMessages at="a">{children}</ClientMessages>;
}
