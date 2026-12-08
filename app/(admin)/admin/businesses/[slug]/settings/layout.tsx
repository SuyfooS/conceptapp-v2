import type { ReactNode } from "react";
import { ClientMessages } from "@/app/client-messages";

/**
 * Sends the browser this area's words, over those of the layouts above it,
 * and no others (fix F8, i18n/client-messages.json).
 */
export default function AreaLayout({ children }: { children: ReactNode }) {
  return (
    <ClientMessages at="(admin)/admin/businesses/[slug]/settings">
      {children}
    </ClientMessages>
  );
}
