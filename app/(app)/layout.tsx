import { countMyOpenLists } from "@db/lists";
import { pushConfig } from "@db/push/env";
import { waitingChats } from "@domain/chat-sync";
import { accentTokens } from "@domain/color";
import {
  enabledModules,
  holdsPermission,
  isStaff,
  moduleNav,
  seesModule,
} from "@domain/modules";
import { signInPath } from "@domain/passive-sign-in";
import { displayIsraeliMobile } from "@domain/phone";
import { profilePhotoSrc } from "@domain/profile-photos";
import { canWrite } from "@domain/view-as";
import { manifestFor, manifests } from "@modules/registry";
import { accentProps } from "@ui/accent";
import { AppShell, type NavItem } from "@ui/app-shell";
import { AppShellSkeleton } from "@ui/skeleton";
import { House } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { currentPastJobs } from "../(account)/me/past/past-file";
import { PastJobsSection } from "../(account)/me/past/past-jobs";
import { currentPlatformRole } from "../(admin)/staff";
import { signOut } from "../(auth)/actions";
import { assistantConnected } from "../assistant/model";
import { ClientMessages } from "../client-messages";
import { ReleaseNote } from "../release-note";
import {
  AssistantLauncher,
  type AssistantSuggestion,
} from "./assistant-launcher";
import { currentBusinesses } from "./businesses";
import { currentChatRows } from "./chat/chat";
import { currentWording } from "./current-wording";
import { departmentsAccess } from "./departments/departments";
import { DepartureNotice } from "./departure-notice";
import { currentDeparture } from "./departures";
import { drawerMenu } from "./drawer-menu";
import { currentMember } from "./member";
import { currentModes } from "./modes";
import { moduleIcons } from "./module-icons";
import { currentModules } from "./modules";
import { NoBusinessScreen } from "./no-business";
import { PushRegistration } from "./notifications/push-registration";
import { LostOrdersNotice } from "./orders/outbox-notice";
import { OrdersOutbox } from "./orders-outbox";
import { ViewAsBanner } from "./view-as-banner";
import { baseWording, translator } from "./wording";
import { WordingProvider } from "./wording-provider";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// The signed-in app. Who is signed in is read per request, so the frame
// streams in behind a Suspense boundary (cacheComponents). The frame's words
// go outside it (fix F8), so one element covers the loading screen and both
// of Shell's branches.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <ClientMessages at="(app)">
      <Suspense fallback={<Loading />}>
        <Shell>{children}</Shell>
      </Suspense>
    </ClientMessages>
  );
}

// Before anyone is read: the app's own words.
function Loading() {
  const t = translator(baseWording, "app");
  return <AppShellSkeleton label={t("loading")} />;
}

async function Shell({ children }: { children: ReactNode }) {
  const member = await currentMember();
  if (!member) redirect(signInPath);

  if (!member.membership) {
    // The ConceptApp team works in the console, not inside a business.
    if (await currentPlatformRole()) redirect("/admin");
    // Taken off the team of their last business: which one, said once more
    // each time, since nothing else of it is theirs to read; and the
    // businesses they left whose file they can still read (profile H5c).
    const [left, jobs] = await Promise.all([
      currentDeparture(member),
      currentPastJobs(),
    ]);
    return (
      <NoBusinessScreen
        signOut={signOut}
        left={left?.name ?? null}
        past={
          jobs.length > 0 ? (
            <PastJobsSection jobs={jobs} wording={baseWording} />
          ) : null
        }
      />
    );
  }

  const { business, role, perms, namedRole } = member.membership;
  const on = enabledModules(manifests, business.modules);
  // A module hidden from their role (the roles plan's R13) has no tab, so
  // nothing is counted for it.
  const sees = (key: "lists" | "chat" | "order_taking") =>
    on.includes(key) && seesModule(manifestFor(key), { role, perms });
  const [enabled, wording, businesses, openLists, chats, left, modes, depts] =
    await Promise.all([
      currentModules(),
      currentWording(),
      // Someone in more than one business switches from the sidebar too.
      currentBusinesses(),
      // The Lists tab carries the open lists the person holds; none while
      // viewing as someone, who holds none.
      sees("lists") && !member.viewing
        ? countMyOpenLists(member.userId, business.id).catch((error: Error) => {
            console.error("counting open lists failed", error.message);
            return 0;
          })
        : 0,
      // The Chat tab carries the chats with something waiting for the person
      // (`waitingChats`), drawn here and again when a chat screen sees the
      // count move; none while viewing as someone, who reads no chat, and none
      // for someone off the staff, who is in none. The same read as Today's
      // chat part (`currentChatRows`), sent once.
      sees("chat") && !member.viewing && isStaff(role)
        ? currentChatRows(business.id)
            .then((rows) => (rows === "notYet" ? 0 : waitingChats(rows)))
            .catch((error: { code?: string }) => {
              console.error(
                "counting chats failed",
                error.code ?? "without a code",
              );
              return 0;
            })
        : 0,
      // Taken off the team of a business, and still in this one: said above
      // the screen until they say they saw it, whichever was open then.
      currentDeparture(member),
      // The modes this person is in (waiter mode, P4): their items under
      // their own paths, with what needs action counted. One more read while
      // a module with a mode is on, and none for someone off the staff.
      isStaff(role) && sees("order_taking") ? currentModes() : [],
      // The department screens, for someone who reads any (D2d).
      departmentsAccess().catch(() => null),
    ]);
  // The business's words: its tab names and role names may be its own.
  const t = translator(wording, "app");
  const tm = translator(wording, "modules");
  // Home carries the notifications that need the person to act (the bell on
  // Today counts them all); none while viewing as someone.
  const toAct =
    enabled.includes("notifications") && !member.viewing
      ? member.unread.action
      : 0;
  // Home, then one item per enabled module the role reaches; someone off the
  // staff (an accountant) gets the modules' own tabs for them instead.
  const nav: NavItem[] = [
    {
      href: "/home",
      label: t("nav.home"),
      icon: <House />,
      exact: true,
      count: toAct > 0 ? toAct : undefined,
    },
    ...moduleNav(manifests, enabled, { role, perms }).map((entry) => ({
      href: entry.href,
      label: entry.outside
        ? tm(`${entry.key}.outsideNav` as never)
        : tm(`${entry.key}.name`),
      icon: moduleIcons[entry.icon],
      count:
        entry.key === "lists" && openLists > 0
          ? openLists
          : entry.key === "chat" && chats > 0
            ? chats
            : undefined,
    })),
  ];
  // Each mode's own items, labelled in the business's words; the same
  // on every device, as the app's.
  const modeNav = modes.map((mode) => ({
    href: mode.href,
    name: tm(`${mode.key}.name`),
    nav: mode.items.map(
      (item): NavItem => ({
        href: item.href,
        label: tm(`${mode.key}.mode.${item.key}` as never),
        icon: moduleIcons[item.icon],
        exact: item.exact,
        also: item.also,
        count: mode.counts[item.key] || undefined,
      }),
    ),
  }));
  const name =
    member.name ?? (member.phone ? displayIsraeliMobile(member.phone) : "");
  // The side menu (launch polish): every other screen this person opens.
  const drawer = drawerMenu({
    viewer: { role, perms },
    enabled,
    viewing: member.viewing !== null,
    wording,
    departments: depts !== null,
  });
  // Notifications on the phone, where this browser has them on already: none
  // while viewing as someone, and none without the VAPID settings.
  const push =
    enabled.includes("notifications") && !member.viewing ? pushConfig() : null;
  // Waiter mode's outbox for someone who takes orders here (P7): from the
  // moment the app opens, whichever screen, so what waited goes.
  const takesOrders = modes.some(
    (mode) => mode.key === "order_taking" && mode.status.takes,
  );

  // The AI assistant's button, for who may use it there (AI1b): the module
  // on and `assistant.use` held, once a model is connected; never while
  // viewing as someone, whose questions would be the team's in the
  // business's name.
  const assistant =
    enabled.includes("assistant") &&
    assistantConnected() &&
    !member.viewing &&
    holdsPermission({ role, perms }, "assistant.use")
      ? assistantSuggestions(enabled)
      : null;

  return (
    <div {...accentProps(accentTokens(business.accent))}>
      <WordingProvider overrides={wording.overrides}>
        <AppShell
          businessName={business.name}
          user={{
            name,
            // A role the business named by its own name (R11b).
            role: namedRole?.name ?? t(`roles.${role}`),
            photo: profilePhotoSrc(member.photoPath),
            href: "/me",
          }}
          nav={nav}
          businesses={businesses}
          modes={modeNav}
          drawer={drawer}
        >
          {takesOrders ? (
            <OrdersOutbox
              userId={member.userId}
              business={business.id}
              viewing={!canWrite(member.viewing)}
            />
          ) : null}
          {/* Rounds taken off the phone, said once where the page landed.
              After the outbox, whose live region comes first: a card here is
              right above the screen's main, which drops its glow under it. */}
          <LostOrdersNotice />
          {member.viewing ? (
            <ViewAsBanner
              viewing={member.viewing}
              businessName={business.name}
              wording={wording}
            />
          ) : left ? (
            <DepartureNotice
              business={left.name}
              current={business.name}
              wording={wording}
            />
          ) : null}
          {/* A press on a page from the release before loads it again, and
              the page loaded says so once, to the person who pressed, in
              the business they pressed in. */}
          <ReleaseNote userId={member.userId} businessId={business.id}>
            {children}
          </ReleaseNote>
          {push ? <PushRegistration publicKey={push.publicKey} /> : null}
          {assistant ? <AssistantLauncher suggestions={assistant} /> : null}
        </AppShell>
      </WordingProvider>
    </div>
  );
}

/**
 * The questions the assistant's panel starts with: one for each read the
 * business has (they are analytics' reads, so none without it), else one
 * that asks what it can do.
 */
function assistantSuggestions(
  enabled: readonly string[],
): AssistantSuggestion[] {
  const reads = enabled.includes("insights");
  const out: AssistantSuggestion[] = [];
  if (reads && enabled.includes("time_clock")) out.push("hours");
  if (reads && enabled.includes("scheduling")) out.push("coverage");
  if (reads && enabled.includes("lists")) out.push("lists");
  return out.length > 0 ? out : ["general"];
}
