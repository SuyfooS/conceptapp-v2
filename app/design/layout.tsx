import { type ReactNode, Suspense } from "react";
import { AllMessages } from "@/app/client-messages";
import { LookFrame } from "./look-frame";

/**
 * The design gallery keeps every word, as every screen had before fix F8:
 * its twins mirror the app's screens, each with its own words. `LookFrame`
 * draws them in the register's look in a tab that opened `/design/app`.
 */
export default function DesignLayout({ children }: { children: ReactNode }) {
  return (
    <AllMessages>
      <Suspense>
        <LookFrame>{children}</LookFrame>
      </Suspense>
    </AllMessages>
  );
}
