import type {
  InsightsPeriod,
  InsightsWindow,
  ListItemRow,
  listStatus,
  ordersSeries,
} from "@domain/insights";

/**
 * What the analytics screen draws (A1b), read by the page or made up by its
 * twins on /design. A card the person may not see is null; one whose
 * migration hasn't reached the project yet says so (`notYet`).
 */
export type InsightsData = {
  window: InsightsWindow;
  /** A read the project doesn't have yet: the screen says it is updating. */
  notYet: boolean;
  /**
   * Why there is no card at all, when there is none: the lists and the clock
   * are both off ("modules"), or the person holds neither key ("keys").
   */
  missing: "keys" | "modules";
  /** The lists' three cards, for lists.manage with lists on. */
  lists: {
    orders: ReturnType<typeof ordersSeries>;
    items: readonly ListItemRow[];
    status: ReturnType<typeof listStatus>;
  } | null;
  /** The hours, for clock.edit with the clock on. */
  hours: {
    /** Per day of the window. */
    minutes: readonly number[];
    people: readonly number[];
    total: number;
    /** The same stretch one period earlier. */
    previousTotal: number;
  } | null;
};

/** Where the period's controls lead: the screen's own address, or a twin's. */
export type InsightsPaths = {
  href: (period: InsightsPeriod, at?: string) => string;
  /** Where "back" goes: the management page. */
  manage: string;
  /** Sending a list, from an empty lists card. */
  send: string;
  /** The clock, from an empty hours card. */
  clock: string;
};
