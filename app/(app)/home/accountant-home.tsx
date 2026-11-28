import { instantIn } from "@domain/availability";
import type { FilesHome } from "@domain/file-holders";
import { firstNameOf } from "@domain/people";
import { clockAt, dayPart } from "@domain/today";
import { Ambient } from "@ui/ambient";
import { Button } from "@ui/button";
import { Card, CardText, CardTitle } from "@ui/card";
import { BADGE_MOST, IconButton } from "@ui/icon-button";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { PersonAvatar } from "@ui/person-row";
import {
  Banknote,
  Bell,
  CircleCheck,
  Clock3,
  FolderLock,
  Hash,
  PencilLine,
  ReceiptText,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useFormatter } from "next-intl";
import { getFormatter } from "next-intl/server";
import type { ReactNode } from "react";
import type { SignOutAction } from "@/app/sign-out-form";
import type { Businesses } from "../businesses";
import { confirmDocumentAction } from "../chat/documents/actions";
import type { DocumentsTodayData } from "../chat/documents/document-screen-types";
import { TodayDocuments } from "../chat/documents/today-documents";
import type { PayHomeData } from "../clock/pay/pay";
import {
  payCaption,
  useHoursText,
  useMonthName,
  useShekels,
} from "../clock/pay/pay-parts";
import type { StationHome } from "../clock/station/station-types";
import {
  PushAskToday,
  type TodayPushAsk,
} from "../notifications/push-ask-today";
import { type AppWording, translator } from "../wording";
import { MyBusinesses } from "./my-businesses";
import { RefreshOnReturn } from "./refresh-on-return";
import { StationCard } from "./station-card";

export type AccountantHomeData = {
  /** ISO timestamp of the moment the screen is read. */
  now: string;
  timeZone: string;
  name: string | null;
  photo: string | null;
  businessName: string;
  /** Null when the business has the clock off: no hours come yet. */
  pay: PayHomeData | null;
  /** What came to the business that nobody in the office opened yet (chat C7). */
  documents?: DocumentsTodayData | null;
  /** The bell and how many lines are unread; null when there is none. */
  bell: { unread: number } | null;
  /**
   * This device is one of the business's running clock stations
   * (`currentStationHome`): sign out when done. Null anywhere else.
   */
  station?: StationHome | null;
  /**
   * The staff's hiring files (profile H6a, `currentFilesHome`), while the
   * module is on and the accountant holds them, not viewing: how many, and
   * what waits in them. Null otherwise.
   */
  files?: (FilesHome & { form101: boolean; href: string }) | null;
  /**
   * The offer of notifications on the phone (closing the pilot, PR 6), as
   * on Today (`TodayData.pushAsk`); never drawn on the clock station.
   */
  pushAsk?: TodayPushAsk | null;
};

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/**
 * Home for someone off the staff, who does the books (payroll P3): the month
 * to pay and its one action, what to look at before paying, and on a desktop
 * the months before. Nothing to punch, no schedule. Phone: one under the
 * other. Tablet: the hero beside the card. Desktop: a third column with the
 * months before. With the clock off, a card says the hours come once it is on.
 * From the same loader as the pay screens (payroll P7), the hero adds the
 * month's estimate before tax while the business shows amounts, and the card
 * how many things the hours engine asks to check. Someone who keeps the books
 * of several businesses (payroll P3b) has them listed last, on phones and
 * tablets, to switch between. On the business's clock station, the card that
 * says to sign out when done comes under the greeting, as on Today; on any
 * other device, the quiet card that offers notifications on the phone comes
 * under the hero (with the clock off, after the rest), as on Today
 * (`PushAskToday`, closing the pilot, PR 6): only the browser can say it
 * comes, after Home is drawn, so nothing above it moves, and what comes
 * after it moves down as it comes. While
 * the hiring file is on, a card "תיקי העובדים" says how many files miss
 * anything and leads to them (H6a): under what to look at before paying,
 * beside the hero from a tablet up. `base` keeps the links inside the demo
 * on /design/shell.
 */
export async function AccountantHome({
  data,
  wording,
  businesses,
  base = "",
  signOut,
}: {
  data: AccountantHomeData;
  wording: AppWording;
  /** The businesses to switch between, for someone in more than one. */
  businesses?: Businesses | null;
  base?: string;
  /**
   * Signing out from the station's card (`data.station`): `signOut`, or the
   * demo's stand-in, which goes to the station's twin.
   */
  signOut: SignOutAction;
}) {
  const t = translator(wording, "app");
  const format = await getFormatter();
  const clock = clockAt(new Date(data.now), data.timeZone);
  const path = (to: string) => `${base}${to}`;
  const { pay } = data;
  const payHref = (month: string) => path(`/clock/pay?month=${month}`);
  const pushAsk =
    data.pushAsk && !data.station ? (
      <PushAskToday
        ask={data.pushAsk}
        settingsHref={path("/notifications/settings")}
      />
    ) : null;

  return (
    <div className="relative isolate">
      <Ambient className="xl:-start-[17.5rem]" />
      <RefreshOnReturn />
      <PageBody>
        <div className="flex items-center gap-3">
          {/* Named by its picture: the initials are a monogram, not words. */}
          <Link
            href={path("/me")}
            title={t("me.open")}
            className="pressable shrink-0 rounded-full p-0.5 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <PersonAvatar
              name={data.name}
              photo={data.photo}
              label={t("me.open")}
            />
          </Link>
          <div className="min-w-0 flex-1">
            <PageHeader
              eyebrow={t("home.eyebrow", {
                date: format.dateTime(
                  instantIn(clock.date, "12:00", data.timeZone),
                  {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    timeZone: data.timeZone,
                  },
                ),
                business: data.businessName,
              })}
              title={
                data.name
                  ? t("home.greeting", {
                      part: dayPart(clock.time),
                      name: firstNameOf(data.name),
                    })
                  : t("home.title")
              }
            />
          </div>
          {data.bell ? (
            <IconButton
              href={path("/notifications")}
              label={t("notifications.bell")}
              badge={{
                count: data.bell.unread,
                // The badge stops at "99+", and the name says the number shown.
                label:
                  data.bell.unread > BADGE_MOST
                    ? t("notifications.bellCountMore", { count: BADGE_MOST })
                    : t("notifications.bellCount", {
                        count: data.bell.unread,
                      }),
              }}
              icon={<Bell />}
              variant="ghost"
            />
          ) : null}
        </div>

        {/* No lock here: an accountant holds clock.payroll alone, never clock.edit. */}
        {data.station ? (
          <StationCard station={data.station} signOut={signOut} t={t} />
        ) : null}

        {pay ? (
          <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)] xl:gap-8">
            <div className="flex min-w-0 flex-col gap-6 xl:gap-8">
              <PayMonthCard
                pay={pay}
                wording={wording}
                href={payHref(pay.month)}
              />
              {pushAsk}
            </div>
            <div className="flex flex-col gap-6 xl:gap-8">
              <BeforeCard
                pay={pay}
                wording={wording}
                href={payHref(pay.month)}
                detailsHref={path(`/clock/pay/details?month=${pay.month}`)}
              />
              {data.files ? (
                <FilesCard files={data.files} wording={wording} />
              ) : null}
            </div>
            <div className="hidden xl:block">
              <EarlierMonths pay={pay} wording={wording} hrefFor={payHref} />
            </div>
          </div>
        ) : (
          <Card
            tone="flat"
            padding="lg"
            className="flex flex-col gap-2 md:max-w-xl"
          >
            <CardTitle as="h2">{t("home.accountant.noClock.title")}</CardTitle>
            <CardText>{t("home.accountant.noClock.body")}</CardText>
          </Card>
        )}
        {!pay && data.files ? (
          <FilesCard
            files={data.files}
            wording={wording}
            className="md:max-w-xl"
          />
        ) : null}
        {data.documents ? (
          <TodayDocuments
            data={data.documents}
            base={path("/chat/documents")}
            confirm={confirmDocumentAction.bind(null, data.documents.business)}
            className="md:max-w-xl"
          />
        ) : null}
        {pay ? null : pushAsk}
        <MyBusinesses
          businesses={businesses}
          wording={wording}
          className="md:max-w-xl"
        />
      </PageBody>
    </div>
  );
}

/**
 * The staff's hiring files: how many miss anything, the 101s not in while
 * the business takes them in the app, the accounts to look at, and the way
 * to them. With no manager or worker yet there are no files: one line says
 * so and when they come, with no "complete" line and no way to an empty
 * list. A quiet card: the pay hero keeps the page's one main action.
 */
export function FilesCard({
  files,
  wording,
  className,
}: {
  files: NonNullable<AccountantHomeData["files"]>;
  wording: AppWording;
  className?: string;
}) {
  const t = translator(wording, "app.home.accountant.files");
  const none = files.files === 0;
  const lines = none
    ? [t("none")]
    : [
        t("missing", { count: files.missing }),
        files.form101 && files.form101Open > 0
          ? t("form101", { count: files.form101Open })
          : null,
        files.bankReviews > 0
          ? t("reviews", { count: files.bankReviews })
          : null,
      ].filter((line): line is string => line !== null);
  return (
    <section aria-labelledby="files-home-title" className={className}>
      <Card padding="lg" className="flex flex-col gap-3">
        <CardTitle as="h2" id="files-home-title">
          {t("title")}
        </CardTitle>
        {lines.map((line) => (
          <CardText key={line}>{line}</CardText>
        ))}
        {none ? null : (
          <Button asChild variant="secondary" className="self-start">
            <Link href={files.href}>
              <FolderLock aria-hidden="true" />
              {t("open")}
            </Link>
          </Button>
        )}
      </Card>
    </section>
  );
}

/** The month to pay, on the business's colour, with the screen's one action. */
function PayMonthCard({
  pay,
  wording,
  href,
}: {
  pay: PayHomeData;
  wording: AppWording;
  href: string;
}) {
  const t = translator(wording, "app.home.accountant");
  const tPay = translator(wording, "app.pay");
  const hours = useHoursText();
  const shekels = useShekels();
  const format = useMonthOnly();
  const label = t("title", { month: format(pay.month) });
  return (
    <section aria-label={label}>
      <Card tone="hero" padding="lg" className="flex flex-col gap-4">
        <h2 className="font-medium text-base">{label}</h2>
        <p>
          {tPay.rich("hours", {
            hours: hours(pay.minutes),
            ltr: (chunks) => (
              <span dir="ltr" className="font-bold text-2xl tabular-nums">
                {chunks}
              </span>
            ),
          })}
          {/* As on /clock/pay: shifts and the engine's remarks each on their own. */}
          <span className="block text-base">
            {payCaption(tPay, {
              people: pay.people,
              shifts: pay.toCheck,
              remarks: pay.remarks,
            })}
          </span>
          {/* The month's estimate, while the business shows amounts. */}
          {pay.estimate ? (
            <span className="mt-1 block text-base">
              {tPay.rich("estimate.total", {
                ltr: (chunks) => (
                  <span dir="ltr" className="font-semibold tabular-nums">
                    {chunks}
                  </span>
                ),
                amount: shekels(pay.estimate.agorot),
              })}
              {pay.estimate.missing > 0 ? (
                <span className="block text-sm">
                  {tPay("estimate.missing", { count: pay.estimate.missing })}
                </span>
              ) : null}
            </span>
          ) : null}
        </p>
        <Button
          asChild
          size="lg"
          variant="secondary"
          className="bg-accent-ink text-accent hover:bg-accent-ink hover:opacity-90 active:bg-accent-ink focus-visible:outline-accent-ink"
        >
          <Link href={href}>
            <ReceiptText aria-hidden="true" />
            {t("open")}
          </Link>
        </Button>
      </Card>
    </section>
  );
}

/** A month's name alone, as the hero says it. */
function useMonthOnly(): (month: string) => string {
  const format = useFormatter();
  return (month) =>
    format.dateTime(new Date(`${month}-15T12:00:00Z`), {
      month: "long",
      timeZone: "UTC",
    });
}

/** What to look at before paying, each leading into the month. */
function BeforeCard({
  pay,
  wording,
  href,
  detailsHref,
}: {
  pay: PayHomeData;
  wording: AppWording;
  href: string;
  /** Everyone's details for payroll on one screen, for the month. */
  detailsHref: string;
}) {
  const t = translator(wording, "app.home.accountant");
  const tPay = translator(wording, "app.pay.beforePayroll");
  const rows = [
    pay.before.ownerOnly > 0
      ? {
          key: "ownerOnly",
          icon: <Clock3 />,
          text: tPay("ownerOnly", { count: pay.before.ownerOnly }),
          href,
        }
      : null,
    pay.before.waiting > 0
      ? {
          key: "waiting",
          icon: <Clock3 />,
          text: tPay("waiting", { count: pay.before.waiting }),
          href,
        }
      : null,
    pay.before.open > 0
      ? {
          key: "open",
          icon: <Clock3 />,
          text: tPay("open", { count: pay.before.open }),
          href,
        }
      : null,
    pay.before.corrected > 0
      ? {
          key: "corrected",
          icon: <PencilLine />,
          text: tPay("corrected", { count: pay.before.corrected }),
          href,
        }
      : null,
    // Leads to the month with only them listed.
    pay.before.noWage > 0
      ? {
          key: "noWage",
          icon: <Banknote />,
          text: tPay("noWage", { count: pay.before.noWage }),
          href: `${href}&show=noWage`,
        }
      : null,
    // Who has shifts and no payroll number (payroll P5): to everyone's
    // details, where the numbers are typed (closing the pilot, PR 22).
    pay.before.noNumber > 0
      ? {
          key: "noNumber",
          icon: <Hash />,
          text: tPay("noNumber", { count: pay.before.noNumber }),
          href: detailsHref,
        }
      : null,
    // What the hours engine asks to check, in words on the month (P7).
    pay.remarks > 0
      ? {
          key: "remarks",
          icon: <TriangleAlert />,
          text: t("remarks", { count: pay.remarks }),
          href,
        }
      : null,
  ].filter((row) => row !== null);
  return (
    <PageSection title={t("before.title")}>
      {rows.length > 0 ? (
        <ListGroup>
          {rows.map((row) => (
            <ListRow
              key={row.key}
              href={row.href}
              leading={row.icon}
              title={row.text}
            />
          ))}
        </ListGroup>
      ) : pay.people === 0 ? (
        // No hours at all: nothing is "closed and approved" yet.
        <Card>
          <p className="text-ink-2">{t("before.noHours")}</p>
        </Card>
      ) : (
        <Card className="flex items-start gap-3">
          <CircleCheck
            aria-hidden="true"
            className="size-5 shrink-0 text-success"
          />
          <p className="text-ink-2">{t("before.nothing")}</p>
        </Card>
      )}
      {pay.before.rounding ? (
        <p className="px-1 text-ink-2 text-sm">{tPay("rounding")}</p>
      ) : null}
    </PageSection>
  );
}

/** The months before, for a desktop: each with its hours, leading to it. */
function EarlierMonths({
  pay,
  wording,
  hrefFor,
}: {
  pay: PayHomeData;
  wording: AppWording;
  hrefFor: (month: string) => string;
}) {
  const t = translator(wording, "app.home.accountant");
  const hours = useHoursText();
  const monthName = useMonthName();
  return (
    <PageSection title={t("earlier.title")}>
      <ListGroup>
        {pay.earlier.map((month) => (
          <ListRow
            key={month.month}
            href={hrefFor(month.month)}
            title={monthName(month.month)}
            subtitle={t.rich("earlier.row", {
              ltr,
              hours: hours(month.minutes),
            })}
          />
        ))}
      </ListGroup>
    </PageSection>
  );
}
