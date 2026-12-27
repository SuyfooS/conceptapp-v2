import type { ReactNode } from "react";
import { AllMessages } from "@/app/client-messages";

/**
 * The design gallery keeps every word, as every screen had before fix F8:
 * its twins mirror the app's screens, each with its own words.
 */
export default function DesignLayout({ children }: { children: ReactNode }) {
  return <AllMessages>{children}</AllMessages>;
}
