import type { ReactNode } from "react";
import { ClientMessages } from "../client-messages";

export default function CLayout({ children }: { children: ReactNode }) {
  return <ClientMessages at="c">{children}</ClientMessages>;
}
