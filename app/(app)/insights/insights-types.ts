import type {
  BusyGrid,
  Coverage,
  InsightsPeriod,
  InsightsWindow,
  ListItemRow,
  listStatus,
  OrdersInsight,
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
   * Why there is no card at all, when there is none: the lists, the clock,
   * the schedule and order taking are all off ("modules"), or the person
   * holds none of their keys ("keys").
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
    /** That stretch day by day, in the same order as `minutes`. */
    previous: readonly number[];
  } | null;
  /** The published schedule (A2), for schedule.edit with the schedule on. */
  schedule: Coverage | null;
  /**
   * Order taking (A4b), for order_taking.edit with it on: the rounds by
   * weekday and hour, and the dishes ordered most (eight at most).
   */
  orders: {
    grid: BusyGrid;
    dishes: OrdersInsight["dishes"];
  } | null;
  /**
   * The clock's busy hours (A4c), for clock.edit with the clock on, when
   * order taking's card isn't there: the people at work on average by
   * weekday and hour.
   */
  staffed: { grid: BusyGrid } | null;
  /**
   * Next week's published shifts still missing someone (A3), for "מה כדאי
   * לבדוק": read with the schedule's card, and only while the period is the
   * current one. Null when not read.
   */
  nextWeek: { start: string; short: number } | null;
  /**
   * The department filter (A5b), where the business has two live
   * departments or more and the person reads the lists or the hours: the
   * choices, and the one shown (null: the whole business).
   */
  departments: {
    options: readonly { key: string; name: string }[];
    chosen: { key: string; name: string } | null;
  } | null;
};

/** Where the period's controls lead: the screen's own address, or a twin's. */
export type InsightsPaths = {
  /** A period, for the department shown. */
  href: (period: InsightsPeriod, at?: string) => string;
  /** The period shown, for a department or the whole business (null). */
  department: (key: string | null) => string;
  /** Where "back" goes: the management page. */
  manage: string;
  /** Sending a list, from an empty lists card. */
  send: string;
  /** The clock, from an empty hours card. */
  clock: string;
  /** Building the schedule, from an empty schedule card. */
  schedule: string;
  /** Approving swaps, while some wait. */
  swaps: string;
  /** The lists' templates, where a list's times are set (a list late). */
  templates: string;
  /** The team's hours on the clock (the hours up or down). */
  team: string;
  /** Order taking, from its card while nothing was sent. */
  orders: string;
};
