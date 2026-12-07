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
  lists: string;
};
