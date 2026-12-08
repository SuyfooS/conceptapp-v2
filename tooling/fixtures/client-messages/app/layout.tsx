import type { ReactNode } from "react";
import { RootMessages } from "./client-messages";
import "./globals.css";

// A side-effect import of a style sheet: skipped, not unresolved.
export default function RootLayout({ children }: { children: ReactNode }) {
  return <RootMessages>{children}</RootMessages>;
}
