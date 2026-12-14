"use client";

import { ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { NavItem } from "./app-shell";
import { Avatar } from "./avatar";
import { cn } from "./cn";
import { focusFirst } from "./focus-after";
import { IconButton } from "./icon-button";
import { NavDrawerButton, NavDrawerProvider } from "./nav-drawer-button";

/** One titled part of the side menu. */
export type NavDrawerSection = {
  /** Shown above its rows; the first part (the tabs) has none. */
  title?: string;
  items: NavItem[];
};

export type NavDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  businessName: string;
  /** Who is signed in: the menu's first row leads to their profile. */
  user: { name: string; role: string; photo?: string | null; href?: string };
  sections: NavDrawerSection[];
};

/** The current item: the path is its own, or under it, unless it must match exactly. */
export function drawerItemActive(pathname: string, item: NavItem): boolean {
  const under = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  if (item.also?.some(under)) return true;
  if (item.exact) return pathname === item.href;
  return under(item.href);
}

/**
 * The one item marked current across the menu: the longest path that holds
 * the page, so on /schedule/build "בניית הסידור" is current, not the
 * schedule's tab above it.
 */
export function drawerCurrent(
  pathname: string,
  sections: readonly NavDrawerSection[],
): string | null {
  let best: string | null = null;
  for (const section of sections) {
    for (const item of section.items) {
      if (!drawerItemActive(pathname, item)) continue;
      if (best === null || item.href.length > best.length) best = item.href;
    }
  }
  return best;
}

/**
 * The side menu (Orel, 14 December 2026): every screen the person opens, so
 * a phone finds them without knowing which card leads where. Their profile
 * first, as a row that says it is theirs, then the tabs, then each area's
 * other screens. A glass sheet from the start edge, over a scrim; the ✕, the
 * scrim, Escape and choosing a screen close it. It stays inside the nearest
 * [data-accent], so it keeps the business's colour.
 */
export function NavDrawer({
  open,
  onOpenChange,
  businessName,
  user,
  sections,
}: NavDrawerProps) {
  const t = useTranslations("ui.appShell");
  const pathname = usePathname();
  const current = drawerCurrent(pathname, sections);
  const anchor = useRef<HTMLSpanElement>(null);
  const [container, setContainer] = useState<HTMLElement | undefined>();
  useLayoutEffect(() => {
    setContainer(
      anchor.current?.closest<HTMLElement>("[data-accent]") ?? undefined,
    );
  }, []);

  // A new screen closes it, whichever way it came (a row, back, forward),
  // and its title takes the focus: the button that opened the menu may be
  // on the screen that went away.
  const moved = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path is what closes it
  useEffect(() => {
    if (open) moved.current = true;
    onOpenChange(false);
  }, [pathname]);

  const close = () => onOpenChange(false);

  return (
    <>
      <span ref={anchor} hidden />
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal container={container}>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[var(--scrim)] data-[state=closed]:animate-[fade-out_200ms] data-[state=open]:animate-[fade-in_200ms]" />
          <Dialog.Content
            aria-describedby={undefined}
            data-nav-drawer
            onCloseAutoFocus={(event) => {
              if (!moved.current) return;
              moved.current = false;
              event.preventDefault();
              focusFirst([], { onlyIfLost: false });
            }}
            className={cn(
              "glass fixed inset-y-2 start-2 z-50 flex w-[min(86vw,360px)] flex-col overflow-hidden rounded-sheet bg-[var(--glass-strong)]",
              "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
              "[--drawer-from:calc(-100%-16px)] rtl:[--drawer-from:calc(100%+16px)]",
              "data-[state=closed]:animate-[drawer-out_200ms_ease-in] data-[state=open]:animate-[drawer-in_450ms_var(--ease-spring)]",
            )}
          >
            <div className="flex items-center gap-2 px-4 pt-4 pb-2">
              <Dialog.Title className="min-w-0 flex-1 font-bold text-lg">
                <span className="sr-only">{t("menu")}, </span>
                {businessName}
              </Dialog.Title>
              <Dialog.Close asChild>
                <IconButton
                  label={t("closeMenu")}
                  icon={<X />}
                  variant="secondary"
                />
              </Dialog.Close>
            </div>
            <nav
              aria-label={t("menuNav")}
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-3 pb-4"
            >
              {user.href ? (
                <Link
                  href={user.href}
                  onClick={close}
                  aria-current={pathname === user.href ? "page" : undefined}
                  className={cn(
                    "pressable flex min-h-16 items-center gap-3 rounded-card bg-elevated px-3 py-2.5 shadow-card",
                    "focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2",
                  )}
                >
                  <Avatar name={user.name} photo={user.photo} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{user.name}</span>
                    <span className="text-ink-2 text-sm">
                      {t("profileRow", { role: user.role })}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-5 shrink-0 text-ink-2 rtl:-scale-x-100"
                  />
                </Link>
              ) : null}
              {sections.map((section, index) => (
                <DrawerSectionList
                  // Sections keep their order; titles may repeat words.
                  // biome-ignore lint/suspicious/noArrayIndexKey: the order is fixed per drawing
                  key={index}
                  section={section}
                  current={current}
                  pathname={pathname}
                  onChoose={close}
                />
              ))}
            </nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function DrawerSectionList({
  section,
  current,
  pathname,
  onChoose,
}: {
  section: NavDrawerSection;
  current: string | null;
  pathname: string;
  onChoose: () => void;
}) {
  const t = useTranslations("ui.appShell");
  return (
    <section className="flex flex-col gap-1">
      {section.title ? (
        <h2 className="px-3 pb-0.5 font-semibold text-ink-2 text-sm">
          {section.title}
        </h2>
      ) : null}
      <ul className="flex flex-col gap-0.5">
        {section.items.map((item) => {
          const active = item.href === current;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onChoose}
                aria-current={
                  active && drawerItemActive(pathname, item)
                    ? "page"
                    : undefined
                }
                className={cn(
                  "pressable flex min-h-12 items-center gap-3 rounded-control px-3 font-medium transition-colors duration-150",
                  "focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2",
                  active
                    ? "bg-accent-soft text-ink"
                    : "text-ink hover:bg-surface-2 active:bg-surface-3",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex [&_svg]:size-5",
                    active ? "text-accent" : "text-ink-2",
                  )}
                >
                  {item.icon}
                </span>
                <span className="flex-1">{item.label}</span>
                {item.count ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="min-w-[18px] rounded-full bg-danger px-1.5 text-center font-bold text-[11px] text-danger-ink leading-[18px]"
                    >
                      {item.count}
                    </span>
                    <span className="sr-only">
                      {t("needsAction", { count: item.count })}
                    </span>
                  </>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** For the gallery: the menu's button with a menu of its own to open. */
export function NavDrawerDemo(
  props: Omit<NavDrawerProps, "open" | "onOpenChange"> & {
    children?: ReactNode;
  },
) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("ui.appShell");
  return (
    <NavDrawerProvider value={{ open: () => setOpen(true), label: t("menu") }}>
      <NavDrawerButton className="xl:inline-flex" />
      <NavDrawer {...props} open={open} onOpenChange={setOpen} />
      {props.children}
    </NavDrawerProvider>
  );
}
