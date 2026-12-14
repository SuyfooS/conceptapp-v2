"use client";

import { Menu } from "lucide-react";
import { createContext, useContext } from "react";
import { cn } from "./cn";
import { IconButton } from "./icon-button";

/**
 * Opens the side menu, where there is one (inside AppShell), with the
 * button's name: the frame sends its words, so a page that draws the button
 * needs none of its own.
 */
const DrawerContext = createContext<{ open: () => void; label: string } | null>(
  null,
);

export const NavDrawerProvider = DrawerContext.Provider;

/**
 * The button that opens the side menu, at the end of a page's title on
 * phones and tablets (the desktop has its sidebar). Outside AppShell, on
 * sign-in or the gallery, it draws nothing.
 */
export function NavDrawerButton({ className }: { className?: string }) {
  const drawer = useContext(DrawerContext);
  if (!drawer) return null;
  return (
    <IconButton
      label={drawer.label}
      icon={<Menu />}
      variant="secondary"
      onClick={drawer.open}
      aria-haspopup="dialog"
      data-nav-drawer-button
      className={cn("xl:hidden", className)}
    />
  );
}
