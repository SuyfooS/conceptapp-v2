import { cn } from "@ui/cn";
import { LiquidFlow } from "@ui/liquid";
import { liquidGround } from "@ui/liquid-ground";
import type { ReactNode } from "react";

/**
 * A whole page with one message in its middle, outside the app's frame: a
 * failure, a screen that does not exist, an account with no business.
 */
export function CenteredScreen({ children }: { children: ReactNode }) {
  return (
    <main
      className={cn(
        liquidGround,
        "flex items-center justify-center px-4 py-10",
      )}
    >
      <LiquidFlow quiet />
      {children}
    </main>
  );
}
