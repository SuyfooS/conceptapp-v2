import { chartTicks } from "@domain/insights";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { DataTable } from "./data-table";

/**
 * The analytics screen's charts (A1), our own and small, no library. Each is
 * a picture of numbers that are also in words beside it: the totals over the
 * columns, a legend with each series' total, the rank's values, the donut's
 * parts. A chart is one image for a screen reader, named by a sentence the
 * caller writes ("ביום שישי ביקשו הכי הרבה"), and `ChartTable` holds the
 * same numbers row by row. Series colours are `--chart-1..4`, in that order,
 * never cycled, and what is folded into "the rest" is `--chart-rest`, a grey
 * that reads as no one series; statuses keep their own colours with a word
 * beside them, and "warning" draws what is missing (the schedule's open
 * places), as the schedule's screens mark a shift missing someone.
 * `HeatGrid` (A4b) is one measure over rows and columns, so it takes one
 * hue, `--chart-1`, in four steps from light to full, with its scale of
 * "less" to "more" under it; its cells carry no numbers, so its table
 * carries them.
 */

export type ChartTone = 1 | 2 | 3 | 4 | "rest" | "warning";

const FILL: Record<ChartTone, string> = {
  1: "bg-chart-1",
  2: "bg-chart-2",
  3: "bg-chart-3",
  4: "bg-chart-4",
  rest: "bg-chart-rest",
  warning: "bg-warning",
};

/** The colour of a series by its place: the first four, in order. */
export function toneAt(index: number): ChartTone {
  return ((Math.min(index, 3) % 4) + 1) as ChartTone;
}

export type ChartSeriesProps = {
  key: string;
  name: string;
  tone: ChartTone;
  /** One value per column. */
  values: readonly number[];
  /** Writes its values in a table ("7:30" for hours); the chart's own by default. */
  format?: (value: number) => string;
};

export type ColumnChartProps = {
  /** One per column, first at the start: its label under it. */
  columns: readonly { key: string; label: string }[];
  /** Stacked from the baseline in this order; one series draws plain columns. */
  series: readonly ChartSeriesProps[];
  /** The sentence a screen reader hears for the whole chart. */
  summary: string;
  /**
   * Prints totals over the columns: each one's (by default up to 14
   * columns), or only the highest's ("most", a month's default), or none.
   */
  totals?: boolean | "most";
  /** Labels every this many columns (a month's days), the first always. */
  labelEvery?: number;
  /** Writes a total ("12", "7:30"), and a gridline's value unless `tickFormat`. */
  format?: (value: number) => string;
  /** Writes a gridline's value, when it differs from a total's ("50" hours). */
  tickFormat?: (value: number) => string;
  className?: string;
};

/**
 * Columns per day, stacked by series. Gridlines at whole steps, recessive;
 * columns thin, anchored to the baseline, rounded only where the data ends,
 * with a 2px gap of the card between stacked parts. A total sits over its
 * column, out of the plot's height, which leaves room above the top gridline
 * for it: the highest column is drawn to its full height.
 */
export function ColumnChart({
  columns,
  series,
  summary,
  totals,
  labelEvery = 1,
  format = String,
  tickFormat = format,
  className,
}: ColumnChartProps) {
  const sums = columns.map((_, i) =>
    series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0),
  );
  const most = Math.max(0, ...sums);
  const ticks = chartTicks(most);
  const top = ticks.at(-1) || 1;
  const which = totals ?? (columns.length <= 14 ? true : "most");
  const shows = (i: number) =>
    which === true || (which === "most" && sums.indexOf(most) === i);
  return (
    <div
      role="img"
      aria-label={summary}
      className={cn("flex flex-col", className)}
    >
      <div className="relative mt-6 h-44 ps-8">
        {ticks.map((tick) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute inset-x-0 flex items-center gap-2"
            style={{ bottom: `${(tick / top) * 100}%` }}
          >
            <span className="w-6 shrink-0 translate-y-1/2 text-end text-ink-2 text-sm tabular-nums">
              {tickFormat(tick)}
            </span>
            <span
              className={cn(
                "h-px flex-1 translate-y-1/2",
                tick === 0 ? "bg-edge/40" : "bg-line",
              )}
            />
          </div>
        ))}
        <div className="absolute inset-y-0 start-8 end-0 flex items-end gap-[clamp(2px,1.2%,10px)]">
          {columns.map((column, i) => {
            const sum = sums[i] ?? 0;
            return (
              <div
                key={column.key}
                aria-hidden="true"
                className="relative flex h-full min-w-0 flex-1 flex-col justify-end"
              >
                {shows(i) && sum > 0 ? (
                  <span
                    className="absolute inset-x-0 flex justify-center whitespace-nowrap pb-1 font-medium text-ink text-sm tabular-nums"
                    style={{ bottom: `${(sum / top) * 100}%` }}
                  >
                    {format(sum)}
                  </span>
                ) : null}
                <div
                  className="mx-auto flex w-full max-w-8 flex-col-reverse gap-0.5"
                  style={{ height: `${(sum / top) * 100}%` }}
                >
                  {series.map((s, k) => {
                    const value = s.values[i] ?? 0;
                    if (value <= 0) return null;
                    const last = series
                      .slice(k + 1)
                      .every((later) => (later.values[i] ?? 0) <= 0);
                    return (
                      <span
                        key={s.key}
                        className={cn(
                          "block min-h-0.5 w-full",
                          FILL[s.tone],
                          last && "rounded-t-[4px]",
                        )}
                        style={{ flexGrow: value, flexBasis: 0 }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="flex gap-[clamp(2px,1.2%,10px)] ps-8 pt-2"
      >
        {columns.map((column, i) => (
          <span
            key={column.key}
            className="min-w-0 flex-1 text-center text-ink-2 text-sm"
          >
            {i % labelEvery === 0 ? column.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Names each series by its colour, with what it adds up to. */
export function ChartLegend({
  items,
  className,
}: {
  items: readonly {
    key: string;
    name: string;
    tone: ChartTone;
    total: string;
  }[];
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1.5", className)}>
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5 text-base">
          <span
            aria-hidden="true"
            className={cn("size-3 shrink-0 rounded-[3px]", FILL[item.tone])}
          />
          <span className="text-ink">{item.name}</span>
          <span className="text-ink-2 tabular-nums">{item.total}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A line of values over time, small, beside a number that says the same.
 * Decoration: hidden from screen readers.
 */
export function Sparkline({
  values,
  tone = "surface",
  className,
}: {
  values: readonly number[];
  /** On the app's cards, or on the hero, which is the accent. */
  tone?: "surface" | "hero";
  className?: string;
}) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const step = 100 / (values.length - 1);
  const points = values
    .map(
      (v, i) => `${(i * step).toFixed(2)},${(30 - (v / max) * 28).toFixed(2)}`,
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn("h-10 w-full rtl:-scale-x-100", className)}
    >
      <polyline
        points={points}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className={tone === "hero" ? "stroke-accent-ink" : "stroke-chart-1"}
      />
    </svg>
  );
}

export type RankItem = {
  key: string;
  label: string;
  /** A second line: where it was asked, a hint. */
  detail?: string;
  value: number;
  /** The value in words ("6 פעמים"). */
  valueLabel: string;
};

/** What came first, as a list: each line its words, a bar and its value. */
export function RankBars({
  items,
  className,
}: {
  items: readonly RankItem[];
  className?: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ol className={cn("flex flex-col gap-3", className)}>
      {items.map((item) => (
        <li key={item.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-ink text-md">
              {item.label}
              {item.detail ? (
                <span className="block text-base text-ink-2">
                  {item.detail}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-base text-ink-2 tabular-nums">
              {item.valueLabel}
            </span>
          </div>
          <span aria-hidden="true" className="h-1.5 rounded-full bg-surface-2">
            <span
              className="block h-full rounded-full bg-chart-1"
              style={{ width: `${(item.value / max) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * A cell's fill, by its share of the grid's most: four steps of one colour,
 * the lightest still apart from an empty cell's fill in light and dark, and
 * each apart from the next.
 */
const HEAT = [
  "bg-chart-1/35",
  "bg-chart-1/60",
  "bg-chart-1/80",
  "bg-chart-1",
] as const;

/** An empty cell's fill, first on the scale too, so it reads as none. */
const NONE = "bg-surface-2";

function heatOf(value: number, most: number) {
  if (value <= 0 || most <= 0) return NONE;
  const step = Math.ceil((value / most) * HEAT.length) - 1;
  return HEAT[Math.min(HEAT.length - 1, Math.max(0, step))];
}

export type HeatGridProps = {
  /** One per row, first at the top: its label at the start ("ו׳"). */
  rows: readonly { key: string; label: string }[];
  /** One per column, first at the start: its label under it ("20"). */
  columns: readonly { key: string; label: string }[];
  /** By row, then by column. */
  values: readonly (readonly number[])[];
  /** The sentence a screen reader hears for the whole grid. */
  summary: string;
  /** Labels every this many columns, the first always. */
  labelEvery?: number;
  /** The scale's two ends, beside its steps ("פחות", "יותר"). */
  less: string;
  more: string;
  className?: string;
};

/**
 * Rows by columns of one measure (A4b: weekdays by hours, the rounds sent):
 * a cell darker the more it holds, in four steps of the first chart colour
 * and the card's fill for none, with a 2px gap of the card between cells and
 * a scale under it. One image for a screen reader, named by its sentence;
 * its numbers are in a `ChartTable` beside it.
 */
export function HeatGrid({
  rows,
  columns,
  values,
  summary,
  labelEvery = 1,
  less,
  more,
  className,
}: HeatGridProps) {
  const most = Math.max(0, ...values.flat());
  return (
    <div
      role="img"
      aria-label={summary}
      className={cn("flex flex-col gap-3", className)}
    >
      <div
        aria-hidden="true"
        className="grid items-center gap-0.5"
        style={{
          gridTemplateColumns: `auto repeat(${columns.length}, minmax(0, 1fr))`,
        }}
      >
        {rows.map((row, r) => [
          <span key={`${row.key}:label`} className="pe-2 text-ink-2 text-sm">
            {row.label}
          </span>,
          ...columns.map((column, c) => (
            <span
              key={`${row.key}:${column.key}`}
              className={cn(
                "h-6 rounded-[4px] md:h-7",
                heatOf(values[r]?.[c] ?? 0, most),
              )}
            />
          )),
        ])}
        <span />
        {columns.map((column, c) => (
          <span
            key={`${column.key}:label`}
            className="pt-1 text-center text-ink-2 text-sm tabular-nums"
          >
            {c % labelEvery === 0 ? column.label : ""}
          </span>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="flex items-center gap-1.5 text-ink-2 text-sm"
      >
        <span>{less}</span>
        {[NONE, ...HEAT].map((fill) => (
          <span key={fill} className={cn("size-3 rounded-[3px]", fill)} />
        ))}
        <span>{more}</span>
      </div>
    </div>
  );
}

const STATUS_STROKE = {
  success: "stroke-success",
  warning: "stroke-warning",
  danger: "stroke-danger",
  quiet: "stroke-edge/50",
} as const;

const RADIUS = 40;
const CIRCLE = 2 * Math.PI * RADIUS;

/**
 * Parts of a whole as a ring, with something in its middle (a share, a
 * count). Statuses only, each named in words beside it: hidden from screen
 * readers.
 */
export function Donut({
  parts,
  children,
  className,
}: {
  parts: readonly {
    key: string;
    value: number;
    tone: keyof typeof STATUS_STROKE;
  }[];
  children?: ReactNode;
  className?: string;
}) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const gap = shown.length > 1 ? 1.6 : 0;
  let start = 0;
  return (
    <div
      className={cn(
        "relative grid size-32 shrink-0 place-items-center",
        className,
      )}
    >
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          strokeWidth="11"
          className="stroke-surface-2"
        />
        {total > 0
          ? shown.map((part) => {
              const length = (part.value / total) * CIRCLE;
              const dash = Math.max(0, length - gap);
              const circle = (
                <circle
                  key={part.key}
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  strokeWidth="11"
                  strokeDasharray={`${dash} ${CIRCLE - dash}`}
                  strokeDashoffset={-start}
                  className={STATUS_STROKE[part.tone]}
                />
              );
              start += length;
              return circle;
            })
          : null}
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

/**
 * A chart's numbers as a table: a row per column of the chart (a day), a
 * column per series and their total. On a desktop beside the chart; on a
 * phone or tablet behind the card's "כטבלה".
 */
export function ChartTable({
  caption,
  rowLabel,
  totalLabel,
  rows,
  series,
  total,
  format = String,
  className,
}: {
  caption: string;
  /** The first column's header ("יום"). */
  rowLabel: string;
  totalLabel: string;
  rows: readonly { key: string; label: string }[];
  series: readonly Pick<
    ChartSeriesProps,
    "key" | "name" | "values" | "format"
  >[];
  /** A total column, on by default for stacked series; off for unlike ones. */
  total?: boolean;
  format?: (value: number) => string;
  className?: string;
}) {
  const many = total ?? series.length > 1;
  return (
    <DataTable
      caption={caption}
      className={className}
      columns={[
        { key: "row", label: rowLabel },
        ...series.map((s) => ({
          key: `s-${s.key}`,
          label: s.name,
          align: "end" as const,
          numeric: true,
        })),
        ...(many
          ? [
              {
                key: "total",
                label: totalLabel,
                align: "end" as const,
                numeric: true,
              },
            ]
          : []),
      ]}
      rows={rows.map((row, i) => ({
        key: row.key,
        cells: {
          // A day on one line ("יום שני, 1.2"): the column stays at the start
          // while the numbers scroll, and three lines a row would make a
          // month's table three times as long.
          row: <span className="whitespace-nowrap">{row.label}</span>,
          ...Object.fromEntries(
            series.map((s) => [
              `s-${s.key}`,
              (s.format ?? format)(s.values[i] ?? 0),
            ]),
          ),
          ...(many
            ? {
                total: format(
                  series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0),
                ),
              }
            : {}),
        },
      }))}
    />
  );
}
