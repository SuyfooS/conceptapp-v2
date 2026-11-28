import {
  type Cadence,
  type CallsView,
  type ConsoleHealth,
  consoleHealthView,
  ERROR_SHARES,
  type ErrorPlaceView,
  type ErrorsView,
  type HealthAlert,
  type HealthVault,
  HOURLY_ROWS,
  type JobView,
  jobNeedsSomeone,
} from "@domain/console-health";
import { inboxAgo } from "@domain/notifications";
import { ISRAEL_TIME_ZONE } from "@domain/shabbat";
import { cn } from "@ui/cn";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageSection } from "@ui/page";
import {
  CircleAlert,
  CircleCheck,
  KeyRound,
  TriangleAlert,
  Unplug,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Fragment, type ReactNode } from "react";

type T = Awaited<ReturnType<typeof getTranslations<"admin.health">>>;

/** The card's words for times, counts and names, read once. */
type Words = {
  t: T;
  ltr: (chunks: ReactNode) => ReactNode;
  /** How long ago, by the database's clock: "לפני 5 דקות". */
  ago: (iso: string) => string;
  /** A moment on Israel's clock, with its day. */
  time: (iso: string) => string;
  jobName: (job: JobView) => ReactNode;
  /** The same in a sentence: a name no migration gives, as it is. */
  jobLabel: (job: JobView) => string;
  cadence: (cadence: Cadence | null) => ReactNode;
  place: (place: ErrorPlaceView) => ReactNode;
  kind: (place: ErrorPlaceView) => ReactNode;
};

async function wordsFor(at: string): Promise<Words> {
  const [t, format] = await Promise.all([
    getTranslations("admin.health"),
    getFormatter(),
  ]);
  const now = new Date(at);
  const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;
  return {
    t,
    ltr,
    ago: (iso) => {
      const instant = new Date(iso);
      const ago = inboxAgo(instant, now);
      if (ago?.unit === "now") return t("ago.now");
      if (ago) return t(`ago.${ago.unit}`, { count: ago.count });
      return format.dateTime(instant, {
        day: "numeric",
        month: "numeric",
        timeZone: ISRAEL_TIME_ZONE,
      });
    },
    time: (iso) =>
      format.dateTime(new Date(iso), {
        day: "numeric",
        month: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: ISRAEL_TIME_ZONE,
      }),
    jobName: (job) => {
      if (job.known) return t(`jobs.names.${job.known}`);
      if (job.name === "") return t("jobs.unnamed");
      return <span dir="ltr">{job.name}</span>;
    },
    jobLabel: (job) => {
      if (job.known) return t(`jobs.names.${job.known}`);
      return job.name === "" ? t("jobs.unnamed") : job.name;
    },
    cadence: (cadence) => {
      if (cadence === null) return t("jobs.missing");
      switch (cadence.every) {
        case "minute":
          return t("jobs.every.minute");
        case "minutes":
          return t("jobs.every.minutes", { count: cadence.count });
        case "hour":
          return t("jobs.every.hour");
        case "day":
          return t("jobs.every.day");
        case "other":
          return t.rich("jobs.every.other", {
            schedule: cadence.schedule,
            ltr,
          });
      }
    },
    place: (place) =>
      place.address === null ? (
        t("errors.unknownPlace")
      ) : (
        <span dir="ltr" className="wrap-anywhere">
          {place.address}
        </span>
      ),
    kind: (place) =>
      place.kind
        ? t(`errors.kinds.${place.kind}`)
        : t.rich("errors.kinds.other", { kind: place.rawKind, ltr }),
  };
}

/**
 * The console's card for errors and the database's jobs (closing the pilot,
 * PR 14), for platform admins: what needs someone first, in the warning
 * colour (a value missing from Vault, so the jobs call nothing; the jobs'
 * calls the site refused with 401, a wrong `cron_secret`, and calls that
 * failed otherwise, each only while no call succeeded since; a job whose
 * last run failed; jobs that run often and stopped; jobs missing or off;
 * errors in the last day), then the errors by place, the newest first,
 * with their counts in 24 hours and 7 days, and each pg_cron job's last
 * success and failure, with what pg_net keeps of the answers. Counts and times only, from `public.admin_health`:
 * never a message, a command, a body or a secret. Phone: one after the
 * other; tablet: errors and jobs side by side; desktop: a table each. Also
 * on /design/console with mock data.
 */
export async function HealthCard({ health }: { health: ConsoleHealth }) {
  const view = consoleHealthView(health);
  const words = await wordsFor(view.at);
  const { t } = words;
  const { errors, jobs, calls } = view;

  return (
    <PageSection title={t("title")} className="flex flex-col gap-4">
      <p className="-mt-1 px-1 text-ink-2 text-sm">{t("subtitle")}</p>
      {view.alerts.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {view.alerts.map((alert) => (
            <li
              key={alertKey(alert)}
              className="flex items-start gap-2 rounded-card bg-warning-soft px-4 py-3 text-ink"
            >
              <CircleAlert
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-warning"
              />
              <span className="min-w-0">
                <AlertText alert={alert} words={words} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 md:items-start xl:grid-cols-1">
        <PageSection title={t("errors.title")} level={3}>
          {errors.places.length === 0 && errors.overflows.length === 0 ? (
            <p className="px-1">{t("errors.none")}</p>
          ) : (
            <>
              <p className="px-1 text-ink-2 text-sm">
                {t.rich("errors.summary", {
                  day: errors.day,
                  week: errors.week,
                  ltr: words.ltr,
                })}
              </p>
              <div className="xl:hidden">
                <ErrorList view={view.errors} words={words} />
              </div>
              <div className="hidden xl:block">
                <ErrorTable view={view.errors} words={words} />
              </div>
            </>
          )}
          {errors.more > 0 ? (
            <p className="px-1 text-ink-2 text-sm">
              {t("errors.more", { count: errors.more })}
            </p>
          ) : null}
        </PageSection>
        <PageSection title={t("jobs.title")} level={3}>
          <p className="px-1 text-ink-2 text-sm">{t("jobs.summary")}</p>
          {jobs === null ? (
            <p className="px-1">{t("jobs.unread")}</p>
          ) : (
            <>
              <div className="xl:hidden">
                <JobList jobs={jobs} words={words} />
              </div>
              <div className="hidden xl:block">
                <JobTable jobs={jobs} words={words} />
              </div>
            </>
          )}
          <Calls calls={calls} vault={view.vault} words={words} />
        </PageSection>
      </div>
    </PageSection>
  );
}

function alertKey(alert: HealthAlert): string {
  return alert.key === "jobFailing" ? `jobFailing:${alert.job.key}` : alert.key;
}

/** One alert's words. */
function AlertText({ alert, words }: { alert: HealthAlert; words: Words }) {
  const { t, ltr, ago } = words;
  const when = (iso: string | null) => (iso ? ago(iso) : t("ago.now"));
  switch (alert.key) {
    case "vaultMissing":
      return t.rich("alerts.vaultMissing", { missing: alert.missing, ltr });
    case "unauthorized":
      return t.rich("alerts.unauthorized", {
        count: alert.count,
        ago: when(alert.lastAt),
        ltr,
      });
    case "callsFailed":
      return t.rich("alerts.callsFailed", {
        count: alert.count,
        ago: when(alert.lastAt),
        ltr,
      });
    case "jobFailing":
      return t("alerts.jobFailing", {
        job: words.jobLabel(alert.job),
        ago: when(alert.job.lastFailureAt),
      });
    case "jobsStalled":
      return t("alerts.jobsStalled", {
        count: alert.jobs.length,
        jobs: alert.jobs.map(words.jobLabel).join(", "),
      });
    case "jobsMissing":
      return t("alerts.jobsMissing", {
        count: alert.jobs.length,
        jobs: alert.jobs.map(words.jobLabel).join(", "),
      });
    case "jobsOff":
      return t("alerts.jobsOff", { count: alert.count });
    case "errors": {
      // The errors with a place first, then each share's past its cap: the
      // first sentence says the day when no error kept its place.
      const sentences: { key: string; text: ReactNode }[] = [];
      if (alert.count > 0) {
        sentences.push({
          key: "placed",
          text: alert.atLeast
            ? t.rich("alerts.errorsAtLeast", {
                count: alert.count,
                places: alert.places,
                ltr,
              })
            : t("alerts.errors", { count: alert.count, places: alert.places }),
        });
      }
      for (const share of ERROR_SHARES) {
        const count = alert.overflow[share];
        if (count === 0) continue;
        sentences.push({
          key: share,
          text:
            sentences.length === 0
              ? t(`alerts.errorsNoPlace.${share}`, { count })
              : t(`alerts.errorsOverflow.${share}`, { count }),
        });
      }
      return sentences.map((sentence, at) => (
        <Fragment key={sentence.key}>
          {at > 0 ? " " : null}
          {sentence.text}
        </Fragment>
      ));
    }
  }
}

/** Phone and tablet: the places, the newest first, then what passed the cap. */
function ErrorList({ view, words }: { view: ErrorsView; words: Words }) {
  const { t, ltr } = words;
  return (
    <ListGroup>
      {view.places.map((place) => (
        <ListRow
          key={place.key}
          title={words.place(place)}
          subtitle={
            <span className="flex flex-col">
              <span>{words.kind(place)}</span>
              <span>
                {t.rich("errors.counts", {
                  day: place.day,
                  week: place.week,
                  ltr,
                })}
              </span>
            </span>
          }
          trailing={
            <span className="text-ink-2 text-sm">
              {t("errors.lastSeen", { ago: words.ago(place.lastAt) })}
            </span>
          }
        />
      ))}
      {view.overflows.map((overflow) => (
        <ListRow
          key={`overflow:${overflow.share}`}
          leading={<TriangleAlert />}
          title={t(`errors.overflow.${overflow.share}`)}
          subtitle={
            <span className="flex flex-col">
              <span>
                {t.rich(`errors.overflowHint.${overflow.share}`, {
                  rows: HOURLY_ROWS[overflow.share],
                  ltr,
                })}
              </span>
              <span>
                {t.rich("errors.counts", {
                  day: overflow.day,
                  week: overflow.week,
                  ltr,
                })}
              </span>
            </span>
          }
        />
      ))}
    </ListGroup>
  );
}

const th = "px-5 pt-4 pb-2.5 text-start font-medium text-ink-2 text-sm";
const td = "px-5 py-3 border-line border-t";

/** Desktop: one row a place, its kind, both counts and when, in columns. */
function ErrorTable({ view, words }: { view: ErrorsView; words: Words }) {
  const { t } = words;
  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-card">
      <table className="w-full border-collapse">
        <caption className="sr-only">{t("errors.tableLabel")}</caption>
        <thead>
          <tr>
            <th scope="col" className={th}>
              {t("errors.place")}
            </th>
            <th scope="col" className={th}>
              {t("errors.kind")}
            </th>
            <th scope="col" className={th}>
              {t("errors.day")}
            </th>
            <th scope="col" className={th}>
              {t("errors.week")}
            </th>
            <th scope="col" className={th}>
              {t("errors.last")}
            </th>
          </tr>
        </thead>
        <tbody>
          {view.places.map((place) => (
            <tr key={place.key}>
              <th scope="row" className={cn(td, "text-start font-medium")}>
                {words.place(place)}
              </th>
              <td className={td}>{words.kind(place)}</td>
              <td className={td}>{place.day}</td>
              <td className={td}>{place.week}</td>
              <td className={cn(td, "text-ink-2")}>
                {words.ago(place.lastAt)}
              </td>
            </tr>
          ))}
          {view.overflows.map((overflow) => (
            <tr key={`overflow:${overflow.share}`}>
              <th scope="row" className={cn(td, "text-start font-medium")}>
                {t(`errors.overflow.${overflow.share}`)}
              </th>
              <td className={cn(td, "text-ink-2")}>
                {t.rich(`errors.overflowHint.${overflow.share}`, {
                  rows: HOURLY_ROWS[overflow.share],
                  ltr: words.ltr,
                })}
              </td>
              <td className={td}>{overflow.day}</td>
              <td className={td}>{overflow.week}</td>
              <td className={td} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A job's state, in the warning colour when it needs someone. */
function JobState({ job, words }: { job: JobView; words: Words }) {
  return (
    <span
      className={
        jobNeedsSomeone(job.state) ? "font-medium text-warning" : "text-ink-2"
      }
    >
      {words.t(`jobs.states.${job.state}`)}
    </span>
  );
}

/** A job's last success, in words. */
function successOf(job: JobView, words: Words): string {
  return job.lastSuccessAt
    ? words.t("jobs.lastSuccess", { ago: words.ago(job.lastSuccessAt) })
    : words.t("jobs.noSuccess");
}

/** Phone and tablet: one row a job, what needs someone first. */
function JobList({ jobs, words }: { jobs: JobView[]; words: Words }) {
  const { t } = words;
  return (
    <ListGroup>
      {jobs.map((job) => (
        <ListRow
          key={job.key}
          title={words.jobName(job)}
          subtitle={
            <span className="flex flex-col">
              <span>{words.cadence(job.cadence)}</span>
              {job.state === "missing" ? null : (
                <>
                  <span>{successOf(job, words)}</span>
                  {job.lastFailureAt ? (
                    <span>
                      {t("jobs.lastFailure", {
                        ago: words.ago(job.lastFailureAt),
                      })}{" "}
                      · {t("jobs.failures", { count: job.failures })}
                    </span>
                  ) : (
                    <span>{t("jobs.noFailure")}</span>
                  )}
                </>
              )}
            </span>
          }
          trailing={<JobState job={job} words={words} />}
        />
      ))}
    </ListGroup>
  );
}

/** Desktop: one row a job, its cadence, last success and failure in columns. */
function JobTable({ jobs, words }: { jobs: JobView[]; words: Words }) {
  const { t } = words;
  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-card">
      <table className="w-full border-collapse">
        <caption className="sr-only">{t("jobs.tableLabel")}</caption>
        <thead>
          <tr>
            <th scope="col" className={th}>
              {t("jobs.job")}
            </th>
            <th scope="col" className={th}>
              {t("jobs.when")}
            </th>
            <th scope="col" className={th}>
              {t("jobs.success")}
            </th>
            <th scope="col" className={th}>
              {t("jobs.failure")}
            </th>
            <th scope="col" className={th}>
              {t("jobs.state")}
            </th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.key}>
              <th scope="row" className={cn(td, "text-start font-medium")}>
                {words.jobName(job)}
              </th>
              <td className={td}>{words.cadence(job.cadence)}</td>
              <td className={cn(td, "text-ink-2")}>
                {job.state === "missing" ? null : successOf(job, words)}
              </td>
              <td className={cn(td, "text-ink-2")}>
                {job.state === "missing" ? null : job.lastFailureAt ? (
                  <span className="flex flex-col">
                    <span>
                      {t("jobs.lastFailure", {
                        ago: words.ago(job.lastFailureAt),
                      })}
                    </span>
                    <span>{t("jobs.failures", { count: job.failures })}</span>
                  </span>
                ) : (
                  t("jobs.noFailure")
                )}
              </td>
              <td className={td}>
                <JobState job={job} words={words} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * What pg_net keeps of the answers to the jobs' calls: the 401s first. A
 * trouble that a good answer came after is said in plain words, not the
 * warning colour.
 */
function Calls({
  calls,
  vault,
  words,
}: {
  calls: CallsView | null;
  vault: HealthVault | null;
  words: Words;
}) {
  const { t, ltr } = words;
  const last = (iso: string | null, stillOn = true) => {
    if (!iso) return undefined;
    const ago = words.ago(iso);
    return stillOn
      ? t("calls.last", { ago })
      : t("calls.lastThenFine", { ago });
  };
  return (
    <PageSection title={t("calls.title")} level={3} className="pt-1">
      {vault === null ? (
        <p className="px-1">{t.rich("calls.vaultUnread", { ltr })}</p>
      ) : null}
      {calls === null ? (
        <p className="px-1">{t("calls.unread")}</p>
      ) : calls.since === null ? (
        <p className="px-1">{t.rich("calls.none", { ltr })}</p>
      ) : (
        <>
          <p className="px-1 text-ink-2 text-sm">
            {t.rich("calls.since", { time: words.time(calls.since), ltr })}
          </p>
          <ListGroup>
            <ListRow
              leading={<KeyRound />}
              title={t.rich("calls.unauthorized", { ltr })}
              subtitle={last(calls.lastUnauthorizedAt, calls.refusedNow)}
              trailing={
                <Count value={calls.unauthorized} warn={calls.refusedNow} />
              }
            />
            <ListRow
              leading={<Unplug />}
              title={t("calls.failed")}
              subtitle={last(calls.lastFailedAt, calls.failingNow)}
              trailing={<Count value={calls.failed} warn={calls.failingNow} />}
            />
            <ListRow
              leading={<CircleCheck />}
              title={t("calls.answered")}
              subtitle={last(calls.lastAnsweredAt)}
              trailing={<Count value={calls.answered} warn={false} />}
            />
          </ListGroup>
        </>
      )}
    </PageSection>
  );
}

function Count({ value, warn }: { value: number; warn: boolean }) {
  return (
    <span className={cn("font-semibold", warn ? "text-warning" : "text-ink")}>
      {value}
    </span>
  );
}
