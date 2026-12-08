import type { ReactNode } from "react";

export function RootMessages({ children }: { children: ReactNode }) {
  return children;
}

export function ClientMessages({ children }: { at: string; children: ReactNode }) {
  return children;
}
