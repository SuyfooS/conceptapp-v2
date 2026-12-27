import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { createTranslator } from "next-intl";
import { FILE_TABS_TWIN_CHANNEL } from "../app/(app)/team/[person]/file/file-tabs";
import { restaurantWording } from "../app/design/order-taking/data";
import en from "../messages/en.json" with { type: "json" };
import he from "../messages/he.json" with { type: "json" };
import { isolateName } from "../packages/domain/bidi";
import {
  FILE_STEPS,
  type FileStep,
} from "../packages/domain/employee-file-steps";
import { daysLeftToRight } from "../packages/domain/share";
import { type MessageTree, mergeWording } from "../packages/domain/wording";
import {
  announcer,
  focusWhenSaid,
  heardSoFar,
  noteFocusWhenSaid,
  noteIfSaid,
  noteStatusWords,
  pastDrawing,
  pastSameWords,
  saidSince,
  wasSaid,
} from "./announcer";
import { before, buildScreen, HOLD_MS } from "./build-screen";
import { CAPTCHA_FRAME, STAND_IN_WIDGET } from "./captcha";
import { hearFileCheck } from "./file-watch";
import { flightOf, timesIn } from "./flight";
import { minimalPdf } from "./pdf";
import { cameraPhoto } from "./photo";
import { chooseLevel, expectLevel, levelControl } from "./role-level";
import { stubAudio } from "./station-audio";
import { enT, heT, undoNamed } from "./t";
import { expect, type Locator, type Page, type Route, test } from "./test";
import { readWorkbook, unzip } from "./unzip";

// The design system in both appearances, on the demos: no data, no sign-in.
const PAGES = [
  "/design",
  "/design/shell",
  "/design/shell/today/on-shift",
  "/design/shell/today/availability-missing",
  "/design/shell/today/owner",
  // Who is away today (known issue 19), and the warning on a shift.
  "/design/shell/today/owner?away=1",
  "/design/shell/today/worker",
  // The hiring file on Today (H5b): its card while something is missing,
  // and when a fund chosen later is all that is left; an account changed,
  // after "לא שיניתי", and nothing to tell (the quiet row).
  "/design/shell/today/worker?file=missing",
  "/design/shell/today/worker?file=pension",
  "/design/shell/today/worker?file=bank",
  "/design/shell/today/worker?file=disputed",
  "/design/shell/today/worker?file=complete",
  // Today's card that offers notifications on the phone (closing the pilot,
  // PR 6) in each state the browser of the tests can't reach: a press on
  // its way, on, blocked, failed, and an iPhone's Safari with the steps to
  // the home screen; and before a press, with the hiring file's card above
  // it, and on the accountant's Today.
  "/design/shell/today/worker?push=off",
  "/design/shell/today/worker?push=working",
  "/design/shell/today/worker?push=on",
  "/design/shell/today/worker?push=denied",
  "/design/shell/today/worker?push=failed",
  "/design/shell/today/worker?push=install",
  "/design/shell/today/worker?file=missing&push=off",
  "/design/shell/today/accountant?push=off",
  // The install button on Android, last in the card (closing the pilot, PR
  // 7): Chrome's offer there, Chrome asking, and no offer (the menu's words).
  "/design/shell/today/worker?push=off&install=ready",
  "/design/shell/today/worker?push=off&install=prompting",
  "/design/shell/today/worker?push=on&install=menu",
  "/design/shell/today/not-published",
  "/design/shell/today/worker-not-published",
  // A worker who builds the schedule without publishing it (roles R3).
  "/design/shell/today/worker-builds",
  // A manager lowered to team none (roles R6): no team row on Today.
  "/design/shell/today/no-team",
  "/design/shell/today/scheduling-off",
  // The owner's first steps: a business a few days in, one on its first
  // day, and the team viewing as the owner.
  "/design/shell/today/first-steps",
  "/design/shell/today/first-steps?state=new",
  "/design/shell/today/first-steps?state=viewing",
  // Signed in again on the business's clock station: the reminder to lock it,
  // and a worker's card to sign out when done.
  "/design/shell/today/station",
  "/design/shell/today/station?state=worker",
  "/design/shell/schedule",
  // A builder's board says who on a shift is away during it.
  "/design/shell/schedule?away=1",
  // Next week, as the link in a shared schedule opens it.
  "/design/shell/schedule?week=2026-11-08",
  "/design/shell/schedule/worker",
  "/design/shell/schedule/swaps",
  "/design/shell/schedule/availability",
  // The team's answers, with the reminder before and after the due moment,
  // nobody sent yet, everyone sent (no reminder), and a team of no one.
  "/design/shell/schedule/availability/team",
  "/design/shell/schedule/availability/team?state=late",
  "/design/shell/schedule/availability/team?state=none",
  "/design/shell/schedule/availability/team?state=all",
  "/design/shell/schedule/availability/team?state=empty",
  // 87 owing: each list's first 40 and the press for the rest, and the
  // table's 80 and its press (the heavy pages, step 3).
  "/design/shell/schedule/availability/team?state=many",
  "/design/shell/schedule/build",
  // Shiran away on Sunday: the day says so, and the fill leaves her off.
  "/design/shell/schedule/build?away=1",
  // The restaurant's week's hours for the fill set to 7 (`fillWeekHours`).
  "/design/shell/schedule/build?hours=7",
  "/design/shell/schedule/build?state=meanwhile",
  "/design/shell/schedule/build?week=2026-11-01",
  // Building without publishing (roles R3): a draft, and a published week read.
  "/design/shell/schedule/build?publishes=no",
  "/design/shell/schedule/build?state=meanwhile&publishes=no",
  "/design/shell/schedule/build/running",
  "/design/shell/schedule/build/running?week=next",
  // Next week saved as a draft, with people on Sunday: a copy keeps it.
  "/design/shell/schedule/build/running?week=next&state=draft",
  "/design/shell/schedule/build/running?week=next&state=draft&away=1",
  "/design/shell/schedule/shifts",
  "/design/shell/schedule/shifts?at=evening",
  "/design/shell/clock",
  "/design/shell/clock?estimate=off",
  "/design/shell/clock?state=working",
  "/design/shell/clock?state=break",
  "/design/shell/clock?state=left",
  "/design/shell/clock?code=on",
  "/design/shell/clock?state=working&code=on",
  // Noa as a worker who forgot to clock out (closing the pilot, PR 8): whom
  // she asks, one to write to, a choice of two and chat off; and under a
  // shift just left that counted 17 hours.
  "/design/shell/clock?state=overdue",
  "/design/shell/clock?state=overdue&ask=pick",
  "/design/shell/clock?state=overdue&ask=name",
  "/design/shell/clock?state=long",
  "/design/shell/clock/code",
  // The device already the business's kitchen's screen: the lock stops it first.
  "/design/shell/clock/code?other=prep",
  // The clock station (#78 phase 5): running, refused a code while running,
  // a device that isn't one, one stopped, and someone signed in on it who
  // locks it again, can't with ten running, or doesn't.
  "/design/shell/station",
  "/design/shell/station?state=clockOff",
  "/design/shell/station?state=managerOnly",
  "/design/shell/station?state=new",
  "/design/shell/station?state=stopped",
  "/design/shell/station?state=signedIn",
  "/design/shell/station?state=signedInFull",
  "/design/shell/station?state=signedInWorker",
  "/design/shell/clock/history",
  "/design/shell/clock/history?state=empty",
  "/design/shell/clock/history?estimate=off",
  "/design/shell/clock/history?absences=1",
  "/design/shell/clock/history?state=fix",
  "/design/shell/clock/history?state=fix&ask=pick",
  "/design/shell/clock/team",
  "/design/shell/clock/team?away=1",
  // Eight entries waiting: the five oldest, and the press for the rest (the
  // heavy pages, step 2).
  "/design/shell/clock/team?waiting=many",
  // Days away on the person's page (known issue 19).
  "/design/shell/clock/team/noa?absences=1",
  "/design/shell/clock/team/noa?absences=1&state=absenceAdd",
  "/design/shell/clock/team/noa?absences=1&state=absenceEdit",
  "/design/shell/clock/team/noa?absences=1&state=absenceOverlap",
  "/design/shell/clock/team/noa?absences=1&state=absenceClosed",
  // The same in English, left to right, its sheet too.
  "/design/shell/clock/team/noa?absences=1&lang=en",
  "/design/shell/clock/team/noa?absences=1&state=absenceAdd&lang=en",
  // The manager's own page: who records her days away.
  "/design/shell/clock/team/shiran",
  "/design/shell/clock/team/noa",
  "/design/shell/clock/team/yoav",
  // A shift being fixed with "ביטול המשמרת" under it, the step that cancels
  // it, and a cancelled one to bring back (the clock plan's PR4); Noa's was
  // still open when it was cancelled.
  "/design/shell/clock/team/yoav?state=edit",
  "/design/shell/clock/team/yoav?state=cancel",
  "/design/shell/clock/team/yoav?state=cancelled",
  "/design/shell/clock/team/noa?state=cancelled",
  // Fixing a break (the clock plan's PR5): one that ended, adding one, and a
  // shift whose break still runs.
  "/design/shell/clock/team/yoav?state=break",
  "/design/shell/clock/team/yoav?state=addBreak",
  "/design/shell/clock/team/yoav?state=openBreak",
  "/design/shell/clock/pay",
  "/design/shell/clock/pay?absences=1",
  // The payslips and the pension report (payslips S1): the month, one whose
  // figures aren't in yet, a payslip ready to approve, and three that aren't.
  "/design/shell/clock/pay/payslips",
  "/design/shell/clock/pay/payslips?lang=en",
  "/design/shell/clock/pay/payslips?month=2027-01",
  "/design/shell/clock/pay/payslips/noa",
  "/design/shell/clock/pay/payslips/shiran",
  "/design/shell/clock/pay/payslips/yoav",
  "/design/shell/clock/pay/payslips/maya",
  // What they are made from (payslips S2b): everyone, a business that hasn't
  // filled in its own part, a person with everything and one with almost nothing.
  "/design/shell/clock/pay/payslips/details",
  "/design/shell/clock/pay/payslips/details?lang=en",
  "/design/shell/clock/pay/payslips/details?state=new",
  "/design/shell/clock/pay/payslips/details/noa",
  "/design/shell/clock/pay/payslips/details/maya",
  "/design/shell/clock/pay/noa?absences=1",
  "/design/shell/clock/pay?person=yoav",
  "/design/shell/clock/pay?show=noWage",
  "/design/shell/clock/pay?show=noNumber",
  "/design/shell/clock/pay?estimate=off",
  "/design/shell/clock/pay?person=yoav&estimate=off",
  "/design/shell/clock/pay?file=sent",
  "/design/shell/clock/pay?file=changed",
  "/design/shell/clock/pay?close=closed",
  "/design/shell/clock/pay?close=changed",
  "/design/shell/clock/pay?close=manager",
  "/design/shell/clock/pay?close=before",
  "/design/shell/clock/pay?close=empty",
  "/design/shell/clock/pay/noa",
  "/design/shell/clock/pay/noa?close=closed",
  "/design/shell/clock/pay/noa?estimate=off",
  "/design/shell/clock/pay/shiran",
  "/design/shell/clock/pay/yoav",
  "/design/shell/clock/pay/yoav?estimate=off",
  "/design/shell/clock/pay/maya",
  // Everyone's details for payroll on one screen (closing the pilot, PR
  // 22): as the owner reads it, everyone with both, as ConceptApp's team
  // views it, and as the accountant reads it.
  "/design/shell/clock/pay/details",
  "/design/shell/clock/pay/details?state=done",
  "/design/shell/clock/pay/details?state=view",
  "/design/shell/clock/pay/details?state=accountant",
  "/design/shell/today/accountant",
  "/design/shell/today/accountant?estimate=off",
  "/design/shell/today/accountant?state=checked",
  "/design/shell/today/accountant?state=empty",
  "/design/shell/today/accountant?state=off",
  // The accountant signed in on the business's clock station: sign out when done.
  "/design/shell/today/accountant?state=station",
  // The staff's hiring files on the accountant's Home (profile H6a).
  "/design/shell/today/accountant?files=missing",
  "/design/shell/today/accountant?files=complete",
  "/design/shell/today/businesses",
  "/design/shell/today/businesses?state=left",
  "/design/shell/team",
  "/design/shell/team?state=demo",
  // A worker raised to see the team without editing it (roles R6).
  "/design/shell/team?state=view",
  // 48 members and 42 open and expired invites: each list's first 40 and
  // its press, and the table's two groups windowed alike (the heavy pages,
  // step 4); and a member of the crowd's own page.
  "/design/shell/team?state=many",
  "/design/shell/team/crowd-01",
  "/design/shell/team/noa",
  "/design/shell/team/maya",
  "/design/shell/team/noa?state=clocked",
  "/design/shell/team/noa?state=former",
  // Someone nobody named: the title and the name row read "בלי שם".
  "/design/shell/team/noa?state=nameless",
  "/design/shell/team/uri?as=manager",
  "/design/shell/team/noa?as=viewer",
  // A worker raised to edit the team, who doesn't read the hours, and a
  // manager where managers hold pay (roles R6).
  "/design/shell/team/noa?as=editor",
  "/design/shell/team/noa?as=manager&state=pay",
  "/design/shell/team/invite?as=editor",
  "/design/shell/team/invite?as=paid",
  // Every role an owner's, for pay and for what it holds (roles R11c).
  "/design/shell/team/invite?as=held",
  // Inviting from a list (part 1): nothing pasted, a WhatsApp list, a sheet
  // with its header, lines to fix, the sheet a second time, and too many.
  "/design/shell/team/import",
  "/design/shell/team/import?state=whatsapp",
  "/design/shell/team/import?state=sheet",
  "/design/shell/team/import?state=problems",
  "/design/shell/team/import?state=again",
  "/design/shell/team/import?state=tooMany",
  // The console's people import (inviting from a list, part 4): the same
  // states in the console's words, a list holding a number on another
  // business's staff, and the card of a business that takes no invites.
  "/design/console/businesses/demo-restaurant/people/import",
  "/design/console/businesses/demo-restaurant/people/import?state=whatsapp",
  "/design/console/businesses/demo-restaurant/people/import?state=sheet",
  "/design/console/businesses/demo-restaurant/people/import?state=problems",
  "/design/console/businesses/demo-restaurant/people/import?state=again",
  "/design/console/businesses/demo-restaurant/people/import?state=tooMany",
  "/design/console/businesses/demo-restaurant/people/import?state=elsewhere",
  "/design/console/businesses/demo-restaurant/people/import?state=closed",
  // The hiring file's lines and card for a holder, a manager and the
  // accountant (files only), and a holder's file in each state (H6a).
  "/design/shell/team?file=holder",
  "/design/shell/team?file=manager",
  "/design/shell/team?file=accountant",
  "/design/shell/team/yoav?file=holder",
  "/design/shell/team/yoav?file=manager",
  "/design/shell/team/yoav?file=view",
  "/design/shell/team/noa?file=holder",
  "/design/shell/team/noa/file?state=duties",
  "/design/shell/team/noa/file?state=locked",
  "/design/shell/team/noa/file?state=code",
  // The locked file in the week after the holder's own phone change.
  "/design/shell/team/noa/file?state=held",
  // The "אני לא רובוט" check before the code (P9b), in its stand-in's
  // states: failed on the locked file, asking for a tick on the code's card.
  "/design/shell/team/noa/file?state=locked&captcha=failed",
  "/design/shell/team/noa/file?state=code&captcha=tap",
  "/design/shell/team/noa/file?state=open",
  "/design/shell/team/noa/file?state=viewing",
  "/design/shell/team/noa/file?state=unavailable",
  "/design/shell/team/noa/file?state=review",
  "/design/shell/team/noa/file?state=open&as=accountant",
  "/design/shell/team/yoav/file?state=open",
  // What a holder does in the file (H6b-1): an account to look at of each
  // kind, one changed again meanwhile, "מה קרה בתיק" empty and unread, a
  // part handed directly, a pension whose day passed; the profile's card of
  // someone who said "לא שיניתי"; the owner's Today with the accounts to
  // look at. And (H6b-2) a minor's checklist.
  "/design/shell/team/noa/file?state=review-new",
  "/design/shell/team/noa/file?state=review-warned",
  "/design/shell/team/noa/file?state=moved",
  "/design/shell/team/noa/file?state=open&history=empty",
  "/design/shell/team/noa/file?state=open&history=failed",
  "/design/shell/team/yoav/file?state=open&direct=bank",
  "/design/shell/team/yoav/file?state=passed",
  "/design/shell/team/maya/file?state=open",
  "/design/shell/team/itay?file=holder",
  "/design/shell/today/owner?files=reviews",
  "/design/shell/me",
  "/design/shell/me?state=empty",
  "/design/shell/me?state=demo",
  // "השם שלי": a business that keeps its own name for her, and someone
  // nobody named.
  "/design/shell/me?name=kept",
  "/design/shell/me?name=none",
  // The hiring file's way in from the profile (H5a): the card and the rows,
  // and every part in.
  "/design/shell/me?file=missing",
  "/design/shell/me?file=done",
  // What each business asks (H5b): neither the address nor the account,
  // and the ways to reach her instead, with the contact's row.
  "/design/shell/me?file=lean",
  "/design/shell/me?file=contact",
  // Sent, with a pension fund chosen later all that is left.
  "/design/shell/me?file=later",
  // A business she left whose old file she can read (H5c).
  "/design/shell/me?past=1",
  // "עזרה" (closing the pilot, PR 15): a deployment with no ConceptApp
  // number, chat off, and both, only names (e2e/help.spec.ts opens its
  // sheet).
  "/design/shell/me?support=off",
  "/design/shell/me?help=name",
  "/design/shell/me?help=name&support=off",
  "/design/shell/me/businesses",
  // The worker's own file (H5a) on Noa's twin: stopped at the account, each
  // step, a minor's birth date, an account the check warns about and its
  // code, an account saved, everything sent, nothing yet (the welcome), and
  // in English.
  "/design/shell/me/file",
  "/design/shell/me/file?step=start",
  "/design/shell/me/file?step=identity",
  "/design/shell/me/file?step=identity&state=minor",
  "/design/shell/me/file?step=address",
  "/design/shell/me/file?step=bank",
  "/design/shell/me/file?step=bank&state=warning",
  "/design/shell/me/file?step=bank&state=code",
  "/design/shell/me/file?step=bank&state=hold",
  "/design/shell/me/file?step=bank&state=saved",
  // The check before the bank's code: didn't load, failed on the code's
  // card, and asking for a tick in English.
  "/design/shell/me/file?step=bank&captcha=unavailable",
  "/design/shell/me/file?step=bank&state=code&captcha=failed",
  "/design/shell/me/file?lang=en&step=bank&captcha=tap",
  "/design/shell/me/file?step=pension",
  "/design/shell/me/file?step=form101",
  "/design/shell/me/file?state=done",
  "/design/shell/me/file?state=new",
  "/design/shell/me/file?lang=en",
  "/design/shell/me/file?lang=en&step=bank",
  // What each business asks (H5b): the steps that leave out the address and
  // the account; step 2 as the ways to reach her, filled and not; the address
  // and the account no longer asked but held; Form 101 by an approved
  // system's link, in both languages; and not in the app, so the done screen
  // sends the file.
  "/design/shell/me/file?ask=lean",
  "/design/shell/me/file?ask=lean&state=done",
  "/design/shell/me/file?ask=contact&step=address",
  "/design/shell/me/file?ask=contact&state=done",
  "/design/shell/me/file?ask=held&state=ready&step=address",
  "/design/shell/me/file?ask=held&state=ready&step=bank",
  "/design/shell/me/file?form101=link&step=form101",
  "/design/shell/me/file?form101=link&lang=en&step=form101",
  "/design/shell/me/file?form101=off",
  "/design/shell/me/file?form101=off&state=ready",
  "/design/shell/me/file?form101=off&state=done",
  // Sent with a fund still to choose: the done screen leads to the pension.
  "/design/shell/me/file?state=later",
  "/design/shell/manage",
  // Analytics (A1b): the week, the month, a business with nothing yet,
  // someone who sees only the hours, only the lists, or neither, the lists
  // and the clock off, numbers still updating, and a week in the past.
  "/design/shell/insights",
  "/design/shell/insights?period=month",
  "/design/shell/insights?state=empty",
  "/design/shell/insights?state=hoursOnly",
  "/design/shell/insights?state=listsOnly",
  "/design/shell/insights?state=nothing",
  "/design/shell/insights?state=off",
  "/design/shell/insights?state=updating",
  "/design/shell/insights?state=check",
  "/design/shell/insights?at=2027-01-31",
  "/design/shell/insights?department=kitchen",
  // A business that takes no orders at the tables (A4c): the clock's busy
  // hours in their place.
  "/design/shell/insights?state=clock",
  // Someone at view on the management page (roles R7), and a module's
  // settings without the module's own edit.
  "/design/shell/manage?state=view",
  "/design/shell/manage/notifications?state=view",
  "/design/shell/manage/scheduling?state=module",
  "/design/shell/manage/business?state=view",
  "/design/shell/manage/departments?state=view",
  // A manager lowered to team none (roles R6): no team row, and none to the
  // owner's roles and pay.
  "/design/shell/manage?state=noTeam",
  "/design/shell/manage/business",
  "/design/shell/manage/activity",
  "/design/shell/manage/activity/empty",
  "/design/shell/manage/scheduling",
  "/design/shell/manage/time_clock",
  "/design/shell/manage/lists",
  "/design/shell/manage/notifications",
  // How full the spaces for files are, above chat's settings (bigger
  // teams): quiet, filling, and the documents' full.
  "/design/shell/manage/chat",
  "/design/shell/manage/chat?space=near",
  "/design/shell/manage/chat?space=full",
  // What the hiring file asks, as its owner sets it (H5b).
  "/design/shell/manage/employee_files",
  "/design/shell/manage/departments",
  "/design/shell/manage/access",
  // Workers see pay too, and the shift lead still only by his own (R11e).
  "/design/shell/manage/access?state=named",
  "/design/shell/manage/roles",
  // The role the business named, opened first: on a phone, its own screen.
  "/design/shell/manage/roles?role=shift-lead",
  // Orel's case (L6b-2): "עובד בכיר" on workers, lists at view with fixing
  // closed lists on, also opened first.
  "/design/shell/manage/roles?state=senior",
  "/design/shell/manage/roles?state=senior&role=senior",
  "/design/shell/lists",
  "/design/shell/lists?sent=list-floor-opening",
  "/design/shell/lists?department=dep-bar",
  "/design/shell/lists?passed=dep-storeroom",
  "/design/shell/lists/worker",
  // A worker raised to lists edit without sending (R5): who sends.
  "/design/shell/lists/worker?state=edits",
  // Given fixing closed lists (L6b-2): yesterday's list still to fix.
  "/design/shell/lists/worker?state=fixable",
  "/design/shell/lists/empty",
  "/design/shell/lists/empty?as=business",
  "/design/shell/lists/list-kitchen-opening",
  "/design/shell/lists/list-kitchen-opening?state=finished",
  "/design/shell/lists/list-bar-order",
  "/design/shell/lists/list-bar-order?state=passed",
  "/design/shell/lists/list-kitchen-closing-mon",
  "/design/shell/lists/list-weekly-cleaning",
  "/design/shell/lists/list-weekly-cleaning?state=photo",
  "/design/shell/lists/list-weekly-cleaning?state=demo",
  "/design/shell/lists/list-weekly-cleaning?state=gone",
  // Each item's story (L6a): a reading changed after another's, a tick
  // taken back, and a list opened again and closed.
  "/design/shell/lists/list-kitchen-opening?state=history",
  "/design/shell/lists/list-weekly-cleaning?state=history",
  // A closed list fixed in place (L6b-1): being fixed, with its card, and
  // fixed, with its marks, also on the manager's day.
  "/design/shell/lists/list-kitchen-opening?state=fix",
  "/design/shell/lists/list-kitchen-opening?state=fixed",
  "/design/shell/lists/today?state=fixed",
  // The same close for someone given fixing closed lists (L6b-2), for a day.
  "/design/shell/lists/list-kitchen-opening?state=fix-worker",
  // A list to a role the business named (R11d).
  "/design/shell/lists/list-shift-opening",
  "/design/shell/lists/today",
  "/design/shell/lists/today?day=2026-11-01",
  "/design/shell/lists/today?state=empty",
  "/design/shell/lists/today?state=viewing",
  "/design/shell/lists/today?state=noSend",
  "/design/shell/lists/today?state=emptyNoSend",
  "/design/shell/lists/today?state=shiftGone",
  "/design/shell/lists/send",
  "/design/shell/lists/send?template=new",
  "/design/shell/lists/send?template=t-weekly-cleaning",
  "/design/shell/lists/send?template=t-bar-order",
  "/design/shell/lists/send?state=kitchenGone",
  "/design/shell/lists/send?template=t-shift-opening",
  "/design/shell/lists/send?template=t-shift-opening&state=roleGone",
  "/design/shell/lists/templates",
  "/design/shell/lists/templates?removed=t-stock-count",
  "/design/shell/lists/templates?state=empty",
  "/design/shell/lists/templates?as=viewing",
  "/design/shell/lists/templates?state=empty&as=viewing",
  "/design/shell/lists/templates/t-kitchen-opening",
  "/design/shell/lists/templates/t-kitchen-opening?changed=1",
  "/design/shell/lists/templates/t-kitchen-opening?as=viewing",
  "/design/shell/lists/templates/t-bar-order",
  "/design/shell/lists/templates/t-bar-order?state=barGone",
  "/design/shell/lists/templates/t-bar-closing",
  "/design/shell/lists/templates/t-bar-closing?state=shiftGone",
  "/design/shell/lists/templates/t-weekly-cleaning",
  "/design/shell/lists/templates/t-weekly-cleaning?state=demo",
  "/design/shell/lists/templates/t-shift-opening",
  "/design/shell/lists/templates/t-shift-opening?state=roleGone",
  "/design/shell/lists/templates/t-stock-count",
  "/design/shell/lists/templates/new",
  "/design/shell/notifications",
  "/design/shell/notifications/empty",
  "/design/shell/notifications/settings",
  "/design/shell/notifications/settings?state=quiet",
  "/design/shell/notifications/settings?state=demo",
  // The install button on Android beside the phone's switch (PR 7):
  // Chrome's offer, installed, and declined.
  "/design/shell/notifications/settings?install=ready",
  "/design/shell/notifications/settings?install=installed",
  "/design/shell/notifications/settings?install=dismissed",
  // Waiter mode P8b: the lines about orders, and their group with the line
  // about quiet hours during a shift.
  "/design/shell/notifications/orders",
  "/design/shell/notifications/settings?state=orders",
  "/design/chat",
  "/design/chat?state=empty",
  "/design/chat?state=demo",
  "/design/chat/team",
  "/design/chat/team?state=confirmed",
  "/design/chat/team?state=readers",
  "/design/chat/team?state=actions",
  "/design/chat/team?announce=1",
  "/design/chat/team/info",
  "/design/chat/kitchen/info",
  "/design/chat/noa/info",
  "/design/chat/announcements",
  "/design/chat/announcements?announces=no",
  "/design/chat/floor",
  "/design/chat/kitchen",
  "/design/chat/kitchen?state=photo",
  "/design/chat/kitchen?state=attach",
  "/design/chat/kitchen?state=uploading",
  "/design/chat/kitchen?state=pdfFailed",
  // One person's PDFs of the last minutes past half the space (sec-files).
  "/design/chat/kitchen?state=pdfOwn",
  "/design/chat/desserts",
  "/design/chat/noa",
  "/design/chat/noa?state=failed",
  "/design/chat/uri",
  "/design/chat/documents",
  "/design/chat/documents?state=seen",
  "/design/chat/documents?person=noa",
  "/design/chat/documents?state=empty",
  "/design/chat/documents?as=staff",
  "/design/chat/documents?as=staff&state=empty",
  "/design/chat/documents?as=manager",
  "/design/chat/documents?as=manager&state=noSend",
  // The space for documents filling or full (bigger teams): told to the
  // office and a sender above every shape.
  "/design/chat/documents?space=near",
  "/design/chat/documents?space=full",
  "/design/chat/documents?as=manager&space=near",
  "/design/chat/documents/send",
  "/design/chat/documents/send?to=people",
  "/design/chat/documents/send?state=demo",
  // To people with the space full, and "כל הצוות" more than one document
  // takes (bigger teams).
  "/design/chat/documents/send?to=people&space=full",
  "/design/chat/documents/send?to=people&state=tooMany",
  "/design/chat/documents/sick-note",
  "/design/chat/documents/sick-note?state=remove",
  "/design/chat/documents/sick-note?state=removed",
  "/design/chat/documents/sick-note?as=staff&state=sent",
  "/design/chat/documents/procedure",
  "/design/chat/documents/procedure?as=manager",
  "/design/chat/documents/payslip?as=staff",
  "/design/chat/documents/maya-other",
  "/design/console/businesses/demo-restaurant/settings",
  "/design/console/businesses/demo-restaurant/lists",
  "/design/console/businesses/demo-restaurant/lists/t-kitchen-opening",
  "/design/console/businesses/demo-restaurant/access",
  "/design/console/businesses/demo-restaurant/access?state=readOnly",
  // A member's sign-in number from the console (closing the pilot, PR 23):
  // the form, the second field typed otherwise, a number another account
  // has, the number changed with its way back, and someone on the
  // ConceptApp team, whose number changes in SQL alone.
  "/design/console/businesses/demo-restaurant/people/2",
  "/design/console/businesses/demo-restaurant/people/2?state=mismatch",
  "/design/console/businesses/demo-restaurant/people/2?state=taken",
  "/design/console/businesses/demo-restaurant/people/2?state=done",
  "/design/console/businesses/demo-restaurant/people/1?state=team",
  // Roles and permissions from the console (R2): scheduling (R3), the time
  // clock (R4), lists (R5), the team (R6) and the management page (R7) open
  // and the rest closed, then every area open as each phase will open it,
  // and a team role that only reads.
  "/design/console/businesses/demo-restaurant/roles",
  "/design/console/businesses/demo-restaurant/roles?state=open",
  "/design/console/businesses/demo-restaurant/roles?state=readOnly",
  "/design/console/businesses/demo-restaurant/roles?state=lists",
  // A business nobody has joined yet: only an invite, and one that ran out.
  "/design/console/businesses/bar-hayam/access",
  // Waiter mode's mock screens (S0, #191): each screen and state the twin's
  // list names, the stations outside the mode's shell included.
  "/design/order-taking",
  "/design/order-taking/floor",
  "/design/order-taking/floor?state=quiet",
  "/design/order-taking/floor?state=offClock",
  "/design/order-taking/floor?state=staleShift",
  "/design/order-taking/floor?state=readyNow",
  "/design/order-taking/floor?state=noPlaces",
  "/design/order-taking/floor?state=viewing",
  "/design/order-taking/floor/order?place=table-6",
  "/design/order-taking/floor/order?place=table-6&state=draft",
  "/design/order-taking/floor/order?place=table-6&state=sent",
  "/design/order-taking/floor/order?place=table-6&state=pending",
  // P7: a round that asks after ten minutes, no connection, and the notice
  // of a round taken off the phone.
  "/design/order-taking/floor/order?place=table-6&state=asking",
  "/design/order-taking/floor?state=asking",
  "/design/order-taking/floor/order?place=table-6&state=offline",
  "/design/order-taking/floor?state=offline",
  "/design/order-taking/floor?state=lost",
  "/design/order-taking/floor/order?place=table-6&state=soldOut",
  "/design/order-taking/floor/order?place=table-6&state=taken",
  // P6: the burger's choices open, and a choice gone from the menu.
  "/design/order-taking/floor/order?place=table-6&state=choices",
  "/design/order-taking/floor/order?place=table-6&state=choicesChanged",
  "/design/order-taking/floor/order?place=table-4",
  "/design/order-taking/floor/order?place=takeaway-new",
  "/design/order-taking/floor/order?order=order-takeaway-1",
  "/design/order-taking/floor/till?order=order-4",
  "/design/order-taking/floor/till?order=order-4&state=byRound",
  "/design/order-taking/floor/till?order=order-3",
  // P5's fixes: table 4 after a cancel and a beer on the house, its till, a
  // takeaway cancelled whole, a reopen refused while the table is taken, the
  // kitchen striking the cancelled dish, and the owner's line.
  "/design/order-taking/floor/order?place=table-4&state=fixed",
  "/design/order-taking/floor/till?order=order-4&state=fixed",
  "/design/order-taking/floor/till?order=order-takeaway-2",
  "/design/order-taking/floor/till?order=order-3&state=reopenTaken",
  "/design/order-taking/prep?state=fixed",
  "/design/shell/manage/order_taking",
  "/design/order-taking/mine",
  "/design/order-taking/mine?state=nothingSent",
  // P8b: a kitchen screen running that never fetched table 4's starters.
  "/design/order-taking/floor/order?place=table-4&state=screenOff",
  "/design/order-taking/mine?state=screenOff",
  "/design/order-taking/prep",
  "/design/order-taking/prep?state=nothingOpen",
  "/design/order-taking/prep?state=kitchen",
  // The kitchen's and the till's stations (P8a), the real screens on the
  // twin: the gate, open, a ticket arriving, waiting too long, struck,
  // "מה נגמר", every department, offline, the sound stopped, nothing open
  // and stopped; the till, an order chosen, held, closed and offline; the
  // prep screen with ten devices locked; and Home on the kitchen's screen.
  // The timed states are checked clean, not waited on.
  "/design/order-taking/station/prep",
  "/design/order-taking/station/prep?state=open",
  "/design/order-taking/station/prep?state=arrives",
  "/design/order-taking/station/prep?state=late",
  "/design/order-taking/station/prep?state=struck",
  "/design/order-taking/station/prep?state=soldOut",
  "/design/order-taking/station/prep?state=allDepartments",
  "/design/order-taking/station/prep?state=offline",
  "/design/order-taking/station/prep?state=soundLocked",
  "/design/order-taking/station/prep?state=nothingOpen",
  "/design/order-taking/station/prep?state=stopped",
  "/design/order-taking/station/till",
  "/design/order-taking/station/till?state=chosen",
  "/design/order-taking/station/till?state=held",
  "/design/order-taking/station/till?state=closed",
  "/design/order-taking/station/till?state=offline",
  "/design/order-taking/prep?state=fullStations",
  "/design/shell/today/station?state=prep",
  "/design/order-taking/menu",
  "/design/order-taking/menu?state=noMenu",
  "/design/order-taking/menu/import",
  // The real menu screens on the twin (P2): Yoav in the bar, a category whose
  // department went, a view as a manager, the categories, the places and a
  // business with none, and pastes with lines to fix and with items there
  // already; and the departments saying what each prepares.
  "/design/order-taking/menu?state=worker",
  "/design/order-taking/menu?state=noRoute",
  "/design/order-taking/menu?state=viewing",
  "/design/order-taking/menu/categories",
  "/design/order-taking/menu/categories?state=noDepartments",
  "/design/order-taking/menu/places",
  "/design/order-taking/menu/places?state=noPlaces",
  "/design/order-taking/menu/import?state=problems",
  "/design/order-taking/menu/import?state=known",
  "/design/shell/manage/departments?state=menu",
  "/design/shell/manage/departments?state=menuEmpty",
  // The register's sample: what waits to be paid, a sale built and its bill
  // on a phone, its payment, refused and paid, the day, closed and a refund.
  "/design/register",
  "/design/register?state=orders",
  "/design/register?state=order",
  "/design/register?state=refund",
  "/design/register?state=sale",
  "/design/register?state=discount",
  "/design/register?state=pay",
  "/design/register?state=part",
  "/design/register?state=cash",
  "/design/register?state=declined",
  "/design/register?state=paid",
  "/design/register?state=reports",
  "/design/register?state=report",
  "/design/register?state=closing",
  "/design/register?state=closed",
];

// The chat demo's states that open with a sheet (who confirmed, a message's
// actions, a picture shown whole, the attach sheet, a document's removal
// with its reasons), a person's hours on the clock demo open on a shift or
// on days away (`?absences=1&state=absence…`, the state after another
// parameter), and waiter mode's order opens on an item's choices, and its
// kitchen's screen on "מה נגמר": the sheet hides the page behind it from the
// accessibility tree. Lists' `?state=photo` opens none.
const OPENS_A_SHEET =
  /^\/design\/(register\?state=(order|refund|discount|report|closing|closed)\b|chat\/.*[?&]state=(readers|actions|photo|attach|remove)|shell\/clock\/team\/[^?]+\?(?:.*&)?state=(edit|cancel|cancelled|break|addBreak|openBreak|absenceAdd|absenceEdit|absenceOverlap|absenceClosed)|order-taking\/floor\/order\?.*[?&]state=choices|order-taking\/station\/prep\?(?:.*&)?state=soldOut)\b/;

async function expectCleanPage(
  page: Page,
  path = "",
  sheet = OPENS_A_SHEET.test(path),
) {
  await expect(page).toHaveTitle(/ConceptApp$/);
  // The title can arrive before a demo's streamed part: check the page itself,
  // or the sheet it opens with (or a test opened), checked once it is there.
  if (sheet) {
    await expect(page.getByRole("dialog")).toBeVisible();
  } else {
    await expect(
      page.getByRole("heading", { level: 1 }).filter({ visible: true }).first(),
    ).toBeVisible();
  }
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.flatMap((v) =>
      v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} ${n.failureSummary}`),
    ),
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const path of PAGES) {
      test(`${path} is clean`, async ({ page }) => {
        await page.goto(path);
        await expectCleanPage(page, path);
      });
    }

    test("the page follows the device", async ({ page }) => {
      await page.goto("/design");
      const color = await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
      expect(color).toBe(
        colorScheme === "dark" ? "rgb(8, 9, 11)" : "rgb(238, 239, 242)",
      );
    });
  });
}

// The chat's mock screens (C2). On a phone a conversation takes the whole
// screen: no tab bar, the composer in its place, and the list it goes back to
// has its bar again (the conversation kept hidden for going back must not
// hide it). From tablet up the list stays beside the conversation, and the
// desktop adds its details. What is sent goes on its way and is answered.
test("the chat demo hides the phone's tab bar in a conversation, and sends", async ({
  page,
}, testInfo) => {
  const c = he.app.chat;
  const phone = testInfo.project.name === "phone";
  const desktop = testInfo.project.name === "desktop";
  const bar = page
    .getByRole("navigation", { name: he.ui.appShell.mainNav })
    .filter({ visible: true });
  const visible = (name: string | RegExp) =>
    page.getByRole("link", { name }).filter({ visible: true }).first();

  await page.goto("/design/chat");
  await expect(
    page.getByRole("heading", { level: 1, name: he.modules.chat.name }),
  ).toBeVisible();
  await expect(bar).toHaveCount(1);
  if (!phone) {
    await expect(
      page.getByRole("heading", { name: c.list.choose.title }),
    ).toBeVisible();
  }

  await visible(/נועה כהן/).click();
  await expect(page).toHaveURL(/\/design\/chat\/noa$/);
  await expect(
    page
      .getByRole("heading", { level: 1, name: "נועה כהן" })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText(c.conversation.privateNote).filter({ visible: true }),
  ).toHaveCount(desktop ? 2 : 1);
  // The phone's bar steps aside; the tablet keeps it, the desktop its sidebar.
  await expect(bar).toHaveCount(phone ? 0 : 1);
  await expect(
    page
      .getByRole("heading", { name: c.list.people })
      .filter({ visible: true }),
  ).toHaveCount(phone ? 0 : 1);
  await expect(page.getByRole("region", { name: c.details.label })).toBeVisible(
    { visible: desktop },
  );

  const field = page
    .getByRole("textbox", { name: c.conversation.placeholder })
    .filter({ visible: true });
  const send = page
    .getByRole("button", { name: c.conversation.send, exact: true })
    .filter({ visible: true });
  await expect(send).toBeDisabled();
  await field.fill("נתראה בשש");
  await send.click();
  await expect(field).toHaveValue("");
  const log = page
    .getByRole("log", { name: c.conversation.log })
    .filter({ visible: true });
  await expect(log.getByText("נתראה בשש")).toBeVisible();
  await expect(log.getByText("תודה רבה")).toBeVisible({ timeout: 10_000 });
  await expect(log.getByText(c.conversation.sending)).toHaveCount(0);
  await expect(log.getByText(c.conversation.seen)).toHaveCount(1);

  if (phone) {
    await visible(c.conversation.back).click();
  } else {
    await visible(/כל הצוות/).click();
  }
  await expect(page).toHaveURL(
    phone ? /\/design\/chat$/ : /\/design\/chat\/team$/,
  );
  await expect(bar).toHaveCount(1);
});

// A message that didn't go says so under it, and goes when tried again; a
// removed department reads, and says why nothing can be written.
test("the chat demo retries a message, and a removed department takes none", async ({
  page,
}) => {
  const c = he.app.chat;
  await page.goto("/design/chat/noa?state=failed");
  const log = page
    .getByRole("log", { name: c.conversation.log })
    .filter({ visible: true });
  await log.getByRole("button", { name: c.conversation.failed }).click();
  await expect(log.getByText(c.conversation.sending)).toBeVisible();
  await expect(
    log.getByRole("button", { name: c.conversation.failed }),
  ).toHaveCount(0);
  await expect(log.getByText(c.conversation.sending)).toHaveCount(0);

  await page.goto("/design/chat/desserts");
  await expect(
    page.getByText(c.conversation.closed).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("textbox", { name: c.conversation.placeholder })
      .filter({ visible: true }),
  ).toHaveCount(0);
});

// The whole team's group with the owner's announcement pinned (C3), in each
// shape: "קראתי" is counted, who confirmed opens, and a message management
// removes comes back from the toast. A phone and a tablet open a message's
// actions with a tap on it; a desktop with its button, shown while the
// pointer is on the message, and its details column mutes the group.
test("the chat demo confirms the pinned announcement, and a removed message comes back", async ({
  page,
}, testInfo) => {
  const c = he.app.chat;
  const desktop = testInfo.project.name === "desktop";
  const words = "אני כבר פה, אקבל אותו";
  const readBy = (count: number) =>
    new RegExp(
      `^${c.announcement.readBy
        .replace("<ltr>{count}</ltr>", String(count))
        .replace("<ltr>{total}</ltr>", "\\d+")}$`,
    );
  const log = page
    .getByRole("log", { name: c.conversation.log })
    .filter({ visible: true });
  const visibleButton = (name: string | RegExp) =>
    page
      .getByRole("button", {
        name,
        exact: typeof name === "string" ? true : undefined,
      })
      .filter({ visible: true });

  await page.goto("/design/chat/team");
  await expect(
    page
      .getByRole("heading", { level: 2, name: c.announcement.label })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText(c.announcement.whoSees).filter({ visible: true }),
  ).toBeVisible();
  await expect(visibleButton(readBy(2))).toBeVisible();
  await visibleButton(c.announcement.confirm).click();
  await expect(
    page.getByText(c.announcement.confirmed).filter({ visible: true }),
  ).toBeVisible();
  await expect(visibleButton(c.announcement.confirm)).toHaveCount(0);
  await expect(visibleButton(readBy(3))).toBeVisible();

  await visibleButton(readBy(3)).click();
  const readers = page.getByRole("dialog", {
    name: c.announcement.readers.title,
  });
  await expect(
    readers.getByRole("heading", {
      name: c.announcement.readers.confirmed,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    readers.getByRole("heading", {
      name: c.announcement.readers.waiting,
      exact: true,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(readers).toHaveCount(0);

  // Someone else's message: management copies or removes it.
  if (desktop) {
    const bubble = page.locator("[data-bubble]").filter({ hasText: words });
    await bubble.hover();
    await bubble.getByRole("button", { name: c.messageActions.open }).click();
  } else {
    await log.getByText(words, { exact: true }).click();
  }
  const sheet = page.getByRole("dialog", { name: c.messageActions.title });
  await expect(
    sheet.getByRole("button", {
      name: new RegExp(`^${c.messageActions.copy}`),
    }),
  ).toBeVisible();
  await sheet
    .getByRole("button", { name: new RegExp(`^${c.messageActions.remove}`) })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(log.getByText(c.message.removedByManager)).toBeVisible();
  await expect(log.getByText(words, { exact: true })).toHaveCount(0);
  const removed = page
    .getByRole("status")
    .filter({ hasText: c.messageActions.removed });
  await removed.getByRole("button", { name: c.messageActions.undo }).click();
  await expect(
    page.getByRole("status").filter({ hasText: c.messageActions.restored }),
  ).toBeVisible();
  await expect(log.getByText(words, { exact: true })).toBeVisible();
  await expect(log.getByText(c.message.removedByManager)).toHaveCount(0);

  // The details column, on a desktop only, mutes the group.
  const mute = page
    .getByRole("switch", { name: c.info.mute })
    .filter({ visible: true });
  await expect(mute).toHaveCount(desktop ? 1 : 0);
  if (desktop) {
    await mute.click();
    await expect(mute).toBeChecked();
  }
});

// A conversation's details from its title (C3): on a phone their own page,
// on a tablet a sheet over the conversation, which gives the focus back to
// the button once closed, on a desktop the column beside it. The
// announcements' main action asks for the group and opens its composer as
// "הודעה מההנהלה".
test("the chat demo opens a group's details from its title, and posts as management", async ({
  page,
}, testInfo) => {
  const c = he.app.chat;
  const phone = testInfo.project.name === "phone";
  const desktop = testInfo.project.name === "desktop";
  const visible = (locator: Locator) => locator.filter({ visible: true });

  await page.goto("/design/chat/team");
  if (phone) {
    await visible(
      page.getByRole("link", { name: c.info.open, exact: true }),
    ).click();
    await expect(page).toHaveURL(/\/design\/chat\/team\/info$/);
    await expect(
      page.getByRole("heading", { level: 1, name: c.info.open }),
    ).toBeVisible();
    await expect(
      visible(page.getByRole("switch", { name: c.info.mute })),
    ).toHaveCount(1);
    await visible(page.getByRole("link", { name: c.info.back })).click();
    await expect(page).toHaveURL(/\/design\/chat\/team$/);
  } else if (!desktop) {
    const open = visible(
      page.getByRole("button", { name: c.info.open, exact: true }),
    );
    await open.click();
    const sheet = page.getByRole("dialog", { name: c.info.open });
    await expect(
      sheet.getByRole("switch", { name: c.info.mute }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("heading", { name: c.details.members }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(open).toBeFocused();
  } else {
    await expect(
      visible(page.getByRole("button", { name: c.info.open, exact: true })),
    ).toHaveCount(0);
    await expect(
      visible(page.getByRole("link", { name: c.info.open, exact: true })),
    ).toHaveCount(0);
  }

  await page.goto("/design/chat/announcements");
  await expect(
    page.getByRole("heading", { level: 1, name: c.announcement.page.title }),
  ).toBeVisible();
  await visible(
    page.getByRole("button", { name: c.announcement.page.publish }),
  ).click();
  const choose = page.getByRole("dialog", {
    name: c.announcement.page.chooseGroup,
  });
  await choose.getByRole("link", { name: c.list.team, exact: true }).click();
  await expect(page).toHaveURL(/\/design\/chat\/team\?announce=1$/);
  await expect(
    visible(page.getByRole("switch", { name: c.announcement.switch })),
  ).toBeChecked();
  await expect(
    visible(
      page.getByRole("button", { name: c.announcement.send, exact: true }),
    ),
  ).toBeVisible();

  // Moderating without announcing (the roles plan's R8): no main action,
  // and the line says who posts them.
  await page.goto("/design/chat/announcements?announces=no");
  await expect(
    visible(page.getByText(c.announcement.page.noAnnounce)),
  ).toBeVisible();
  await expect(
    visible(page.getByRole("button", { name: c.announcement.page.publish })),
  ).toHaveCount(0);
});

/**
 * A phone's keyboard, faked: Playwright opens none, so this shrinks
 * `window.visualViewport` by `height` (0 gives it back) and sends the resize
 * a keyboard sends. Nothing else changes: the layout viewport stays as iOS
 * leaves it, and Android Chrome by default.
 */
async function fakeKeyboard(page: Page, height: number) {
  await page.evaluate((keyboard) => {
    const view = window.visualViewport;
    if (!view) throw new Error("no visualViewport");
    Reflect.deleteProperty(view, "height");
    if (keyboard > 0) {
      const left = view.height - keyboard;
      Object.defineProperty(view, "height", {
        configurable: true,
        get: () => left,
      });
    }
    view.dispatchEvent(new Event("resize"));
  }, height);
}

// Sheets stand over the phone's keyboard (Orel, 22 November 2026): with a
// keyboard faked over the foot of the screen, the chat's new message sheet
// stands 8px over it, no taller than what is left above it, with its search
// field in sight and the page behind it where it was; once the keyboard
// closes, the sheet is back at the foot.
test("a sheet stands over the phone's keyboard (faked), its field in sight", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "a phone's keyboard");
  const c = he.app.chat;
  const keyboard = 320;
  await page.goto("/design/chat");
  await page
    .getByRole("button", { name: c.list.newMessage, exact: true })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog", { name: c.list.newMessage });
  await expect(sheet).toBeVisible();
  const height = page.viewportSize()?.height ?? 0;
  const foot = async () => {
    const box = await sheet.boundingBox();
    return box ? Math.round(box.y + box.height) : null;
  };
  await expect.poll(foot).toBe(height - 8);

  const field = sheet.getByRole("searchbox", { name: c.newMessage.search });
  await field.focus();
  const scrolled = await page.evaluate(() => window.scrollY);
  await fakeKeyboard(page, keyboard);
  const above = height - keyboard;
  await expect.poll(foot).toBe(above - 8);
  expect((await sheet.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(7);
  const typed = await field.boundingBox();
  expect((typed?.y ?? 0) + (typed?.height ?? 0)).toBeLessThanOrEqual(above);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);

  await fakeKeyboard(page, 0);
  await expect.poll(foot).toBe(height - 8);
});

// A shift that has begun is no longer given away, as the database refuses
// it: Noa's Tuesday evening offers it at noon, and at 17:30, an hour and a
// half into it, neither its hero nor its sheet does.
test("the shifts demo offers no giving away once the shift has begun", async ({
  page,
}) => {
  const sw = he.app.shifts.swap;
  const evening = heT("app.shifts.shift", {
    name: "ערב",
    day: he.app.availability.weekdays.tue,
    date: "3.11",
  });
  const give = page
    .getByRole("button", { name: `${sw.buttons.give}, ${evening}` })
    .filter({ visible: true });

  await page.goto("/design/shell/schedule/shifts");
  await expect(give).toHaveCount(1);

  await page.goto("/design/shell/schedule/shifts?at=evening");
  const hero = page.getByRole("region", { name: evening, exact: true });
  await expect(hero).toContainText(he.app.shifts.yours);
  await expect(give).toHaveCount(0);
  await hero
    .getByRole("button", {
      name: heT("app.shifts.board.open", { shift: evening }),
    })
    .click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toContainText(he.app.shifts.sheet.give);
  await expect(
    sheet.getByRole("button", { name: new RegExp(`^${sw.buttons.give}, `) }),
  ).toHaveCount(0);
});

// A request whose shift has begun can only be declined, as the database
// refuses approving it: Maya took Omer's Tuesday morning, which began at
// 09:00, and at noon it says why, offers no approval and is not counted.
test("the swaps demo offers only declining once the shift has begun", async ({
  page,
}) => {
  const ap = he.app.swaps;
  const morning = heT("app.shifts.shift", {
    name: "בוקר",
    day: he.app.availability.weekdays.tue,
    date: "3.11",
  });
  const decision = (name: string) =>
    page
      .getByRole("button", { name: new RegExp(`^${name}, ${morning}:`) })
      .filter({ visible: true });

  await page.goto("/design/shell/schedule/swaps");
  const main = page.getByRole("main");
  await expect(
    main.getByText(ap.failures.started).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(decision(ap.buttons.approve)).toHaveCount(0);
  await expect(decision(ap.buttons.decline)).toHaveCount(1);
  // The two taken requests still to come are counted, not the third.
  await expect(main).toContainText(heT("app.swaps.count", { count: 2 }));
});

// What became of Noa's requests that no longer wait (the twins' DEMO_ENDED):
// tonight's wasn't approved, so her hero says so and still offers it, until
// it begins; Thursday's the schedule cancelled, in its row; and the list has
// one row a shift, five of them, each saying what happened and with whom, and
// Yoav's Thursday morning, deleted since, that its shift was taken off.
// Friday's, withdrawn, she asked again, so its live request says where it
// stands; Monday's is before today.
test("the shifts demo says what happened to Noa's requests", async ({
  page,
}) => {
  const sw = he.app.shifts.swap;
  const past = he.app.shifts.past;
  const evening = heT("app.shifts.shift", {
    name: "ערב",
    day: he.app.availability.weekdays.tue,
    date: "3.11",
  });
  const hero = page.getByRole("region", { name: evening, exact: true });

  await page.goto("/design/shell/schedule/shifts");
  await expect(hero).toContainText(sw.declined);
  await expect(hero).toContainText(he.app.shifts.hero.giveAgain);
  await expect(
    hero.getByRole("button", { name: `${sw.buttons.give}, ${evening}` }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("list", { name: he.app.shifts.mine.title }),
  ).toContainText(sw.removed);
  const list = page.getByRole("list", { name: past.title });
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await expect(list).toContainText(
    heT("app.shifts.past.declined", { name: "מאיה פרץ" }),
  );
  await expect(list).toContainText(
    heT("app.shifts.past.approvedFrom", { name: "שירה ביטון" }),
  );
  await expect(list).toContainText(
    heT("app.shifts.past.declined", { name: "עומר אזולאי" }),
  );
  const gone = list.getByRole("listitem").filter({ hasText: past.gone });
  await expect(gone).toHaveCount(1);
  await expect(gone).toContainText(
    heT("app.shifts.past.withdrawnTo", { name: "יואב לוי", form: "m" }),
  );
  await expect(list).toContainText(past.schedule);
  await expect(list).not.toContainText(past.withdrawnFrom);
  await expect(list).not.toContainText("2.11");

  await page.goto("/design/shell/schedule/shifts?at=evening");
  await expect(hero).toContainText(he.app.shifts.yours);
  await expect(hero).not.toContainText(sw.declined);
});

// Under the requests waiting, the four a colleague took that no longer wait,
// from today on, each saying who decided ("you" for Shiran) or why it was
// cancelled: cards on phones and tablets, a table on desktops. The count is
// still the waiting ones'.
test("the swaps demo lists the requests no longer waiting", async ({
  page,
}, testInfo) => {
  const ap = he.app.swaps;
  const desktop = testInfo.project.name === "desktop";
  await page.goto("/design/shell/schedule/swaps");
  const ended = (
    desktop
      ? page.getByRole("table", { name: ap.ended.title })
      : page.getByRole("list", { name: ap.ended.title })
  ).filter({ visible: true });
  await expect(
    desktop ? ended.locator("tbody tr") : ended.getByRole("listitem"),
  ).toHaveCount(4);
  await expect(ended).toContainText(ap.ended.approvedYou);
  await expect(ended).toContainText(ap.ended.declinedYou);
  await expect(ended).toContainText(
    heT("app.swaps.ended.declined", { name: "אורי בן דוד", form: "x" }),
  );
  await expect(ended).toContainText(
    heT("app.swaps.ended.withdrawn", { name: "יואב לוי", form: "m" }),
  );
  await expect(page.getByRole("main")).toContainText(
    heT("app.swaps.count", { count: 2 }),
  );
});

// Each swap step on Noa's shifts twin says what came of it, and the focus
// comes back to the shift (accessibility, part 3): closed with nothing done,
// the sheet gives it back to the button that opened it; after giving tonight
// away from the hero, the focus is on the hero's own place, which the screen
// read again keeps, and only then a toast says so; after taking Maya's
// Wednesday morning, the offer's own words say so at once, where its button
// was, and hold the focus, with no toast saying them again. "ביטול הבקשה" on
// Friday's row is said too. The twin keeps nothing, so each card stays as it
// was.
test("the shifts demo says what each swap step did, and brings the focus back to the shift", async ({
  page,
}) => {
  const sw = he.app.shifts.swap;
  const evening = heT("app.shifts.shift", {
    name: "ערב",
    day: he.app.availability.weekdays.tue,
    date: "3.11",
  });
  const toast = (words: string) =>
    page.getByRole("status").filter({ hasText: words });
  const sheet = page.getByRole("dialog");
  await page.goto("/design/shell/schedule/shifts");
  await page.waitForLoadState("networkidle");

  const hero = page.getByRole("region", { name: evening, exact: true });
  const give = hero.getByRole("button", {
    name: `${sw.buttons.give}, ${evening}`,
  });
  await give.click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(give).toBeFocused();

  await give.click();
  await noteFocusWhenSaid(page, sw.open, "[data-shift-target]");
  await sheet
    .getByRole("button", { name: `${sw.buttons.give}, ${evening}` })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(toast(sw.open)).toBeVisible();
  await expect(
    hero.getByRole("button", {
      name: heT("app.shifts.board.open", { shift: evening }),
    }),
  ).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);

  const take = new RegExp(`^${sw.buttons.take}, `);
  const offer = page
    .getByRole("list", { name: sw.offers.title })
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: take }) });
  await expect(offer).toHaveCount(1);
  const request = await offer
    .locator("[data-offer-target]")
    .getAttribute("data-offer-target");
  expect(request).toBeTruthy();
  const words = page.locator(`[data-offer-target="${request}"]`);
  await offer.getByRole("button", { name: take }).click();
  // Watched from before the take: a toast saying it would come a drawing
  // or two after the focus lands, later than a single look.
  await noteIfSaid(page, sw.offers.takenByYou);
  await sheet.getByRole("button", { name: take }).click();
  await expect(sheet).toHaveCount(0);
  await expect(words).toHaveText(sw.offers.takenByYou);
  await expect(words).toBeFocused();
  await expect(toast(sw.offers.takenByYou)).toHaveCount(0);

  const cancel = page
    .getByRole("button", { name: new RegExp(`^${sw.buttons.cancel}, `) })
    .filter({ visible: true });
  await expect(cancel).toHaveCount(1);
  await cancel.click();
  await expect(toast(sw.cancelled)).toBeVisible();
  // Said since, so drawn after anything the take would have said.
  expect(await wasSaid(page, sw.offers.takenByYou)).toBe(false);
});

// A step on its way holds its sheet (accessibility, part 3): Escape and ✕
// wait for the answer, so the focus is never handed back to the hero's
// "מסירת המשמרת" that the answer then takes away. Once the answer is back
// the sheet closes, the toast says so, and the focus is on the hero's own
// place.
test("the shifts demo's sheet waits for its step's answer before it closes", async ({
  page,
}) => {
  const sw = he.app.shifts.swap;
  const evening = heT("app.shifts.shift", {
    name: "ערב",
    day: he.app.availability.weekdays.tue,
    date: "3.11",
  });
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = () => resolve();
  });
  await page.route("**/design/shell/schedule/shifts", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.goto("/design/shell/schedule/shifts");
  await page.waitForLoadState("networkidle");

  const hero = page.getByRole("region", { name: evening, exact: true });
  await hero
    .getByRole("button", { name: `${sw.buttons.give}, ${evening}` })
    .click();
  const sheet = page.getByRole("dialog");
  const send = sheet.getByRole("button", {
    name: `${sw.buttons.give}, ${evening}`,
  });
  await send.click();
  await expect(send).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Escape");
  await sheet.getByRole("button", { name: he.app.shifts.sheet.close }).click();
  // Longer than a sheet takes to slide away.
  await page.waitForTimeout(500);
  await expect(sheet).toBeVisible();

  answer();
  await expect(sheet).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: sw.open }),
  ).toBeVisible();
  await expect(
    hero.getByRole("button", {
      name: heT("app.shifts.board.open", { shift: evening }),
    }),
  ).toBeFocused();
});

// Maya and Omer both give away Wednesday morning (?offers=two). Taken from
// the sheet, the second brings the focus back to its own words, not to the
// first's, which is still there to take (accessibility, part 3).
test("the shifts demo brings the focus back to the offer taken, of two for one shift", async ({
  page,
}) => {
  const sw = he.app.shifts.swap;
  const take = new RegExp(`^${sw.buttons.take}, `);
  const sheet = page.getByRole("dialog");
  await page.goto("/design/shell/schedule/shifts?offers=two");
  await page.waitForLoadState("networkidle");

  const open = page
    .getByRole("list", { name: sw.offers.title })
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: take }) });
  await expect(open).toHaveCount(2);
  const request = (i: number) =>
    open
      .nth(i)
      .locator("[data-offer-target]")
      .getAttribute("data-offer-target");
  const first = await request(0);
  const second = await request(1);
  expect(first).toBeTruthy();
  expect(second).not.toBe(first);

  await open.first().getByRole("button", { name: take }).click();
  const takes = sheet.getByRole("button", { name: take });
  await expect(takes).toHaveCount(2);
  await takes.nth(1).click();
  await expect(sheet).toHaveCount(0);
  const taken = page.locator(`[data-offer-target="${second}"]`);
  await expect(taken).toHaveText(sw.offers.takenByYou);
  await expect(taken).toBeFocused();
  await expect(page.locator(`[data-offer-target="${first}"]`)).not.toHaveText(
    sw.offers.takenByYou,
  );
});

// The schedule tab's twin as Noa. On a phone and a tablet, tonight's shift
// given away from the hero's "מסירת המשמרת": the focus comes back to the
// hero's own place, not to the button that opened the sheet, and then the
// toast says so. A desktop's week opens it from the shift's line alone,
// which is that place too: the focus comes back to it there.
test("the schedule demo brings the focus back to the shift its sheet gave away", async ({
  page,
}, testInfo) => {
  const sw = he.app.shifts.swap;
  const evening = heT("app.shifts.shift", {
    name: "ערב",
    day: he.app.availability.weekdays.tue,
    date: "3.11",
  });
  const desktop = testInfo.project.name === "desktop";
  await page.goto("/design/shell/schedule/worker");
  await page.waitForLoadState("networkidle");
  const card = page
    .getByRole("button", {
      name: heT("app.shifts.board.open", { shift: evening }),
    })
    .filter({ visible: true });
  await expect(card).toHaveCount(1);
  const opener = desktop
    ? card
    : page
        .getByRole("button", { name: `${sw.buttons.give}, ${evening}` })
        .filter({ visible: true });
  await expect(opener).toHaveCount(1);
  await opener.click();
  const sheet = page.getByRole("dialog");
  await noteFocusWhenSaid(page, sw.open, "[data-shift-target]");
  await sheet
    .getByRole("button", { name: `${sw.buttons.give}, ${evening}` })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: sw.open }),
  ).toBeVisible();
  await expect(card).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
});

// Maya's Wednesday morning taken on the schedule tab's twin (accessibility,
// part 3): this board has no offer's words to land on, so the focus comes
// back to the shift's own place, and then the toast says it was taken. From
// the card's "לקיחת המשמרת" on a phone and a tablet, once Wednesday is
// picked, and from the shift's line in a desktop's week.
test("the schedule demo brings the focus back to the shift taken, and then says so", async ({
  page,
}, testInfo) => {
  const sw = he.app.shifts.swap;
  const morning = heT("app.shifts.shift", {
    name: "בוקר",
    day: he.app.availability.weekdays.wed,
    date: "4.11",
  });
  const desktop = testInfo.project.name === "desktop";
  await page.goto("/design/shell/schedule/worker");
  await page.waitForLoadState("networkidle");
  if (!desktop) {
    // Sunday first: Wednesday is the fourth.
    const wednesday = page
      .getByRole("group", { name: he.app.shifts.board.pickDay, exact: true })
      .filter({ visible: true })
      .getByRole("button")
      .nth(3);
    await wednesday.click();
    await expect(wednesday).toHaveAttribute("aria-pressed", "true");
  }
  const card = page
    .getByRole("button", {
      name: heT("app.shifts.board.open", { shift: morning }),
    })
    .filter({ visible: true });
  await expect(card).toHaveCount(1);
  const opener = desktop
    ? card
    : page
        .getByRole("button", { name: `${sw.buttons.take}, ${morning}` })
        .filter({ visible: true });
  await expect(opener).toHaveCount(1);
  await opener.click();
  const sheet = page.getByRole("dialog");
  await noteFocusWhenSaid(page, sw.offers.takenByYou, "[data-shift-target]");
  await sheet
    .getByRole("button", { name: `${sw.buttons.take}, ${morning}` })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: sw.offers.takenByYou }),
  ).toBeVisible();
  await expect(card).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
});

// "ביטול הבקשה" on a card that goes before its answer comes (accessibility,
// part 3): Noa withdraws Friday's request from its hero, then picks
// Wednesday, where she has no shift, while the answer waits. Nothing is left
// to draw the answer in, and the toast still says the request was withdrawn
// once it comes. A desktop's week has no buttons on its shifts: its sheet
// withdraws.
test("the schedule demo says a withdrawal whose card went before its answer", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "desktop", "the day of phones");
  const sw = he.app.shifts.swap;
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = () => resolve();
  });
  await page.route("**/design/shell/schedule/worker", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.goto("/design/shell/schedule/worker");
  await page.waitForLoadState("networkidle");
  // Sunday first: Wednesday is the fourth, Friday the sixth.
  const days = page
    .getByRole("group", { name: he.app.shifts.board.pickDay, exact: true })
    .filter({ visible: true })
    .getByRole("button");
  await days.nth(5).click();
  await expect(days.nth(5)).toHaveAttribute("aria-pressed", "true");
  const cancel = page
    .getByRole("button", { name: new RegExp(`^${sw.buttons.cancel}, `) })
    .filter({ visible: true });
  await expect(cancel).toHaveCount(1);
  await cancel.click();
  await expect(cancel).toHaveAttribute("aria-busy", "true");
  await days.nth(3).click();
  await expect(days.nth(3)).toHaveAttribute("aria-pressed", "true");
  await expect(cancel).toHaveCount(0);

  answer();
  await expect(
    page.getByRole("status").filter({ hasText: sw.cancelled }),
  ).toBeVisible();
});

// Approving or declining removes the request with the focus on its button
// (accessibility, part 3): the focus goes on to the next request's heading
// down, else the one above, else the card saying nothing waits, never to
// another "אישור" that Enter held down would press too; and what was
// decided is said by a live region there from the start, so the first
// decision is heard too, and only its new line, once the focus has landed.
// On every shape: cards on phones and tablets, a table on desktops.
test("the swaps demo goes on to the next request after each decision, and says each one", async ({
  page,
}) => {
  const ap = he.app.swaps;
  const decision = (name: string) =>
    page
      .getByRole("button", { name: new RegExp(`^${name}, `) })
      .filter({ visible: true });
  const heading = (id: string | null) =>
    page.locator(`[data-request-target="${id}"]`).filter({ visible: true });
  const region = page.locator("[data-decisions]");
  const lines = region.locator("[data-settled]");
  await page.goto("/design/shell/schedule/swaps");
  await page.waitForLoadState("networkidle");

  // In the accessibility tree before anything is decided, with nothing in it,
  // and read a line at a time, never whole.
  await expect(region).toHaveAttribute("role", "status");
  await expect(region).toHaveAttribute("aria-atomic", "false");
  await expect(region).toHaveAttribute("aria-relevant", "additions");
  await expect(lines).toHaveCount(0);
  expect(await region.evaluate((el) => getComputedStyle(el).display)).not.toBe(
    "none",
  );

  // Tuesday's has begun, so Wednesday's is the first to approve: on to
  // Saturday's heading, the next one down, and then its line is said.
  await expect(decision(ap.buttons.approve)).toHaveCount(2);
  const saturday = await decision(ap.buttons.approve)
    .nth(1)
    .getAttribute("data-decide");
  const tuesday = await decision(ap.buttons.decline)
    .first()
    .getAttribute("data-decide");
  expect(saturday).toBeTruthy();
  expect(tuesday).toBeTruthy();
  const approved = ap.settled.approved.split(":")[0] ?? "";
  await noteFocusWhenSaid(page, approved, "[data-request-target]");
  await decision(ap.buttons.approve).first().click();
  await expect(decision(ap.buttons.approve)).toHaveCount(1);
  await expect(heading(saturday)).toBeFocused();
  await expect(lines).toHaveCount(1);
  await expect(region).toContainText(approved);
  await expect.poll(() => focusWhenSaid(page)).toBe(true);

  // Saturday's, the last one: back up to Tuesday's, which only declines.
  await decision(ap.buttons.approve).click();
  await expect(decision(ap.buttons.approve)).toHaveCount(0);
  await expect(decision(ap.buttons.decline)).toHaveCount(1);
  await expect(heading(tuesday)).toBeFocused();

  // None left: the card saying so has it, and then the region says what
  // was decided last, its newest line.
  const declined = ap.settled.declined.split(".")[0] ?? "";
  await noteFocusWhenSaid(page, declined, "[data-swaps-empty]");
  await decision(ap.buttons.decline).click();
  const empty = page.locator("[data-swaps-empty]");
  await expect(empty).toContainText(ap.empty);
  await expect(lines).toHaveCount(3);
  await expect(lines.first()).toContainText(declined);
  await expect(empty).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
});

// A decision still on its way keeps its place (accessibility, part 3): the
// manager approves Wednesday's, then presses Saturday's while the first
// waits. When Wednesday's goes, the focus is not put on Saturday's heading;
// once Saturday's goes too, it is on Tuesday's.
test("the swaps demo leaves the focus alone when a decision goes while another waits", async ({
  page,
}) => {
  const ap = he.app.swaps;
  const decision = (name: string) =>
    page
      .getByRole("button", { name: new RegExp(`^${name}, `) })
      .filter({ visible: true });
  const heading = (id: string | null) =>
    page.locator(`[data-request-target="${id}"]`).filter({ visible: true });
  const waits: (() => void)[] = [];
  await page.route("**/design/shell/schedule/swaps", async (route) => {
    if (route.request().method() === "POST") {
      await new Promise<void>((resolve) => {
        waits.push(resolve);
      });
    }
    await route.continue();
  });
  await page.goto("/design/shell/schedule/swaps");
  await page.waitForLoadState("networkidle");

  const approve = decision(ap.buttons.approve);
  await expect(approve).toHaveCount(2);
  const saturday = await approve.nth(1).getAttribute("data-decide");
  const tuesday = await decision(ap.buttons.decline)
    .first()
    .getAttribute("data-decide");
  expect(saturday).toBeTruthy();
  expect(tuesday).toBeTruthy();
  await approve.first().click();
  await expect.poll(() => waits.length).toBe(1);
  await approve.nth(1).click();
  await expect(approve.nth(1)).toHaveAttribute("aria-busy", "true");

  waits[0]?.();
  await expect(page.locator("[data-settled]")).toHaveCount(1);
  // Sent once the first is answered (the page sends one at a time), or
  // already: it waits either way.
  await expect.poll(() => waits.length).toBe(2);
  await expect(heading(saturday)).not.toBeFocused();

  waits[1]?.();
  await expect(approve).toHaveCount(0);
  await expect(decision(ap.buttons.decline)).toHaveCount(1);
  await expect(heading(tuesday)).toBeFocused();
});

// The schedule tab's week strip reads Friday's and Saturday's time with its
// words, as the gallery's does (`noteLabel`, accessibility, part 3).
test("the schedule demo's week strip reads Shabbat's times in words", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "desktop", "the strip of phones");
  await page.goto("/design/shell/schedule/worker");
  await page.waitForLoadState("networkidle");
  const strip = page
    .getByRole("group", { name: he.app.shifts.board.pickDay, exact: true })
    .filter({ visible: true });
  await expect(strip).toHaveCount(1);
  for (const key of ["candleLighting", "havdalah"] as const) {
    const words = heT
      .markup(`app.shifts.board.${key}`, { time: "TIME", ltr: (c) => c })
      .replace("TIME", "\\d{1,2}:\\d{2}");
    await expect(
      strip.getByRole("button", { name: new RegExp(words) }),
    ).toHaveCount(1);
  }
});

// The builder's phone strip reads them in words too, each on its own day
// (`DayInfo.shabbatLabel`, accessibility, part 3): candle lighting on
// Friday, havdalah on Saturday.
test("the builder demo's week strip reads Shabbat's times in words", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the builder's strip of phones");
  await page.goto("/design/shell/schedule/build");
  await page.waitForLoadState("networkidle");
  const days = page
    .getByRole("group", { name: he.app.build.days, exact: true })
    .filter({ visible: true })
    .getByRole("button");
  await expect(days).toHaveCount(7);
  // Sunday first: Friday is the sixth, Saturday the seventh.
  for (const [key, day] of [
    ["candles", 5],
    ["havdalah", 6],
  ] as const) {
    const words = heT
      .markup(`app.build.shabbat.${key}`, { time: "TIME", ltr: (c) => c })
      .replace("TIME", "\\d{1,2}:\\d{2}");
    await expect(days.nth(day)).toHaveAccessibleName(new RegExp(words));
  }
});

// Today on the desktop's week is more than a filled circle: the day's name
// and its column say it in words (accessibility, part 3).
test("the schedule demo says today in words on the desktop's week", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the week of columns");
  const today = he.app.build.today;
  await page.goto("/design/shell/schedule/worker");
  await page.waitForLoadState("networkidle");
  const tuesday = page.getByRole("region", {
    name: `${heT("app.shifts.day", { day: he.app.availability.weekdays.tue, date: "3.11" })}, ${today}`,
    exact: true,
  });
  await expect(tuesday).toBeVisible();
  await expect(tuesday.locator(".sr-only").first()).toHaveText(today);
  await expect(
    page.getByRole("region", { name: new RegExp(`, ${today}$`) }),
  ).toHaveCount(1);
});

// The week strip's note under Friday and Saturday is a time alone on screen,
// read in words (`noteLabel`, accessibility, part 3).
test("the gallery's week strip reads Shabbat's times in words", async ({
  page,
}) => {
  await page.goto("/design");
  const strip = page
    .getByRole("group", { name: he.design.week, exact: true })
    // Its days, not the week's two switches of the same name.
    .filter({ hasText: he.days.sun.short });
  await expect(strip).toHaveCount(1);
  for (const [key, time] of [
    ["candleLighting", "16:23"],
    ["havdalah", "17:22"],
  ] as const) {
    const words = heT.markup(`app.shifts.board.${key}`, {
      time,
      ltr: (chunks) => chunks,
    });
    const day = strip.getByRole("button", { name: new RegExp(words) });
    await expect(day).toHaveCount(1);
    await expect(day.locator('[aria-hidden="true"]')).toHaveText(time);
  }
});

// "המשמרות שלי" ends with how many, in words, not a bare number
// (accessibility, part 3).
test("the schedule demo's own shifts row says what its number counts", async ({
  page,
}) => {
  await page.goto("/design/shell/schedule/worker");
  await page.waitForLoadState("networkidle");
  const row = page
    .getByRole("link", { name: new RegExp(`^${he.app.shifts.title}`) })
    .filter({ visible: true });
  await expect(row).toHaveCount(1);
  const number = row.locator('[aria-hidden="true"]').filter({
    hasText: /^\d+$/,
  });
  const count = Number(await number.textContent());
  expect(count).toBeGreaterThan(0);
  await expect(row).toHaveAccessibleName(
    new RegExp(`${heT("app.shifts.mine.count", { count })}$`),
  );
});

/**
 * Marks the first heading of the page's content after `where` that is
 * drawn (the next section's title), and finds it.
 */
async function nextHeading(page: Page, where: Locator) {
  await where.evaluate((element) => {
    for (const old of document.querySelectorAll("[data-next-heading]")) {
      old.removeAttribute("data-next-heading");
    }
    const next = [...document.querySelectorAll("main h2, main h3")].find(
      (heading) =>
        !element.contains(heading) &&
        (element.compareDocumentPosition(heading) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
          0 &&
        heading.getClientRects().length > 0,
    );
    next?.setAttribute("data-next-heading", "");
  });
  const heading = page.locator("[data-next-heading]");
  await expect(heading).toHaveCount(1);
  return heading;
}

// Today's "ביטול" rows (accessibility, part 3): the first steps' hold waits
// while the keyboard is on its "ביטול", and goes on once it leaves, the
// focus staying where the keyboard went; after a mouse's press nothing
// waits, and once the row goes with the focus on it, the next section's
// title has it. The bank change's row the same, both ways.
test("the Today demo's 'ביטול' rows wait while the keyboard is on them, and give the focus on once they go", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const f = he.app.home.firstSteps;
  const undoIn = (words: string) =>
    page
      .getByRole("status")
      .filter({ hasText: words })
      .getByRole("button", { name: he.ui.undoRow.undo });
  const card = page.getByRole("region", { name: f.title });
  const undo = undoIn(f.hidden);

  await page.goto("/design/shell/today/first-steps");
  await page.waitForLoadState("networkidle");
  let next = await nextHeading(page, card);
  await card.getByRole("button", { name: f.hide }).focus();
  await page.keyboard.press("Enter");
  await expect(undo).toBeFocused();
  await page.waitForTimeout(HOLD_MS + 1_000);
  await expect(undo).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(undo).not.toBeFocused();
  await expect(undo).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(next).not.toBeFocused();

  // The twin keeps nothing: the card is back.
  await page.reload();
  await page.waitForLoadState("networkidle");
  next = await nextHeading(page, card);
  await card.getByRole("button", { name: f.hide }).click();
  await expect(undo).toBeFocused();
  await expect(undo).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(next).toBeFocused();

  // The bank change's row: the same wait with the keyboard on its "ביטול".
  const b = he.app.home.file.bank;
  const bank = page.getByRole("main").getByRole("region", { name: b.title });
  const undoBank = undoIn(b.hidden);
  await page.goto("/design/shell/today/worker?file=bank");
  await page.waitForLoadState("networkidle");
  next = await nextHeading(page, bank);
  await bank.getByRole("button", { name: b.mine }).focus();
  await page.keyboard.press("Enter");
  await expect(undoBank).toBeFocused();
  await page.waitForTimeout(HOLD_MS + 1_000);
  await expect(undoBank).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(undoBank).not.toBeFocused();
  await expect(undoBank).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(next).not.toBeFocused();

  // Nothing is kept here either: the card is back, and after a mouse's
  // press the focus goes on.
  await page.reload();
  await page.waitForLoadState("networkidle");
  next = await nextHeading(page, bank);
  await bank.getByRole("button", { name: b.mine }).click();
  await expect(undoBank).toBeFocused();
  await expect(undoBank).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(next).toBeFocused();
});

// The ways into the week under way on the Today twin (R4) open the
// restaurant's builder on that week, under its own title, not next week's.
test("the Today demo's open places this week open this week's builder", async ({
  page,
}) => {
  const thisWeek = "/design/shell/schedule/build?week=2026-11-01";
  await page.goto("/design/shell");
  const tile = page
    .getByRole("main")
    .locator(`a[href="${thisWeek}"]`)
    .filter({
      visible: true,
      hasText: heT("app.home.needs.gapsThisWeek", { count: 4 }),
    });
  await expect(tile).toHaveCount(1);
  await tile.click();
  await expect(page).toHaveURL(
    /\/design\/shell\/schedule\/build\?week=2026-11-01$/,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.build.titleRunning }),
  ).toBeVisible();
});

// The owner's first steps on the Today demo: each row leads to its screen in
// the demo, "הסתרה" takes the card away with a way back, and the team
// viewing as the owner has no "הסתרה".
test("the Today demo's first steps lead into the demo and hide with a way back", async ({
  page,
}) => {
  const f = he.app.home.firstSteps;
  const card = page.getByRole("region", { name: f.title });
  await page.goto("/design/shell/today/first-steps");
  await expect(card).toContainText(
    heT("app.home.firstSteps.progress", { done: 2, total: 5 }),
  );
  await expect(card).toContainText(
    heT("app.home.firstSteps.next", { step: f.steps.departments.title }),
  );
  const links = card.getByRole("link");
  await expect(links).toHaveCount(6);
  for (const href of await links.evaluateAll((all) =>
    all.map((a) => a.getAttribute("href") ?? ""),
  )) {
    expect(href).toMatch(/^\/design\/shell\//);
  }

  const hide = card.getByRole("button", { name: f.hide });
  await hide.click();
  await expect(card).toHaveCount(0);
  const undo = page
    .getByRole("status")
    .filter({ hasText: f.hidden })
    .getByRole("button", { name: he.app.manage.undo });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(card).toBeVisible();
  await expect(hide).toBeFocused();

  await card
    .getByRole("link", { name: new RegExp(`^${f.steps.departments.title}`) })
    .click();
  await expect(page).toHaveURL(/\/design\/shell\/manage\/departments$/);

  await page.goto("/design/shell/today/first-steps?state=viewing");
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: f.hide })).toHaveCount(0);
});

// Today's card that offers notifications on the phone (closing the pilot,
// PR 6) on the twin, which asks the browser nothing and keeps nothing: a
// press turns them on (a moment's stand-in), says so, leads to the twin's
// settings and closes with nothing to undo, the keyboard on to the next
// section's title; a press on the failed card fails again, and each failure
// is said, in the same words too; an iPhone's Safari shows the steps to the
// home screen, and "לא עכשיו" puts them away with a way back that brings
// the focus back to it. The app's own card, in a real business:
// e2e/push-card.spec.ts.
test("the Today demo's notifications card turns them on, and 'לא עכשיו' puts it away with a way back", async ({
  page,
}) => {
  // A failure's line goes quiet before the next is listened for.
  test.setTimeout(60_000);
  const a = he.app.notifications.ask;
  const card = page.getByRole("main").getByRole("region", {
    name: heT("app.notifications.ask.today", { device: "phone" }),
  });
  const enable = card.getByRole("button", {
    name: heT("app.notifications.ask.enable", { device: "phone" }),
  });
  const on = heT("app.notifications.ask.on", { device: "phone" });
  await page.goto("/design/shell/today/worker?push=off");
  await page.waitForLoadState("networkidle");
  await noteIfSaid(page, on);
  await enable.click();
  await expect(card).toContainText(on);
  await expect.poll(() => wasSaid(page, on)).toBe(true);
  // The button pressed went: the keyboard stays in the card, on what is
  // there now.
  const settings = card.getByRole("link", { name: a.settings });
  await expect(settings).toHaveAttribute(
    "href",
    "/design/shell/notifications/settings",
  );
  await expect(settings).toBeFocused();
  await card.getByRole("button", { name: a.close }).click();
  await expect(card).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: a.putAway }),
  ).toHaveCount(0);
  // Closed with the keyboard in it: on to the next section's title.
  await expect
    .poll(() =>
      page.evaluate(
        () => document.activeElement?.matches("main h2, main h3") ?? false,
      ),
    )
    .toBe(true);

  const failed = he.app.notifications.push.failed;
  await page.goto("/design/shell/today/worker?push=failed");
  await page.waitForLoadState("networkidle");
  const failedLines = page.locator("[data-announcer] p", { hasText: failed });
  for (const press of ["a press", "a press again"]) {
    // The last line said has gone quiet first (`ANNOUNCE_CLEAR_MS`).
    await expect(failedLines).toHaveCount(0, { timeout: 10_000 });
    await noteIfSaid(page, failed);
    await enable.click();
    await expect
      .poll(() => wasSaid(page, failed), { message: press })
      .toBe(true);
  }

  await page.goto("/design/shell/today/worker?push=install");
  await page.waitForLoadState("networkidle");
  const steps = page.getByRole("main").getByRole("region", {
    name: heT("app.notifications.push.iosHint.title", { device: "phone" }),
  });
  await expect(steps).toContainText(he.app.notifications.push.iosHint.add);
  const dismiss = steps.getByRole("button", { name: a.dismiss });
  await dismiss.click();
  await expect(steps).toHaveCount(0);
  const undo = page
    .getByRole("status")
    .filter({ hasText: a.putAwayHere })
    .getByRole("button", { name: he.ui.undoRow.undo });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(steps).toBeVisible();
  await expect(dismiss).toBeFocused();
});

// The install button on Android (closing the pilot, PR 7) on the twins,
// whose press asks no browser: headless Chromium sends no install event of
// its own (the app's own pages, with a fake one, are push-card.spec's). In
// Today's card, last, after the card's own buttons, which stay as they
// were, so the card's question is answered first, on screen and for the
// keyboard; in the settings, a card of its own beside the phone's switch. A
// press installs, the button goes, and the keyboard is on what it says now.
// With no offer, the menu's words and no button; with none at all, nothing.
test("the demo's install button installs the app on a press, and says so", async ({
  page,
}) => {
  const i = he.app.notifications.install;
  const card = page.getByRole("main").getByRole("region", {
    name: heT("app.notifications.ask.today", { device: "phone" }),
  });
  await page.goto("/design/shell/today/worker?push=off&install=ready");
  await page.waitForLoadState("networkidle");
  await expect(card).toContainText(i.hint);
  const install = card.getByRole("button", { name: i.action });
  const buttons = await card
    .getByRole("button")
    .evaluateAll((all) => all.map((button) => button.textContent?.trim()));
  expect(buttons.at(-1)).toBe(i.action);
  const dismissBox = await card
    .getByRole("button", { name: he.app.notifications.ask.dismiss })
    .boundingBox();
  const installBox = await install.boundingBox();
  if (!dismissBox || !installBox) {
    throw new Error("the card's buttons aren't drawn");
  }
  expect(installBox.y).toBeGreaterThanOrEqual(
    dismissBox.y + dismissBox.height - 1,
  );
  await install.click();
  await expect(card).toContainText(i.installed);
  await expect(install).toHaveCount(0);
  await expect(card.getByText(i.installed)).toBeFocused();
  await expect(
    card.getByRole("button", {
      name: heT("app.notifications.ask.enable", { device: "phone" }),
    }),
  ).toBeVisible();
  await expect(
    card.getByRole("button", { name: he.app.notifications.ask.dismiss }),
  ).toBeVisible();

  // No offer from Chrome: where its menu does it, and no button.
  await page.goto("/design/shell/today/worker?push=on&install=menu");
  await expect(card).toContainText(
    heT("app.notifications.install.menu", { browser: "chrome" }),
  );
  await expect(card.getByRole("button", { name: i.action })).toHaveCount(0);

  // The settings: a card of its own, by its title.
  await page.goto("/design/shell/notifications/settings?install=ready");
  await page.waitForLoadState("networkidle");
  const own = page.getByRole("main").getByRole("region", { name: i.title });
  await expect(own).toContainText(i.hint);
  await own.getByRole("button", { name: i.action }).click();
  await expect(own).toContainText(i.installed);
  await expect(own.getByText(i.installed)).toBeFocused();

  // Declined: it can be done later, from the menu.
  await page.goto("/design/shell/notifications/settings?install=dismissed");
  await expect(own).toContainText(
    heT("app.notifications.install.dismissed", { browser: "chrome" }),
  );
  await expect(own.getByRole("button", { name: i.action })).toHaveCount(0);

  // None at all (an iPhone, a computer): neither in the card nor beside the
  // switch.
  await page.goto("/design/shell/notifications/settings");
  await pastDrawing(page);
  await expect(page.getByRole("region", { name: i.title })).toHaveCount(0);
  await page.goto("/design/shell/today/worker?push=off");
  await expect(card).toBeVisible();
  await expect(card).not.toContainText(i.hint);
  await expect(card.getByRole("button", { name: i.action })).toHaveCount(0);
});

// Notifications turned on while Chrome asks about installing (PR 7, after
// the second review): pressed on its way, "הפעלת התראות בטלפון" is left for
// "התקנת האפליקציה", which is busy too when the card's answer comes. That
// answer leaves the keyboard where the person put it, so the install's own
// answer takes it, on its words, and not the card's link to the settings.
// The twin's clock is held, so the card's answer (600 ms) surely comes while
// the install's is still on its way.
test("the demo's card leaves the keyboard to the install button pressed while notifications turn on", async ({
  page,
}) => {
  const i = he.app.notifications.install;
  const card = page.getByRole("main").getByRole("region", {
    name: heT("app.notifications.ask.today", { device: "phone" }),
  });
  const enable = card.getByRole("button", {
    name: heT("app.notifications.ask.enable", { device: "phone" }),
  });
  const install = card.getByRole("button", { name: i.action });
  await page.clock.install();
  await page.goto("/design/shell/today/worker?push=off&install=ready");
  await page.waitForLoadState("networkidle");
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await enable.click();
  await expect(enable).toBeDisabled();
  await page.clock.runFor(300);
  await install.click();
  await expect(install).toBeDisabled();
  // The card's answer, the install's still on its way.
  await page.clock.runFor(300);
  await expect(card).toContainText(
    heT("app.notifications.ask.on", { device: "phone" }),
  );
  await expect(install).toBeDisabled();
  await page.clock.runFor(600);
  await expect(card).toContainText(i.installed);
  await expect(card.getByText(i.installed)).toBeFocused();
});

// Never on the business's clock station, which isn't the person's device:
// the accountant's Home there, with an offer, draws the station's card and
// no notifications card, which it draws anywhere else.
test("the Today demo's notifications card never comes on the clock station", async ({
  page,
}) => {
  const card = page.getByRole("main").getByRole("region", {
    name: heT("app.notifications.ask.today", { device: "phone" }),
  });
  await page.goto("/design/shell/today/accountant?push=off");
  await expect(card).toBeVisible();
  await page.goto("/design/shell/today/accountant?state=station&push=off");
  await expect(
    page.getByText(he.app.clock.station.reminder.signOutBody),
  ).toBeVisible();
  await pastDrawing(page);
  await expect(card).toHaveCount(0);
});

// The same card in the /design gallery, in each state: it lays out by its
// own width, never the screen's, so in the gallery's 560px column it draws
// as under Today's hero, the buttons under the words, at every width and in
// both languages, and no word spills out of its line (a row there left the
// English words a column too narrow for "notifications").
test("the gallery's notifications card draws its buttons under its words, in Hebrew and English", async ({
  page,
}) => {
  await page.goto("/design");
  for (const [messages, lang] of [
    [he, "he"],
    [en, "en"],
  ] as const) {
    if (lang === "en") {
      await page
        .getByRole("button", { name: he.design.languages.en, exact: true })
        .click();
    }
    const a = messages.app.notifications.ask;
    const section = page.locator("section").filter({
      has: page.getByRole("heading", {
        name: messages.design.pushAsk,
        exact: true,
      }),
    });
    // Each state's last button: "לא עכשיו", or "סגירה" once on or blocked.
    const last = section.getByRole("button", {
      name: new RegExp(`^(${a.dismiss}|${a.close})$`),
    });
    await expect(last).toHaveCount(6);
    const drawn = await last.evaluateAll((buttons) =>
      buttons.map((button) => {
        const actions = button.parentElement as HTMLElement;
        const words = actions.previousElementSibling as HTMLElement;
        return {
          under:
            actions.getBoundingClientRect().top >=
            words.getBoundingClientRect().bottom - 1,
          spilled: [...words.querySelectorAll("h2, p, li")].filter(
            (line) => line.scrollWidth > line.clientWidth + 1,
          ).length,
        };
      }),
    );
    expect(drawn, lang).toEqual(
      Array.from({ length: 6 }, () => ({ under: true, spilled: 0 })),
    );
  }
});

// Signed in again on the business's clock station (#78 phase 5): Today says
// the device is the station, and "נעילת המכשיר" locks it again as that same
// station, with no new name, to the station's twin. Whoever may lock it isn't
// told to sign out instead. Anywhere else, Today says nothing of a station.
test("the Today demo on the clock station locks it again as the same station", async ({
  page,
}) => {
  const reminder = he.app.clock.station.reminder;
  const lock = he.app.clock.station.lock;
  const body = page.getByText(reminder.body);
  const signOutBody = page.getByText(reminder.signOutBody);
  const again = page.getByRole("button", { name: reminder.lock, exact: true });

  await page.goto("/design/shell");
  await expect(
    page.getByRole("heading", { level: 1 }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(body).toHaveCount(0);
  await expect(signOutBody).toHaveCount(0);
  await expect(again).toHaveCount(0);

  await page.goto("/design/shell/today/station");
  await expect(body).toBeVisible();
  await expect(signOutBody).toHaveCount(0);
  await expect(page.getByRole("button", { name: he.app.signOut })).toHaveCount(
    0,
  );
  await again.click();
  const sheet = page.getByRole("dialog", { name: lock.title });
  await expect(
    sheet.getByText(
      heT("app.clock.station.lock.same", { name: "עמדת הכניסה" }),
    ),
  ).toBeVisible();
  await expect(sheet.getByLabel(lock.name)).toHaveCount(0);
  await sheet.getByRole("button", { name: lock.submit }).click();
  await expect(page).toHaveURL(/\/design\/shell\/station$/);
  await expect(
    page.getByRole("img", { name: he.app.clock.code.qrLabel }),
  ).toBeVisible();
});

// Signed in on the business's clock station by someone who doesn't lock it
// (Orel, 20 November 2026): Today says the device is the business's tablet,
// with no lock, and "יציאה מהחשבון" goes to the station's twin, as the device
// goes back to its code. The accountant's Home says the same.
test("the Today demo on the clock station tells whoever doesn't lock it to sign out, and goes to the station", async ({
  page,
}) => {
  const reminder = he.app.clock.station.reminder;
  const body = page.getByText(reminder.signOutBody);
  const again = page.getByRole("button", { name: reminder.lock, exact: true });
  const signOut = page.getByRole("button", { name: he.app.signOut });
  const qr = page.getByRole("img", { name: he.app.clock.code.qrLabel });

  await page.goto("/design/shell/today/station?state=worker");
  await expect(body).toBeVisible();
  await expect(page.getByText(reminder.body)).toHaveCount(0);
  await expect(again).toHaveCount(0);
  await signOut.click();
  await expect(page).toHaveURL(/\/design\/shell\/station$/);
  await expect(qr).toBeVisible();

  await page.goto("/design/shell/today/accountant?state=station");
  await expect(body).toBeVisible();
  await expect(again).toHaveCount(0);
  await signOut.click();
  await expect(page).toHaveURL(/\/design\/shell\/station$/);
  await expect(qr).toBeVisible();

  // Her Home anywhere else says nothing of a station.
  await page.goto("/design/shell/today/accountant");
  await expect(
    page.getByRole("heading", { level: 1 }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(body).toHaveCount(0);
});

// A stale screen on the builder's demo (R1b), at every size: Omer gives his
// Sunday evening away, and Maya took Noa's Sunday morning. Taking Itay off the
// morning ends no request, so nothing is said; taking Omer off the evening
// ends his, and the line above "פרסום השינויים" says so first. Another
// manager approved Maya's meanwhile, so the publish is refused: the morning
// comes back as it is now, marked and named, the evening keeps its change,
// and publishing again goes out, with its own time on the status line. Each
// publish waits out its hold for "ביטול" first (R3b). The first is pressed
// from the keyboard: "ביטול" takes the focus, and the publish waits with the
// toast for as long as it stays there; once the focus moves on, the rest of
// the wait runs out and the publish goes, and refused, nothing of the held
// toast stays, its "ביטול" least of all.
test("the builder demo warns before ending a request, and puts back a shift changed meanwhile", async ({
  page,
}) => {
  // Its publishes wait out their holds for "ביטול" (`HOLD_MS` each), and the
  // first waits longer, stopped for the keyboard.
  test.setTimeout(90_000);
  const tb = he.app.build;
  const path = "/design/shell/schedule/build?state=meanwhile";
  const screen = buildScreen(page);
  const publish = page.getByRole("button", { name: tb.publishChanges });
  const warning = page.getByText(heT("app.build.swapsEnd", { count: 1 }));
  const morning = screen.card("בוקר");
  const evening = screen.card("ערב");
  const status = page.getByText(new RegExp(`^${before(tb.publishedAt)}`));

  await page.goto(path);
  await expect(morning).toContainText("נועה");
  // Published, with nothing new to send.
  await expect(publish).toHaveCount(0);

  await morning.click();
  await screen.removeButton("איתי מזרחי").click();
  await screen.closeSheet();
  await expect(publish).toBeVisible();
  await expect(warning).toHaveCount(0);

  await evening.click();
  await screen.removeButton("עומר אזולאי").click();
  await screen.closeSheet();
  await expect(warning).toBeVisible();

  // It waits for its undo first, and only then reaches the stand-in. From
  // the keyboard, the wait stops while the focus is on "ביטול".
  const refused = page.getByRole("alert").filter({
    hasText: heT("app.build.moved.changedOne", {
      name: "בוקר",
      day: he.app.availability.weekdays.sun,
    }),
  });
  await publish.focus();
  await page.keyboard.press("Enter");
  await expect(screen.held).toBeVisible();
  await expect(screen.undoHeld()).toBeFocused();
  await page.waitForTimeout(HOLD_MS + 1_000);
  await expect(screen.held).toBeVisible();
  await expect(publish).toBeDisabled();
  await expect(refused).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(screen.undoHeld()).not.toBeFocused();
  await expect(screen.held).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(refused).toBeVisible();
  await expect(
    page
      .getByRole("status")
      .getByRole("button", { name: he.app.manage.undo, exact: true }),
  ).toHaveCount(0);
  // The morning as it is now: Maya in Noa's place, and Itay back on it.
  await expect(morning).toContainText(tb.meanwhile);
  await expect(morning).toContainText("מאיה");
  await expect(morning).toContainText("איתי");
  await expect(morning).not.toContainText("נועה");
  // The evening keeps its change, and Omer's request would still end.
  await expect(evening).not.toContainText("עומר");
  await expect(evening).not.toContainText(tb.meanwhile);
  await expect(warning).toBeVisible();
  await expectCleanPage(page, path);

  await screen.publishChanges();
  await expect(
    page.getByRole("status").filter({ hasText: tb.published }),
  ).toBeVisible();
  await expect(publish).toHaveCount(0);
  await expect(morning).not.toContainText(tb.meanwhile);
  // Published now, not when the demo week was first published (29.10).
  await expect(status).toBeVisible();
  await expect(status).not.toContainText("29.10");
});

/** The text a share sheet's WhatsApp link writes. */
async function sharedText(sheet: Locator): Promise<string> {
  const href = await sheet
    .getByRole("link", { name: he.ui.share.whatsapp })
    .getAttribute("href");
  return new URL(href ?? "").searchParams.get("text") ?? "";
}

// Sharing a published week, in the builder's dock once nothing is new: the
// message names the business and its week, and its link leads to the
// schedule tab's twin on that week. After the stand-in's publish, and at
// rest on a published week, also for someone who builds without publishing.
// From the keyboard, the sheet gives the focus back to what opened it.
test("the builder demo offers sharing once published", async ({ page }) => {
  const tb = he.app.build;
  const ts = he.app.shifts.share;
  const share = page.getByRole("button", { name: ts.action });
  const sheet = page.getByRole("dialog", { name: ts.title });
  // The restaurant has no week before to copy, and a published week takes
  // no copy, nor a fill from availability.
  const copy = page.getByRole("button", { name: tb.copy.action });
  const fill = page.getByRole("button", { name: tb.fill.action });

  await page.goto("/design/shell/schedule/build");
  await expect(page.getByRole("button", { name: tb.publish })).toBeVisible();
  await expect(share).toHaveCount(0);
  await expect(copy).toHaveCount(0);
  await expect(fill).toBeVisible();
  await page.getByRole("button", { name: tb.publish }).click();
  await expect(
    page.getByRole("status").filter({ hasText: tb.published }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: tb.publish })).toHaveCount(0);
  await expect(fill).toHaveCount(0);
  await share.click();
  await expect(sheet).toBeVisible();
  // The demo week, 1 to 7 November, in the browser's own words, its days
  // held left to right as the share holds them.
  const range = daysLeftToRight(
    await page.evaluate(() =>
      new Intl.DateTimeFormat("he", {
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }).formatRange(
        new Date("2026-11-01T00:00:00Z"),
        new Date("2026-11-07T00:00:00Z"),
      ),
    ),
  );
  expect(await sharedText(sheet)).toBe(
    `${heT("app.shifts.share.text", {
      business: "מסעדת הדגמה",
      range,
      kind: "other",
    })}\n${new URL(page.url()).origin}/design/shell/schedule?week=2026-11-01`,
  );
  await expectCleanPage(page, "", true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(share).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(share).toBeFocused();

  // At rest on a published week, also only to read it.
  for (const path of [
    "/design/shell/schedule/build?state=meanwhile",
    "/design/shell/schedule/build?state=meanwhile&publishes=no",
  ]) {
    await page.goto(path);
    await expect(share).toBeVisible();
    await expect(
      page.getByRole("button", { name: tb.publishChanges }),
    ).toHaveCount(0);
    await expect(copy).toHaveCount(0);
    await expect(fill).toHaveCount(0);
  }

  // The shop's week under way, by the shop's own name.
  await page.goto("/design/shell/schedule/build/running");
  await expect(share).toBeVisible();
  await expect(copy).toHaveCount(0);
  await share.click();
  expect(await sharedText(sheet)).toContain("חנות הדגמה");
});

// The link in a shared schedule names its week (`?week=`): the schedule tab's
// twin opens on next week with it, and on this week, Shiran's, without it or
// with a week that is neither. Only the published week offers sharing it.
test("the schedule demo opens on the week its link names", async ({ page }) => {
  const path = "/design/shell/schedule";
  const week = (key: "this" | "next") =>
    page.getByRole("button", { name: he.app.shifts.week[key], exact: true });
  const share = page.getByRole("button", { name: he.app.shifts.share.action });

  await page.goto(path);
  await expect(week("this")).toHaveAttribute("aria-pressed", "true");
  await expect(share).toBeVisible();

  await page.goto(`${path}?week=2026-11-08`);
  await expect(week("next")).toHaveAttribute("aria-pressed", "true");
  await expect(week("this")).toHaveAttribute("aria-pressed", "false");
  await expect(share).toHaveCount(0);

  await page.goto(`${path}?week=2026-11-15`);
  await expect(week("this")).toHaveAttribute("aria-pressed", "true");
});

// The reminder on the team's answers, while someone is missing: one message
// for the whole team with the week and the due moment, or that it is still
// not too late; nobody's name. None once everyone sent.
test("the team availability demo sends a reminder, and says it is late when it is", async ({
  page,
}) => {
  const tt = he.app.availability.team;
  const path = "/design/shell/schedule/availability/team";
  const remind = page.getByRole("button", { name: tt.remind.action });
  const sheet = page.getByRole("dialog", { name: tt.remind.title });
  // The demo week, 1 to 7 November, due on Wednesday 28 October at 18:00.
  // Its days held left to right, as the reminder holds them.
  const range = async () =>
    daysLeftToRight(
      await page.evaluate(() =>
        new Intl.DateTimeFormat("he", {
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        }).formatRange(
          new Date("2026-11-01T00:00:00Z"),
          new Date("2026-11-07T00:00:00Z"),
        ),
      ),
    );
  const words = async () => ({
    business: "מסעדת הדגמה",
    range: await range(),
    day: he.app.availability.weekdays.wed,
    time: "18:00",
  });
  const link = () =>
    `${new URL(page.url()).origin}/design/shell/schedule/availability`;

  await page.goto(path);
  await remind.focus();
  await page.keyboard.press("Enter");
  await expect(sheet).toBeVisible();
  // The whole message, so nobody's name is in it.
  expect(await sharedText(sheet)).toBe(
    `${heT("app.availability.team.remind.text", await words())}\n${link()}`,
  );
  await expectCleanPage(page, path, true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(remind).toBeFocused();

  await page.goto(`${path}?state=late`);
  await remind.click();
  expect(await sharedText(sheet)).toBe(
    `${heT("app.availability.team.remind.textLate", await words())}\n${link()}`,
  );

  await page.goto(`${path}?state=all`);
  await expect(
    page.getByRole("heading", { level: 1, name: tt.title }),
  ).toBeVisible();
  await expect(remind).toHaveCount(0);
});

// The team's answers on the twin, drawn in the browser from one compact
// copy of the week (the heavy pages, step 3): the document's flight carries
// the people as that copy, and none of the trees of the lists' rows or the
// table's, whose class strings went with them.
test("the team availability demo sends its answers as one copy, not as their rows", async ({
  page,
}) => {
  const response = await page.goto("/design/shell/schedule/availability/team");
  const flight = flightOf((await response?.text()) ?? "");
  // The copy: Noa's answer, packed, among the rest.
  expect(flight).toContain('["noa","נועה כהן",2,"2026-10-27",672,0,');
  expect(flight).not.toContain("border-line border-t px-1 py-3");
  expect(flight).not.toContain("not-first:before:start-[68px]");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: he.app.availability.team.title,
    }),
  ).toBeVisible();
});

// The team's answers on the twin with 87 owing (`?state=many`, the heavy
// pages, step 3): each list draws its first 40 and a press under them says
// how many more; the table draws as many as the two lists together,
// everyone who hasn't sent first, and its press says what it adds. Each
// press is 44 px tall at least. Focused and pressed with Enter, it draws the
// rest from what the page holds, with no request, and the first row it drew
// has the focus, in view where the press was; a mouse press draws the rest
// too. Each shape keeps its own window: the presses on a phone or a tablet
// leave the table its width hides at 80, and the table's press on a
// desktop leaves the lists it hides at 40 each. A fresh load starts again
// at 40. Drawn in the browser as on the server: no error at all.
test("the team availability demo draws 40 of a long list, and the rest at one press", async ({
  page,
}, testInfo) => {
  const tt = he.app.availability.team;
  const pathname = "/design/shell/schedule/availability/team";
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`page: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  const main = page.getByRole("main");
  const more = (which: "missing" | "sent" | "everyone") =>
    main.locator(`[data-team-more="${which}"]`);
  const missingRows = main
    .getByRole("list", { name: tt.missing.title })
    .locator("li[data-team-row]");
  const sentRows = main
    .getByRole("list", { name: tt.sent.title })
    .locator("li[data-team-row]");
  const tableRows = main
    .getByRole("table", { name: tt.everyone })
    .locator("tbody tr");
  // Every shape is in the page at every width, the ones the width hides too
  // (`display: none`): a CSS locator counts those, as `getByRole` doesn't.
  const anyTableRows = main.locator("table tbody tr");
  const anyListRows = main.locator("ul li[data-team-row]");
  /** The table a phone or a tablet hides: still its first 80, and its press. */
  const tableKeepsItsWindow = async () => {
    await expect(anyTableRows).toHaveCount(80);
    await expect(more("everyone")).toHaveCount(1);
  };
  const desktop = testInfo.project.name === "desktop";
  const tall = async (which: "missing" | "sent" | "everyone") => {
    const box = await more(which).boundingBox();
    expect(box?.height ?? 0, which).toBeGreaterThanOrEqual(44);
  };
  /** The first window of each shape this width shows, as a fresh load draws it. */
  const firstWindows = async () => {
    await expect(
      main.getByText(
        heT("app.availability.team.progress", { sent: 44, total: 87 }),
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    if (desktop) {
      await expect(tableRows).toHaveCount(80);
      await expect(tableRows.nth(42)).toContainText(tt.notSent);
      await expect(tableRows.nth(43)).not.toContainText(tt.notSent);
      await expect(more("everyone")).toHaveText(
        heT("app.availability.team.sent.showRest", { count: 7 }),
      );
    } else {
      await expect(missingRows).toHaveCount(40);
      await expect(sentRows).toHaveCount(40);
      await expect(more("missing")).toHaveText(
        heT("app.availability.team.missing.showRest", { count: 3 }),
      );
      await expect(more("sent")).toHaveText(
        heT("app.availability.team.sent.showRest", { count: 4 }),
      );
    }
  };

  await page.goto(`${pathname}?state=many`);
  await page.waitForLoadState("networkidle");
  await firstWindows();

  // From here on, nothing goes to the page's address: no document, no page
  // read again and no action (a prefetch of a link, which reads nothing it
  // shows, aside).
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname !== pathname) return;
    const headers = request.headers();
    if (
      headers["next-router-prefetch"] !== undefined ||
      headers["next-router-segment-prefetch"] !== undefined
    ) {
      return;
    }
    if (
      request.resourceType() === "document" ||
      headers.rsc === "1" ||
      headers["next-action"] !== undefined
    ) {
      asked.push(`${request.method()} ${url.search}`);
    }
  });

  if (desktop) {
    await tall("everyone");
    // The press after the 80th row; Enter draws the last 7 answers, and the
    // 81st row's header, the 38th answer's, has the focus.
    await more("everyone").focus();
    await expect(more("everyone")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(more("everyone")).toHaveCount(0);
    await expect(tableRows).toHaveCount(87);
    const head = tableRows.nth(80).locator('th[scope="row"]');
    await expect(head).toBeFocused();
    await expect(head).toBeInViewport();
    // The two lists this width hides keep their own windows: 40 each, and
    // each its press.
    await expect(anyListRows).toHaveCount(80);
    await expect(
      main.locator('[data-team-more="missing"], [data-team-more="sent"]'),
    ).toHaveCount(2);
  } else {
    await tall("missing");
    await tall("sent");
    // The answers' press, behind 40 call links: focused, then Enter draws
    // the other 4, and the 41st answer has the focus.
    await more("sent").focus();
    await expect(more("sent")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(more("sent")).toHaveCount(0);
    await expect(sentRows).toHaveCount(44);
    await expect(sentRows.nth(40)).toBeFocused();
    await expect(sentRows.nth(40)).toBeInViewport();
    // The table this width hides keeps its own window, and so does the
    // other list, until its own press, by mouse, which leaves the table as
    // it was too.
    await tableKeepsItsWindow();
    await expect(missingRows).toHaveCount(40);
    await more("missing").click();
    await expect(more("missing")).toHaveCount(0);
    await expect(missingRows).toHaveCount(43);
    await tableKeepsItsWindow();
  }
  // A second for a request sent later (an effect after the commit, a
  // refresh in a transition). Not `waitForLoadState("networkidle")`: the
  // document reached it at the start and stays there, so it returns at once.
  await page.waitForTimeout(1_000);
  expect(asked).toEqual([]);

  // Afresh: each window starts again at 40.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await firstWindows();
  expect(errors).toEqual([]);
});

// The running week's twin (R3a), at every size: the shop on Tuesday 17
// November at 11:20. The morning under way says so and only takes more
// people; Monday is over, muted, keeps Liya who left, and takes no new shift;
// the evening freed when she left takes Omer, with the line to check with its
// people directly, and goes out. Roni's request on Thursday evening, which
// nothing touches, is not counted. The switch to next week asks first while
// there is unsaved work. Publishing the changes waits for "ביטול" (R3b): the
// held state, let go once and then waited out.
test("the running week's demo locks what has begun and fills the freed evening", async ({
  page,
}, testInfo) => {
  // Its publishes wait out their holds for "ביטול" (`HOLD_MS` each).
  test.setTimeout(60_000);
  const tb = he.app.build;
  const running = tb.running;
  const path = "/design/shell/schedule/build/running";
  const screen = buildScreen(page);
  const tue = { day: he.app.availability.weekdays.tue, date: "17.11" };
  const mon = { day: he.app.availability.weekdays.mon, date: "16.11" };
  const publish = page.getByRole("button", { name: tb.publishChanges });
  const nextWeek = page.getByRole("button", {
    name: new RegExp(`^${he.app.shifts.week.next}`),
  });
  const warning = page.getByRole("dialog", { name: tb.leave.title });

  await page.goto(path);
  await expect(
    page.getByRole("heading", { level: 1, name: tb.titleRunning }),
  ).toBeVisible();
  // Published, with nothing new to send.
  await expect(publish).toHaveCount(0);

  const morning = screen.card("בוקר", tue);
  await expect(morning).toContainText(running.now);
  await morning.click();
  await expect(screen.sheet).toContainText(before(running.begunLine));
  await expect(screen.removeButton("תמר אברהם")).toHaveCount(0);
  await expect(
    screen.sheet.getByRole("button", {
      name: tb.edit.replace("{name}", "בוקר"),
    }),
  ).toHaveCount(0);
  await expect(screen.addButton("עומר הדגמה")).toBeVisible();
  await screen.closeSheet();

  // A day that is over takes no new shift; today does.
  await expect(screen.addOn(mon)).toHaveCount(0);
  await expect(screen.addOn(tue)).toBeVisible();
  if (testInfo.project.name !== "phone") {
    // The phone shows today; the others show Monday, muted, as it was.
    const over = screen.card("בוקר", mon);
    await expect(over).toContainText(he.app.shifts.former);
    await over.click();
    await expect(screen.sheet).toContainText(
      `${running.overLine} ${running.clockLine}`,
    );
    await expect(
      screen.sheet.getByRole("button", {
        name: new RegExp(`^${before(tb.addPerson)}`),
      }),
    ).toHaveCount(0);
    await screen.closeSheet();
  }

  const evening = screen.card("ערב", tue);
  await expect(evening).toContainText(heT("app.build.missing", { count: 1 }));
  await evening.click();
  await screen.addButton("עומר הדגמה").click();
  await screen.closeSheet();
  await expect(evening).toContainText("עומר");
  await expect(page.getByText(running.soon)).toBeVisible();
  await expect(
    page.getByText(heT("app.build.swapsEnd", { count: 1 })),
  ).toHaveCount(0);
  await expectCleanPage(page, path);

  // Unsaved work: the switch to next week asks first.
  await nextWeek.click();
  await expect(warning).toBeVisible();
  await warning.getByRole("button", { name: tb.leave.stay }).click();
  await expect(warning).toHaveCount(0);
  await expect(evening).toContainText("עומר");

  // Publishing the changes waits for "ביטול" first, with nothing sent: the
  // team still sees the week as it was. "ביטול" brings the work back.
  await publish.click();
  await expect(screen.held).toBeVisible();
  await expect(publish).toBeDisabled();
  await expect(page.getByText(tb.unpublished)).toBeVisible();
  await screen.undoHeld().click();
  await expect(
    page.getByRole("status").filter({ hasText: tb.hold.undone }),
  ).toBeVisible();
  await expect(publish).toBeEnabled();
  await expect(evening).toContainText("עומר");

  // Held again, and checked as it waits (should the checks outlast the hold,
  // it goes meanwhile, as it would); then it goes out.
  await publish.click();
  await expect(screen.held).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("schedule-build-held.png"),
    fullPage: true,
  });
  await expectCleanPage(page, path);
  await expect(screen.held).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(
    page.getByRole("status").filter({ hasText: tb.published }),
  ).toBeVisible();
  await expect(publish).toHaveCount(0);
  // "ביטול" had the focus and went with the toast: with no publish left to
  // press, the focus is on the line that says the week is published.
  await expect(
    page.getByText(new RegExp(`^${before(tb.publishedAt)}`)),
  ).toBeFocused();
  await expect(screen.card("בוקר", tue)).toContainText(running.now);

  // Nothing unsaved now: the switch just goes.
  await nextWeek.click();
  await expect(page).toHaveURL(/\/running\?week=next$/);
  await expect(
    page.getByRole("heading", { level: 1, name: tb.title }),
  ).toBeVisible();
});

// Copying last week on the running twin's next week, at every size: the
// shop's week under way onto next week, drawn from the pattern. The sheet
// says how many shifts and people it copies, counts Liya, who left, without
// a name, and lists Tamar, who can only do mornings next week, under those
// not available, on Thursday evening; nothing is saved until the dock is
// pressed. Copied, Sunday morning has Tamar and Itai, and the toast's
// "ביטול", which takes the focus, brings back the pattern's empty morning.
// On a draft with people on Sunday, Sunday stays as it is unless the sheet's
// switch replaces it; changed after that copy, the toast goes with its way
// back, which would have taken the change too.
test("next week's demo copies last week, says who was left out, and takes it back", async ({
  page,
}) => {
  const tb = he.app.build;
  const tc = tb.copy;
  const path = "/design/shell/schedule/build/running?week=next";
  const screen = buildScreen(page);
  const copy = page.getByRole("button", { name: tc.action });
  const sheet = page.getByRole("dialog", { name: tc.title });
  const sun = { day: he.app.availability.weekdays.sun, date: "22.11" };
  const morning = screen.card("בוקר", sun);
  const evening = screen.card("ערב", sun);
  const days = sheet.getByRole("group", { name: tc.daysTitle, exact: true });
  const sunday = days
    .locator("div", {
      has: page.getByText(heT("app.build.day", sun), { exact: true }),
    })
    .last();
  const submit = (count: number) =>
    sheet.getByRole("button", {
      name: heT("app.build.copy.submit", { count }),
    });

  await page.goto(path);
  await expect(
    page.getByRole("heading", { level: 1, name: tb.title }),
  ).toBeVisible();
  await expect(morning).toContainText(tb.nobody);
  await copy.click();
  await expect(sheet).toContainText(
    heT("app.build.copy.summary", { shifts: 11, people: 4 }),
  );
  await expect(sunday).toContainText(
    heT("app.build.copy.days.replaced", { count: 2, was: 2 }),
  );
  await expect(sheet).toContainText(heT("app.build.copy.gone", { count: 1 }));
  const unavailable = screen.group(tb.groups.unavailable);
  await expect(unavailable).toContainText("תמר אברהם");
  await expect(unavailable).toContainText(
    heT("app.build.copy.skippedOn", {
      shift: "ערב",
      day: he.app.availability.weekdays.thu,
    }),
  );
  await expect(sheet).toContainText(tc.note);
  // Nobody on next week's Sunday yet: nothing to replace, so no switch.
  await expect(sheet.getByRole("switch")).toHaveCount(0);
  await expectCleanPage(page, path, true);

  await submit(11).click();
  await expect(sheet).toHaveCount(0);
  await expect(morning).toContainText("תמר");
  await expect(morning).toContainText("איתי");
  await expect(page.getByText(tb.unsaved)).toBeVisible();
  const toast = page
    .getByRole("status")
    .filter({ hasText: heT("app.build.copy.done", { count: 11 }) });
  const undo = toast.getByRole("button", {
    name: he.app.manage.undo,
    exact: true,
  });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(
    page.getByRole("status").filter({ hasText: tc.undone }),
  ).toBeVisible();
  await expect(morning).toContainText(tb.nobody);
  await expect(copy).toBeFocused();

  // Saved as a draft with Tamar and Itai on Sunday morning: Sunday stays as
  // it is, unless the switch replaces it too.
  await page.goto(`${path}&state=draft`);
  await expect(evening).toContainText(tb.nobody);
  await copy.click();
  await expect(sunday).toContainText(tc.days.kept);
  await expect(sheet).toContainText(
    heT("app.build.copy.summary", { shifts: 9, people: 4 }),
  );
  const replace = sheet.getByRole("switch", { name: tc.replace.label });
  await expect(replace).toHaveAttribute("aria-checked", "false");
  await replace.click();
  await expect(sunday).toContainText(
    heT("app.build.copy.days.replaced", { count: 2, was: 2 }),
  );
  await submit(11).click();
  await expect(sheet).toHaveCount(0);
  // Sunday's evening is this week's now: Roni, without Liya.
  await expect(evening).toContainText("רוני");
  await expect(morning).toContainText("תמר");

  // Changed after the copy, here on a shift the copy made: "ביטול" would
  // take the change with it, so the toast goes with its way back, and the
  // copy and the change both stay.
  await expect(undo).toBeFocused();
  await evening.click();
  await screen.addButton("מיכל הדגמה").click();
  await screen.closeSheet();
  // The page is back for the locators (the sheet hid it), the toast too.
  await expect(evening).toContainText("מיכל");
  await expect(evening).toContainText("רוני");
  await expect(morning).toContainText("תמר");
  await expect(page.getByText(tb.unsaved)).toBeVisible();
  // Gone with the change, well inside the 10 seconds it would stay otherwise.
  await expect(toast).toHaveCount(0, { timeout: 2_000 });
});

// Filling from availability on the twins, at every size. The restaurant's
// next week: the sheet says it fills 3 places with 2 people and leaves 12
// open, each with why; Shiran goes into Sunday's morning; Sunday's evening,
// with people on it, says nobody else sent availability for all of it, and
// that two cover part of it; Omer and Shira sent nothing, and are named,
// with the way to remind them, never Uri, the owner. It says it checks
// nobody's age. Nothing is saved until the dock is pressed. Filled, the
// toast's "ביטול", which takes the focus
// and says what it takes off, brings the morning back as it was. With
// Shiran away on Sunday (&away=1), Sunday's morning stays open, naming her
// as away, and the sheet says that days away count. The shop's next week,
// saved as a draft, fills from its own answers in its own sheet.
test("the builder's demos fill from availability, say why places stay open, and take it back", async ({
  page,
}) => {
  const tb = he.app.build;
  const tf = tb.fill;
  const path = "/design/shell/schedule/build";
  const screen = buildScreen(page);
  const fill = page.getByRole("button", { name: tf.action });
  const sheet = page.getByRole("dialog", { name: tf.title });
  const sun = { day: he.app.availability.weekdays.sun, date: "1.11" };
  const morning = screen.card("בוקר", sun);
  /** A shift's row on a day, by its name and hours as the sheet writes them. */
  const row = (on: { day: string; date: string }, title: string) =>
    sheet
      .getByRole("group", { name: heT("app.build.day", on), exact: true })
      .locator("div", { has: page.getByText(title, { exact: true }) })
      .last();
  const missing = sheet.getByText(before(tf.noAnswer));

  await page.goto(path);
  await expect(morning).not.toContainText("שירן");
  await fill.click();
  await expect(sheet).toContainText(
    `${heT("app.build.fill.summary", { places: 3, people: 2 })} ${heT("app.build.fill.leftOpen", { count: 12 })}`,
  );
  await expect(row(sun, "בוקר · 09:00–16:00")).toContainText(
    heT("app.build.fill.adds", { names: "שירן אלון" }),
  );
  const evening = row(sun, "ערב · 16:00–23:30");
  await expect(evening).toContainText(
    heT("app.build.fill.stillOpen", { count: 1 }),
  );
  await expect(evening).toContainText(tf.why.nobodyElse);
  await expect(evening).toContainText(
    heT("app.build.fill.why.partial", { count: 2 }),
  );
  await expect(missing).toContainText(
    heT("app.build.fill.noAnswer", { names: "עומר אזולאי, שירה ביטון" }),
  );
  await expect(missing).not.toContainText("אורי");
  await expect(
    sheet.getByRole("link", {
      name: /<link>(.*)<\/link>/.exec(tf.remind)?.[1] ?? tf.remind,
    }),
  ).toHaveAttribute("href", "/design/shell/schedule/availability/team");
  await expect(sheet).toContainText(tf.note);
  // The twin has no clock to say days away are known: no line about them.
  await expect(sheet).not.toContainText(tf.away);
  // The fill checks nobody's age, and says so in every business.
  await expect(sheet).toContainText(tf.age);
  await expectCleanPage(page, path, true);

  await sheet
    .getByRole("button", { name: heT("app.build.fill.submit", { count: 3 }) })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(morning).toContainText("שירן");
  await expect(page.getByText(tb.unsaved)).toBeVisible();
  const toast = page
    .getByRole("status")
    .filter({ hasText: heT("app.build.fill.done", { count: 3 }) });
  const undo = toast.getByRole("button", { name: tf.undoFull, exact: true });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(
    page.getByRole("status").filter({ hasText: tf.undone }),
  ).toBeVisible();
  await expect(morning).not.toContainText("שירן");
  await expect(fill).toBeFocused();

  // Shiran away on Sunday: the fill leaves Sunday's morning open for her.
  await page.goto(`${path}?away=1`);
  await fill.click();
  await expect(sheet).toContainText(
    heT("app.build.fill.summary", { places: 2, people: 2 }),
  );
  await expect(row(sun, "בוקר · 09:00–16:00")).toContainText(
    heT("app.build.fill.why.blockedOne", {
      name: "שירן אלון",
      rule: tf.rule.away,
    }),
  );
  await expect(sheet).toContainText(tf.away);
  await expectCleanPage(page, `${path}?away=1`, true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  // The shop's next week, saved as a draft: its own sheet, clean too.
  const shop = "/design/shell/schedule/build/running?week=next&state=draft";
  await page.goto(shop);
  await fill.click();
  await expect(sheet).toContainText(
    heT("app.build.fill.summary", { places: 8, people: 2 }),
  );
  await expect(missing).toContainText(
    heT("app.build.fill.noAnswer", { names: "איתי מזרחי, רוני שלום" }),
  );
  await expectCleanPage(page, shop, true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(fill).toBeFocused();
});

// Filling from availability, part 5, on the restaurant's twin at every size.
// The sheet ends with "לפי אנשים": each one who answered, fewest shifts
// first, their shifts and hours after the fill and how many the fill gave
// (Shiran 3, 21.5 hours, 2 of them the fill's). &hours=7: the restaurant's
// week's hours for the fill (`fillWeekHours`) are 7, which the rules say;
// everyone who covers an open place has more already, so the fill places
// nobody, names each of them as over 7 hours, and "לפי אנשים" shows each
// one's week as the manager left it. Clean with the sheet open.
test("the builder's demo: the fill's people, and the week's hours as the business sets them", async ({
  page,
}) => {
  const tf = he.app.build.fill;
  const path = "/design/shell/schedule/build";
  const fill = page.getByRole("button", { name: tf.action });
  const sheet = page.getByRole("dialog", { name: tf.title });
  const people = sheet.getByRole("region", { name: tf.peopleTitle });
  /** Someone's row in "לפי אנשים", by their name. */
  const person = (name: string) =>
    people
      .locator("div", { has: page.getByText(name, { exact: true }) })
      .last();
  const line = (shifts: number, hours: number, added: number) =>
    heT.markup("app.build.fill.person", {
      shifts,
      hours,
      added,
      ltr: (chunks) => chunks,
    });
  /**
   * Someone's row says its name and their line, and nothing more: a row
   * the fill gave nothing to has no "· # מהמילוי" after its hours.
   */
  const says = (name: string, shifts: number, hours: number, added: number) =>
    expect(person(name)).toHaveText(`${name}${line(shifts, hours, added)}`);
  /** A shift's row on Sunday 1.11 or Saturday 7.11, as the sheet writes it. */
  const row = (on: { day: string; date: string }, title: string) =>
    sheet
      .getByRole("group", { name: heT("app.build.day", on), exact: true })
      .locator("div", { has: page.getByText(title, { exact: true }) })
      .last();
  const sun = { day: he.app.availability.weekdays.sun, date: "1.11" };
  const thu = { day: he.app.availability.weekdays.thu, date: "5.11" };
  const sat = { day: he.app.availability.weekdays.sat, date: "7.11" };
  /** Who a rule stopped, as the sheet writes it: hours held left to right. */
  const over = (name: string, hours: number) =>
    heT("app.build.fill.why.blocked", {
      people: heT("app.build.fill.why.blockedOne", {
        name,
        rule: heT.markup("app.build.fill.rule.hours", {
          hours,
          ltr: (chunks) => `⁦${chunks}⁩`,
        }),
      }),
    });
  const ORDER = /שירן אלון.*יואב לוי.*מאיה פרץ.*איתי מזרחי.*נועה כהן/;
  const SEVEN = /שירן אלון.*יואב לוי.*מאיה פרץ.*נועה כהן.*איתי מזרחי/;

  await page.goto(path);
  await fill.click();
  await expect(people).toBeVisible();
  await expect(people).toContainText(ORDER);
  await says("שירן אלון", 3, 21.5, 2);
  await says("יואב לוי", 4, 29, 0);
  // Maya answered with no hours, and the manager put her on five shifts.
  await says("מאיה פרץ", 5, 36, 0);
  await says("איתי מזרחי", 6, 42, 0);
  await says("נועה כהן", 6, 40, 1);
  // Never anyone who sent nothing: not Omer, not Uri, the owner.
  await expect(people).not.toContainText("עומר");
  await expect(people).not.toContainText("אורי");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  await page.goto(`${path}?hours=7`);
  await fill.click();
  await expect(sheet).toContainText(
    heT.markup("app.build.fill.rules", {
      days: 6,
      hours: 7,
      rest: 8,
      ltr: (chunks) => chunks,
    }),
  );
  // Nobody to place: the line says each shift says why, with no button.
  await expect(sheet).toContainText(tf.nothing.none);
  await expect(sheet).not.toContainText(tf.note);
  await expect(row(sun, "בוקר · 09:00–16:00")).toContainText(
    over("שירן אלון", 7),
  );
  await expect(row(thu, "ערב · 16:00–23:30")).toContainText(
    over("שירן אלון", 7),
  );
  await expect(row(sat, "מוצ״ש · 19:30–00:00")).toContainText(
    over("נועה כהן", 7),
  );
  await expect(people).toContainText(SEVEN);
  // Each one's week as the manager left it, nothing from the fill.
  await says("שירן אלון", 1, 7, 0);
  await says("יואב לוי", 4, 29, 0);
  await says("מאיה פרץ", 5, 36, 0);
  await says("נועה כהן", 5, 35.5, 0);
  await says("איתי מזרחי", 6, 42, 0);
  await expectCleanPage(page, `${path}?hours=7`, true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(fill).toBeFocused();
});

// After a fill on the restaurant's twin, a change by hand (Uri onto Sunday's
// morning) takes the fill's "ביטול" away, toast and all, at once, since it
// would take that change too; the fill and the change both stay. With the
// screen unsaved and 12 places still open, the fill's sheet leads to the
// team's availability: that way out asks first, as every one does, with the
// fill's sheet out of the way meanwhile, never two sheets at once. "חזרה
// לסידור" brings the fill's sheet back; "יציאה בלי לשמור" goes there with
// neither sheet open. Back on the builder (Next keeps it, hidden), the week
// is as it was read: what was let go is gone, nothing is unsaved, and no
// "ביטול" brings it back.
test("the builder's demo: an edit after a fill takes its undo, and the fill's link asks with its sheet away", async ({
  page,
}) => {
  const tb = he.app.build;
  const tf = tb.fill;
  const screen = buildScreen(page);
  const fill = page.getByRole("button", { name: tf.action });
  const sheet = page.getByRole("dialog", { name: tf.title });
  const leave = page.getByRole("dialog", { name: tb.leave.title });
  const remind = sheet.getByRole("link", {
    name: /<link>(.*)<\/link>/.exec(tf.remind)?.[1] ?? tf.remind,
  });
  const toast = page
    .getByRole("status")
    .filter({ hasText: heT("app.build.fill.done", { count: 3 }) });

  await page.goto("/design/shell/schedule/build");
  await fill.click();
  await sheet
    .getByRole("button", { name: heT("app.build.fill.submit", { count: 3 }) })
    .click();
  await expect(sheet).toHaveCount(0);
  await expect(toast).toBeVisible();
  const morning = screen.card("בוקר");
  await morning.click();
  await screen.addButton("אורי בן דוד").click();
  // Gone with the change (its words leave half a second after it), well
  // inside the 10 seconds it would stay otherwise, the shift's sheet still
  // open: the toast is a live region, which the sheet leaves to be read.
  await expect(toast).toHaveCount(0, { timeout: 1_500 });
  await screen.closeSheet();
  await expect(toast).toHaveCount(0);
  // The fill and the change both stay.
  await expect(morning).toContainText("שירן");
  await expect(morning).toContainText("אורי");
  await expect(page.getByText(tb.unsaved)).toBeVisible();

  await fill.click();
  await remind.click();
  await expect(leave).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await leave.getByRole("button", { name: tb.leave.stay }).click();
  await expect(leave).toHaveCount(0);
  await expect(sheet).toBeVisible();

  await remind.click();
  await expect(leave).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await leave.getByRole("button", { name: tb.leave.discard }).click();
  await expect(page).toHaveURL(
    /\/design\/shell\/schedule\/availability\/team$/,
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/design\/shell\/schedule\/build$/);
  await expect(page.locator("[data-builder-status]")).toHaveText(tb.draft);
  await expect(morning).not.toContainText("שירן");
  await expect(morning).not.toContainText("אורי");
  await expect(page.getByText(tb.unsaved)).toHaveCount(0);
  await expect(page.getByRole("button", { name: tf.undoFull })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// With nothing unsaved (the twin's draft as drawn), the fill's link to the
// team's availability goes there at once. Back on the builder (Next keeps
// it, hidden), the fill's sheet is closed: nobody pressed it open.
test("the builder's demo: back from the fill's link, its sheet is closed", async ({
  page,
}) => {
  const tf = he.app.build.fill;
  const fill = page.getByRole("button", { name: tf.action });
  const sheet = page.getByRole("dialog", { name: tf.title });

  await page.goto("/design/shell/schedule/build");
  await fill.click();
  await sheet
    .getByRole("link", {
      name: /<link>(.*)<\/link>/.exec(tf.remind)?.[1] ?? tf.remind,
    })
    .click();
  await expect(page).toHaveURL(
    /\/design\/shell\/schedule\/availability\/team$/,
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/design\/shell\/schedule\/build$/);
  await expect(fill).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// The demo door per site (P9): the demo's site offers it from sign-in; the
// site of real businesses (DEMO_DOOR=off, the twin's ?door=off) has the
// same screen with no way to it and nothing in its place.
test("sign-in offers the demo only where the demo door is open", async ({
  page,
}) => {
  const t = he.auth.signIn;
  const main = page.getByRole("main");
  await page.goto("/design/screens/sign-in");
  await expect(main.getByRole("link", { name: t.demo })).toBeVisible();

  await page.goto("/design/screens/sign-in?door=off");
  await expect(main.getByRole("button", { name: t.send })).toBeVisible();
  await expect(main.getByLabel(t.phoneLabel)).toBeVisible();
  await expect(main.getByRole("link", { name: t.demo })).toHaveCount(0);
});

// The "אני לא רובוט" check (P9b) as Cloudflare draws it, on the sign-in
// twin: its test key that always passes settles with a token, and the one
// that always asks shows the tick's line and Cloudflare's box. Nothing is
// pressed inside Cloudflare's frame, and axe leaves it out. It runs
// Cloudflare's real script, where every other test has the e2e's stand-in
// (e2e/test.ts), and waits on the box's `data-captcha`, never on
// `networkidle`.
test.describe(() => {
  test.use({ turnstile: "cloudflare" });

  test("the check's live twin draws Cloudflare's own widget", async ({
    page,
  }) => {
    await page.goto("/design/screens/sign-in?captcha=live");
    await expect(page.locator('[data-captcha="ready"]')).toHaveCount(1, {
      timeout: 20_000,
    });
    // Cloudflare's own widget gave the token, not the stand-in.
    await expect(page.locator(STAND_IN_WIDGET)).toHaveCount(0);

    await page.goto("/design/screens/sign-in?captcha=ask");
    await expect(page.getByText(he.ui.captcha.tap)).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(CAPTCHA_FRAME)).toBeVisible();
    await expect(page.locator(STAND_IN_WIDGET)).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page })
      .exclude(CAPTCHA_FRAME)
      .analyze();
    expect(
      violations.flatMap((v) =>
        v.nodes.map(
          (n) => `${v.id}: ${n.target.join(" ")} ${n.failureSummary}`,
        ),
      ),
    ).toEqual([]);
  });
});

// The gallery's check: its stand-in in each state, picked above it.
test("the gallery's check draws each of its states", async ({ page }) => {
  const d = he.design;
  const w = he.ui.captcha;
  await page.goto("/design");
  const section = page.locator("section").filter({
    has: page.getByRole("heading", { name: d.captcha, exact: true }),
  });
  // Five states in a menu: a row of five segments spilled its words at 390.
  const pick = async (state: keyof typeof d.captchaStates) => {
    await section
      .getByRole("button", { name: d.captchaStateMenu.split("{state}")[0] })
      .click();
    await page
      .getByRole("menuitemradio", { name: d.captchaStates[state], exact: true })
      .click();
    await expect(
      section.getByRole("button", {
        name: d.captchaStateMenu.replace("{state}", d.captchaStates[state]),
      }),
    ).toBeVisible();
  };
  // Every word of the section inside its own control, at every width.
  const spilled = () =>
    section
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons
          .filter((button) => button.scrollWidth > button.clientWidth + 1)
          .map((button) => button.textContent),
      );
  expect(await spilled()).toEqual([]);
  for (const [state, line] of [
    ["waiting", w.waiting],
    ["tap", w.tap],
    ["failed", w.failed],
    ["unavailable", w.unavailable],
  ] as const) {
    await pick(state);
    await expect(section.getByText(line)).toBeVisible();
  }
  await pick("failed");
  await expect(section.getByRole("button", { name: w.retry })).toBeVisible();
  expect(await spilled()).toEqual([]);
  await pick("ready");
  for (const line of [w.waiting, w.tap, w.failed, w.unavailable]) {
    await expect(section.getByText(line)).toHaveCount(0);
  }
});

// The way back waits while it is being reached (accessibility, part 1): the
// gallery's toast with "ביטול" takes the focus, and waits for the keyboard
// with no limit and, after a tap (a finger, or a phone's screen reader),
// until a press elsewhere; then it counts down. A toast said from inside an
// open sheet is heard: Radix hides what is outside the sheet, live regions
// aside.
test("the gallery's toast with its undo waits while its undo has the focus, and is heard over a sheet", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  const d = he.design;
  await page.goto("/design");

  await page.getByRole("button", { name: d.sheetOpen, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: d.sheetTitle });
  await sheet.getByRole("button", { name: d.sheetToast, exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: d.sheetToastText }),
  ).toBeVisible();
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  const show = page.getByRole("button", { name: d.toastUndoShow, exact: true });
  const toast = page.getByRole("status").filter({ hasText: d.toastUndoText });
  const undo = toast.getByRole("button", { name: he.app.manage.undo });
  if (testInfo.project.name === "phone") {
    await show.tap();
    await expect(undo).toBeFocused();
    await page.waitForTimeout(9_000);
    await expect(toast).toBeVisible();
    // A press anywhere else, and it counts its eight seconds.
    await page
      .getByRole("heading", { level: 2, name: d.floating, exact: true })
      .tap();
    await expect(toast).toBeHidden({ timeout: 12_000 });
  } else {
    await show.focus();
    await page.keyboard.press("Enter");
    await expect(undo).toBeFocused();
    await expect(undo).toHaveAccessibleDescription(d.toastUndoText);
    await page.waitForTimeout(9_000);
    await expect(toast).toBeVisible();
    // The keyboard moves on, and it counts its eight seconds.
    await page.keyboard.press("Tab");
    await expect(toast).toBeHidden({ timeout: 12_000 });
  }

  // Taken, the way back says so, and the focus goes back to what showed it.
  await show.focus();
  await page.keyboard.press("Enter");
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: d.toastUndoBack }),
  ).toBeVisible();
  await expect(show).toBeFocused();
});

// A quiet focus (a tap, a phone's screen reader) waits at most a minute.
test("the gallery's toast stops waiting for a tap's focus after a minute", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "A tap needs a touch screen.");
  const d = he.design;
  await page.clock.install();
  await page.goto("/design");
  await page.getByRole("button", { name: d.toastUndoShow, exact: true }).tap();
  const toast = page.getByRole("status").filter({ hasText: d.toastUndoText });
  await expect(
    toast.getByRole("button", { name: he.app.manage.undo }),
  ).toBeFocused();
  await page.clock.fastForward(61_000);
  await expect(toast).toBeHidden({ timeout: 15_000 });
});

// The gallery's quiet toast: the line under its button takes the focus and
// says it, so the toast's words come in with its region off. A plain toast
// shown right after has words of its own, which come in polite and are
// said: with the same words as the one before, nothing would change to say.
test("the gallery's quiet toast only shows, and a plain one right after it is said", async ({
  page,
}) => {
  const d = he.design;
  const toast = (words: string) =>
    page.getByRole("status").filter({ hasText: words });
  await page.goto("/design");
  const cameIn = await noteStatusWords(page);

  await page
    .getByRole("button", { name: d.toastQuietShow, exact: true })
    .click();
  await expect(page.getByText(d.toastQuietLine, { exact: true })).toBeFocused();
  await expect(toast(d.toastQuietText)).toBeVisible();
  await page.getByRole("button", { name: d.toastShow, exact: true }).click();
  await expect(toast(d.toastText)).toBeVisible();
  const words = await cameIn();
  expect(words).toContainEqual({ live: "off", words: d.toastQuietText });
  expect(words).not.toContainEqual({ live: "polite", words: d.toastQuietText });
  expect(words).toContainEqual({ live: "polite", words: d.toastText });
});

// The gallery's "show the rest" press (`@ui/show-rest`, the heavy pages, a
// follow-up): each demo draws its first person and two behind its press.
// Enter draws them, and the focus goes to the first it drew, in view; the
// other demo keeps its own window. The busy one says it is busy and keeps
// the focus through Enter (the press's guard is the unit test's). In
// English, its words are the team's own. A reload starts closed.
test("the gallery's show-the-rest press draws the rest and gives the focus to the first it drew", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`page: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  await page.goto("/design");
  const section = page.locator("section").filter({
    has: page.getByRole("heading", { name: he.design.showRest, exact: true }),
  });
  const press = (demo: string) =>
    section.locator(`[data-gallery-more="${demo}"]`);
  const people = (demo: string) =>
    section.locator(`[data-gallery-person^="${demo}-"]`);
  const closed = async () => {
    for (const demo of ["inside", "under"]) {
      await expect(press(demo)).toHaveText(
        heT("app.team.members.showRest", { count: 2 }),
      );
      await expect(people(demo)).toHaveCount(1);
    }
  };
  await closed();
  const box = await press("inside").boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

  // The keyboard: the press goes, the two are drawn, and the focus is on
  // the first of them, in view.
  await press("inside").focus();
  await page.keyboard.press("Enter");
  await expect(press("inside")).toHaveCount(0);
  await expect(people("inside")).toHaveCount(3);
  const first = section.locator('[data-gallery-person="inside-person2"]');
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport();
  // The other demo keeps its own window.
  await expect(people("under")).toHaveCount(1);
  await expect(press("under")).toBeVisible();

  // A click.
  await press("under").click();
  await expect(press("under")).toHaveCount(0);
  await expect(people("under")).toHaveCount(3);

  // Busy: focusable, said busy, dimmed, never disabled; Enter leaves the
  // focus on it, busy, with the same words.
  const busy = press("busy");
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(busy).toHaveAttribute("aria-disabled", "true");
  await expect(busy).not.toHaveAttribute("disabled");
  await busy.focus();
  await expect(busy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(busy).toBeFocused();
  await expect(busy).toHaveText(heT("app.team.members.showRest", { count: 2 }));

  // In English: the team's own words. The gallery keeps its windows across
  // the switch, so the busy press, always drawn, is the one read, in the
  // section now titled in English.
  await page
    .getByRole("button", { name: he.design.languages.en, exact: true })
    .click();
  const english = page.locator("section").filter({
    has: page.getByRole("heading", { name: en.design.showRest, exact: true }),
  });
  await expect(english).toBeVisible();
  await expect(english.locator('[data-gallery-person^="inside-"]')).toHaveCount(
    3,
  );
  await expect(english.locator('[data-gallery-more="busy"]')).toHaveText(
    enT("app.team.members.showRest", { count: 2 }),
  );

  // A reload starts closed, in Hebrew.
  await page.reload();
  await closed();
  expect(errors).toEqual([]);
});

// The gallery's undo row: "ביטול" takes the place of the row removed, with
// the focus, said by that focus (not again by the page's announcer), and its
// hold waits while the keyboard is on it. Undone, the row's own button has
// the focus again; let go, the row is gone for good and the focus is where
// the keyboard went. Enter held down on the remove removes and no more:
// "ביטול", in its place with the focus, takes no key repeating.
test("the gallery's undo row takes the focus, waits while it has it, and gives it back", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const d = he.design;
  await page.goto("/design");
  const section = page.locator("section").filter({
    has: page.getByRole("heading", { name: d.undoRow, exact: true }),
  });
  const remove = section.getByRole("button", {
    name: heT("design.undoRowRemove", { name: d.undoRowFirst }),
  });
  const removed = heT("design.undoRowRemoved", { name: d.undoRowFirst });
  const row = section.getByRole("status").filter({ hasText: removed });
  const undo = row.getByRole("button", { name: he.ui.undoRow.undo });

  await remove.focus();
  await page.keyboard.down("Enter");
  await expect(undo).toBeFocused();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.waitForTimeout(500);
  await expect(row).toBeVisible();
  await expect(remove).toHaveCount(0);
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleName(undoNamed(removed));
  await expect(page.locator('[data-announcer="polite"]')).not.toContainText(
    removed,
  );
  // Appeared: its role's own status, so a change of its words is heard and
  // a sheet opened over it hides it (Radix spares an aria-live of its own).
  await expect(row).not.toHaveAttribute("aria-live");
  await page.waitForTimeout(9_000);
  await expect(row).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(row).toHaveCount(0);
  await expect(remove).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(undo).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(row).toHaveCount(0, { timeout: 12_000 });
  await expect(remove).toHaveCount(0);
  expect(
    await page.evaluate(() => document.activeElement !== document.body),
  ).toBe(true);
  await section
    .getByRole("button", { name: d.undoRowReset, exact: true })
    .click();
  await expect(remove).toBeVisible();
});

// Two removals in a row (the second review): the other row removed while
// the first's "ביטול" is up is a row of its own, which takes the focus
// again, is said by it, and holds the second for as long as the keyboard
// is on it; undone, the second row is back with its button focused and the
// first stays gone. "החזרת השורות" then keeps the focus, dimmed.
test("the gallery's undo row starts again for a second removal while the first is up", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const d = he.design;
  await page.goto("/design");
  const section = page.locator("section").filter({
    has: page.getByRole("heading", { name: d.undoRow, exact: true }),
  });
  const removeFirst = section.getByRole("button", {
    name: heT("design.undoRowRemove", { name: d.undoRowFirst }),
  });
  const removeSecond = section.getByRole("button", {
    name: heT("design.undoRowRemove", { name: d.undoRowSecond }),
  });
  const removedFirst = heT("design.undoRowRemoved", { name: d.undoRowFirst });
  const removedSecond = heT("design.undoRowRemoved", {
    name: d.undoRowSecond,
  });
  const undo = section
    .getByRole("status")
    .getByRole("button", { name: he.ui.undoRow.undo });
  const secondRow = section
    .getByRole("status")
    .filter({ hasText: removedSecond });
  const reset = section.getByRole("button", {
    name: d.undoRowReset,
    exact: true,
  });

  await removeFirst.focus();
  await page.keyboard.press("Enter");
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleName(undoNamed(removedFirst));

  // Back to the other row's remove, pressed with the first's undo still up.
  await page.keyboard.press("Shift+Tab");
  await expect(removeSecond).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(undo).toHaveCount(1);
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleName(undoNamed(removedSecond));
  await expect(page.locator('[data-announcer="polite"]')).not.toContainText(
    removedSecond,
  );
  // Its own wait: past the eight seconds, still there while it has the focus.
  await page.waitForTimeout(9_000);
  await expect(secondRow).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(secondRow).toHaveCount(0);
  await expect(removeSecond).toBeFocused();
  await expect(removeFirst).toHaveCount(0);

  // Both back: the button keeps the focus, dimmed, with nothing to bring back.
  await reset.focus();
  await page.keyboard.press("Enter");
  await expect(removeFirst).toBeVisible();
  await expect(reset).toBeFocused();
  await expect(reset).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await expect(reset).toBeFocused();
});

// The gallery's code boxes: a wrong code marks them invalid, in the danger
// colour, and an answer that isn't a refusal (a new code) takes the mark
// away, as on the code step of sign-in (accessibility, part 2).
test("the gallery's code boxes lose a wrong code's mark with a new code", async ({
  page,
}) => {
  const d = he.design;
  await page.goto("/design");
  const field = page.getByRole("textbox", { name: d.codeSlots, exact: true });
  const boxes = page.locator("[data-status]").filter({ has: field });
  await page.getByRole("button", { name: d.codeWrong, exact: true }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(boxes).toHaveAttribute("data-status", "error");

  await page.getByRole("button", { name: d.codeNew, exact: true }).click();
  await expect(boxes).toHaveAttribute("data-status", "idle");
  await expect(field).not.toHaveAttribute("aria-invalid");
  await expect(field).not.toHaveAttribute("aria-busy");
});

// A code too short is the screen's to mark (`invalid`), apart from the
// drain: the digits stay, nothing is red, and the field is invalid with its
// why, first in its description (accessibility, part 2).
test("the gallery's code boxes mark a short code invalid and keep its digits", async ({
  page,
}) => {
  const d = he.design;
  await page.goto("/design");
  const field = page.getByRole("textbox", { name: d.codeSlots, exact: true });
  const boxes = page.locator("[data-status]").filter({ has: field });
  const posted = page.locator('input[type="hidden"][name="gallery-code"]');
  await field.focus();
  await page.keyboard.type("123");
  await expect(posted).toHaveValue("123");

  await page.getByRole("button", { name: d.codeShort, exact: true }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(boxes).toHaveAttribute("data-status", "idle");
  await expect(posted).toHaveValue("123");
  await expect(field).toHaveAccessibleDescription(
    new RegExp(`^${he.auth.signIn.errors.invalidCode.replace(".", "\\.")}`),
  );

  await page.getByRole("button", { name: d.codeNew, exact: true }).click();
  await expect(boxes).toHaveAttribute("data-status", "idle");
  await expect(field).not.toHaveAttribute("aria-invalid");
  await expect(posted).toHaveValue("123");
});

// The gallery's stepper says its new number, and at its end keeps the focus
// on its dimmed button, which changes nothing; the announcer's own entry
// says its line.
test("the gallery's stepper says its new number and keeps the focus at its ends", async ({
  page,
}) => {
  const d = he.design;
  await page.goto("/design");
  const field = page.locator("#gallery-row-needed");
  await expect(field).toHaveValue("3");
  const fewer = field
    .locator("..")
    .getByRole("button", { name: d.fewer, exact: true });
  const said = page.locator('[data-announcer="polite"] p');
  await fewer.focus();
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("2");
  await expect(said.filter({ hasText: /^2$/ })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("1");
  await expect(said.filter({ hasText: /^1$/ })).toHaveCount(1);
  await expect(fewer).toHaveAttribute("aria-disabled", "true");
  await expect(fewer).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("1");
  await expect(fewer).toBeFocused();

  await page.getByRole("button", { name: d.announcerSay, exact: true }).click();
  await expect(page.locator('[data-announcer="polite"]')).toContainText(
    d.announcerLine,
  );
});

// The person demo's undos (the sweep's high finding): "ביטול" takes the
// place and the focus of what was pressed (the removal, the line's delete),
// or a role change's sheet closes onto it; each waits while it has the
// keyboard, and gives the focus back to what it brought back. On a phone, a
// tap's focus waits too, until a press elsewhere; written, the card that
// says what came off her has the focus.
test("the person demo's undos take the focus, wait while they have it, and give it back", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const tt = he.app.team;
  const tc = tt.changes;
  const undoWord = he.ui.undoRow.undo;
  const main = page.getByRole("main");
  const noa = "נועה כהן";
  await page.goto("/design/shell/team/noa");

  // Off the team, held.
  const remove = main.getByRole("button", { name: tc.remove });
  const removed = heT("app.team.changes.removed", { name: noa, form: "f" });
  const removal = main.getByRole("status").filter({ hasText: removed });
  const undoRemoval = removal.getByRole("button", { name: undoWord });
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(undoRemoval).toBeFocused();
  await expect(undoRemoval).toHaveAccessibleName(undoNamed(removed));
  await page.waitForTimeout(9_000);
  await expect(undoRemoval).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(remove).toBeFocused();

  // Made an owner, held: the sheet closes onto its undo.
  const role = main.getByRole("button", { name: new RegExp(`^${tc.role}`) });
  await role.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog");
  await sheet.locator('input[name="member-role"][value="owner"]').check();
  await sheet.getByRole("button", { name: tc.roleSubmit }).press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const roleUndo = main
    .getByRole("status")
    .filter({
      hasText: heT("app.team.changes.roleChanged", {
        name: noa,
        role: tt.roles.owner,
      }),
    })
    .getByRole("button", { name: undoWord });
  await expect(roleUndo).toBeFocused();
  await expect(role).toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(9_000);
  await expect(roleUndo).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(role).toBeFocused();
  await expect(role).toContainText(tt.roles.worker);

  // Her line deleted, held: its undo under the name.
  const clear = main.getByRole("button", { name: tt.person.clearBio });
  const bioUndo = main
    .getByRole("status")
    .filter({ hasText: heT("app.team.person.bioCleared", { name: noa }) })
    .getByRole("button", { name: undoWord });
  await clear.focus();
  await page.keyboard.press("Enter");
  await expect(bioUndo).toBeFocused();
  await page.waitForTimeout(9_000);
  await expect(bioUndo).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(clear).toBeFocused();

  if (testInfo.project.name !== "phone") return;
  // A tap's focus waits too; a press elsewhere lets it go, and the written
  // removal's card takes the focus.
  await page.goto("/design/shell/team/noa");
  await remove.tap();
  await expect(undoRemoval).toBeFocused();
  await page.waitForTimeout(9_000);
  await expect(undoRemoval).toBeVisible();
  await main.getByRole("heading", { level: 1 }).tap();
  const done = main.getByRole("heading", {
    name: heT("app.team.changes.removedTitle", { name: noa }),
  });
  await expect(done).toBeVisible({ timeout: 20_000 });
  await expect(done).toBeFocused();
});

// The team on the twin, drawn in the browser from one compact copy (the
// heavy pages, step 4): the document's flight carries the people as that
// copy, Noa's row among them, and none of the trees of the lists' rows or
// the table's, whose class strings went with them.
test("the team demo sends its people as one copy, not as their rows", async ({
  page,
}) => {
  const response = await page.goto("/design/shell/team");
  const flight = flightOf((await response?.text()) ?? "");
  expect(flight).toContain('["noa","נועה כהן","+972541234560",3,0]');
  expect(flight).not.toContain("px-5 py-3 border-line border-t");
  expect(flight).not.toContain("person-row-link");
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.team.title }),
  ).toBeVisible();
});

// The team on the twin with 48 members and 42 open and expired invites
// (`?state=many`, the heavy pages, step 4): each list draws its first 40
// and a press under its card says how many more; the table windows its
// invites and its members alike, each press the row after its group's last,
// and draws the two waiting for a link whole. Each press is 44 px tall at
// least. Focused and pressed with Enter, it draws the rest from what the
// page holds, with no request, and the first row it drew has the focus, in
// view where the press was; a mouse press draws the rest too, Ron's expired
// invite among them, as the expired come last. Each shape keeps its own
// windows: the presses on a phone or a tablet leave the table its width
// hides at 40 and 40, and the table's on a desktop the lists it hides. A
// fresh load starts again at 40, and a row of the crowd opens their page.
// Drawn in the browser as on the server: no error at all.
test("the team demo draws 40 of a long list, and the rest at one press", async ({
  page,
}, testInfo) => {
  const tt = he.app.team;
  const pathname = "/design/shell/team";
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`page: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  const main = page.getByRole("main");
  const membersRest = (count: number) =>
    heT("app.team.members.showRest", { count });
  const invitesRest = (count: number) =>
    heT("app.team.invites.showRest", { count });
  // Every shape is in the page at every width, the ones the width hides too
  // (`display: none`): a CSS locator counts those, as `getByRole` doesn't.
  // A list's press is its section's own child, under the card; the table's
  // is in a cell of its own row.
  const listMore = (which: "invites" | "members") =>
    main.locator(`section > [data-team-more="${which}"]`);
  const tableMore = (which: "invites" | "members") =>
    main.locator(`table [data-team-more="${which}"]`);
  const inviteRows = main
    .getByRole("list", { name: tt.invites.title })
    .locator("li[data-team-row]");
  const memberRows = main
    .getByRole("list", { name: tt.members.title })
    .locator("li[data-team-row]");
  const tableRows = main
    .getByRole("table", { name: tt.everyone })
    .locator("tbody tr");
  const desktop = testInfo.project.name === "desktop";
  const tall = async (press: Locator, which: string) => {
    const box = await press.boundingBox();
    expect(box?.height ?? 0, which).toBeGreaterThanOrEqual(44);
  };
  /** The table a phone or a tablet hides: still 40 and 40, and its presses. */
  const tableKeepsItsWindows = async () => {
    await expect(main.locator("table tbody th[data-team-row]")).toHaveCount(80);
    await expect(tableMore("invites")).toHaveCount(1);
    await expect(tableMore("members")).toHaveCount(1);
  };
  /** The lists a desktop hides: still 40 and 40, and their presses. */
  const listsKeepTheirWindows = async () => {
    await expect(main.locator("ul li[data-team-row]")).toHaveCount(80);
    await expect(listMore("invites")).toHaveCount(1);
    await expect(listMore("members")).toHaveCount(1);
  };
  /** The first windows of the shape this width shows, as a fresh load draws them. */
  const firstWindows = async () => {
    await expect(
      main.getByRole("heading", { level: 1, name: tt.title }),
    ).toBeVisible();
    if (desktop) {
      // The two waiting for a link, 40 invites and their press, then 40
      // members and theirs.
      await expect(tableRows).toHaveCount(2 + 40 + 1 + 40 + 1);
      for (const at of [0, 1]) {
        await expect(
          tableRows.nth(at).locator("[data-pending-create]"),
        ).toHaveCount(1);
        await expect(tableRows.nth(at).locator("[data-team-row]")).toHaveCount(
          0,
        );
      }
      await expect(tableRows.nth(42).locator("[data-team-more]")).toHaveText(
        invitesRest(2),
      );
      await expect(tableRows.nth(83).locator("[data-team-more]")).toHaveText(
        membersRest(8),
      );
    } else {
      await expect(inviteRows).toHaveCount(40);
      await expect(memberRows).toHaveCount(40);
      await expect(listMore("invites")).toHaveText(invitesRest(2));
      await expect(listMore("members")).toHaveText(membersRest(8));
    }
  };

  await page.goto(`${pathname}?state=many`);
  await page.waitForLoadState("networkidle");
  await firstWindows();

  // From here on, nothing goes to the page's address: no document, no page
  // read again and no action (a prefetch of a link, which reads nothing it
  // shows, aside).
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname !== pathname) return;
    const headers = request.headers();
    if (
      headers["next-router-prefetch"] !== undefined ||
      headers["next-router-segment-prefetch"] !== undefined
    ) {
      return;
    }
    if (
      request.resourceType() === "document" ||
      headers.rsc === "1" ||
      headers["next-action"] !== undefined
    ) {
      asked.push(`${request.method()} ${url.search}`);
    }
  });

  if (desktop) {
    const invitesPress = tableMore("invites");
    const membersPress = tableMore("members");
    await tall(invitesPress, "invites");
    await tall(membersPress, "members");
    // The invites' press, after the 40th invite: Enter draws Ron's and the
    // last open one, and the 41st invite's row header has the focus.
    await invitesPress.focus();
    await expect(invitesPress).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(invitesPress).toHaveCount(0);
    await expect(tableRows).toHaveCount(2 + 42 + 40 + 1);
    const invite = tableRows.nth(42).locator('th[scope="row"]');
    await expect(invite).toBeFocused();
    await expect(invite).toBeInViewport();
    await expect(
      tableRows.filter({ hasText: "רון שפירא" }).getByText(tt.state.expired),
    ).toBeVisible();
    // The members' press, after the 40th member: the other 8.
    await membersPress.focus();
    await page.keyboard.press("Enter");
    await expect(membersPress).toHaveCount(0);
    await expect(tableRows).toHaveCount(2 + 42 + 48);
    const member = tableRows.nth(2 + 42 + 40).locator('th[scope="row"]');
    await expect(member).toBeFocused();
    await expect(member).toBeInViewport();
    await listsKeepTheirWindows();
  } else {
    await tall(listMore("invites"), "invites");
    await tall(listMore("members"), "members");
    // The members' press, under 40 of them: focused, then Enter draws the
    // other 8, and the 41st member has the focus.
    await listMore("members").focus();
    await expect(listMore("members")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(listMore("members")).toHaveCount(0);
    await expect(memberRows).toHaveCount(48);
    await expect(memberRows.nth(40)).toBeFocused();
    await expect(memberRows.nth(40)).toBeInViewport();
    // The table this width hides keeps its windows, and so do the invites,
    // until their own press, by mouse, which leaves the table as it was.
    await tableKeepsItsWindows();
    await expect(inviteRows).toHaveCount(40);
    await listMore("invites").click();
    await expect(listMore("invites")).toHaveCount(0);
    await expect(inviteRows).toHaveCount(42);
    await expect(
      inviteRows.filter({ hasText: "רון שפירא" }).getByText(tt.state.expired),
    ).toBeVisible();
    await tableKeepsItsWindows();
  }
  // A second for a request sent later (an effect after the commit, a
  // refresh in a transition). Not `waitForLoadState("networkidle")`: the
  // document reached it at the start and stays there, so it returns at once.
  await page.waitForTimeout(1_000);
  expect(asked).toEqual([]);

  // Afresh: each window starts again at 40.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await firstWindows();

  // A row of the crowd opens their page, not the page for nobody.
  const crowd = (desktop ? tableRows : memberRows)
    .locator(`a[href^="${pathname}/crowd-"]`)
    .first();
  const href = (await crowd.getAttribute("href")) ?? "";
  expect(href).toMatch(/\/crowd-\d\d$/);
  const shown = (await crowd.textContent()) ?? "";
  await crowd.click();
  await expect(page).toHaveURL((url) => url.pathname === href);
  const title = main.getByRole("heading", { level: 1 });
  await expect(title).toBeVisible();
  const name = ((await title.textContent()) ?? "").trim();
  expect(name).not.toBe("");
  expect(shown).toContain(name);
  expect(errors).toEqual([]);
});

// A demo business takes no invites (#80): its Team screen offers none and
// says why, at every size; a real one keeps its invite and new links.
test("the team demo offers no invite in a demo business", async ({ page }) => {
  const tt = he.app.team;
  const main = page.getByRole("main");
  await page.goto("/design/shell/team");
  await expect(
    main.getByRole("link", { name: tt.inviteAction }).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    main
      .getByRole("button", { name: new RegExp(`^${tt.link.new}`) })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(main.getByText(tt.invites.closed)).toHaveCount(0);

  await page.goto("/design/shell/team?state=demo");
  await expect(
    main.getByText(tt.invites.closed).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(main.getByRole("link", { name: tt.inviteAction })).toHaveCount(
    0,
  );
  await expect(
    main.getByRole("button", { name: new RegExp(`^${tt.link.new}`) }),
  ).toHaveCount(0);
  // Nor deleting one: a demo business keeps its invites as its people.
  await expect(
    main.getByRole("button", { name: new RegExp(`^${tt.cancel.action}`) }),
  ).toHaveCount(0);
});

// Team changes on the demo (Orel, 14 November 2026): the owner deletes an
// invite and takes it back, changes Noa's role and changes it back, and takes
// her off the team, first with an undo, then for real; the page then says
// what came off her and leads back to the team. Nothing is stored.
test("the team demo deletes an invite, changes a role and takes someone off the team, each with an undo", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const tt = he.app.team;
  const tc = tt.changes;
  const undo = he.app.manage.undo;
  const main = page.getByRole("main");

  await page.goto("/design/shell/team");
  const dana = main
    .getByRole("button", {
      name: heT("app.team.cancel.label", { name: "דנה אברהם" }),
    })
    .filter({ visible: true });
  await expect(dana).toHaveCount(1);
  await dana.click();
  const deleted = main
    .getByRole("status")
    .filter({ hasText: heT("app.team.cancel.done", { name: "דנה אברהם" }) })
    .filter({ visible: true });
  await expect(deleted).toBeVisible();
  await expect(dana).toHaveCount(0);
  await deleted.getByRole("button", { name: undo }).click();
  await expect(dana).toHaveCount(1);

  await page.goto("/design/shell/team/noa");
  const role = main.getByRole("button", { name: new RegExp(`^${tc.role}`) });
  await expect(role).toContainText(tt.roles.worker);
  await role.click();
  await page
    .getByRole("dialog")
    .locator('input[name="member-role"][value="manager"]')
    .check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: tc.roleSubmit })
    .click();
  await expect(role).toContainText(tt.roles.manager);
  await main
    .getByRole("status")
    .filter({
      hasText: heT("app.team.changes.roleChanged", {
        name: "נועה כהן",
        role: tt.roles.manager,
      }),
    })
    .getByRole("button", { name: undo })
    .click();
  await expect(role).toContainText(tt.roles.worker);

  const remove = main.getByRole("button", { name: tc.remove });
  // What it does, said beforehand: three shifts ahead and two in the draft.
  await expect(
    main.getByText(heT("app.team.changes.removeShifts", { count: 5 }), {
      exact: false,
    }),
  ).toBeVisible();
  await remove.click();
  const removed = main.getByRole("status").filter({
    hasText: heT("app.team.changes.removed", { name: "נועה כהן", form: "f" }),
  });
  await expect(removed).toBeVisible();
  await expect(remove).toHaveCount(0);
  await removed.getByRole("button", { name: undo }).click();
  await expect(remove).toBeVisible();

  await remove.click();
  await expect(
    main.getByRole("heading", {
      name: heT("app.team.changes.removedTitle", { name: "נועה כהן" }),
    }),
  ).toBeVisible({ timeout: 20_000 });
  // And after, the same counts: as many now need someone.
  await expect(
    main.getByText(heT("app.team.changes.removedShifts", { count: 3 })),
  ).toBeVisible();
  await expect(
    main.getByText(heT("app.team.changes.removedDrafts", { count: 2 })),
  ).toBeVisible();
  // The swap requests it settled: hers cancelled, the one she took open again.
  await expect(
    main.getByText(heT("app.team.changes.removedSwaps", { count: 1 })),
  ).toBeVisible();
  await expect(
    main.getByText(
      heT("app.team.changes.removedReopened", { count: 1, name: "נועה כהן" }),
    ),
  ).toBeVisible();
  await expectCleanPage(page);
  await main.getByRole("link", { name: tc.backToTeam }).click();
  await expect(page).toHaveURL(/\/design\/shell\/team$/);

  // On the clock now: not yet, and their hours instead.
  await page.goto("/design/shell/team/noa?state=clocked");
  await expect(main.getByRole("button", { name: tc.remove })).toHaveCount(0);
  await expect(
    main.getByText(heT("app.team.changes.clockedIn", { name: "נועה" })),
  ).toBeVisible();
  // A manager gets nothing on an owner.
  await page.goto("/design/shell/team/uri?as=manager");
  await expect(main.getByRole("button", { name: tc.remove })).toHaveCount(0);
  await expect(
    main.getByRole("button", { name: new RegExp(`^${tc.role}`) }),
  ).toHaveCount(0);
});

// Fixing a name on the demo (ROADMAP "תיקון שם"): the owner fixes Noa's,
// shown at once in the title, with the fix back as its undo; an empty name is
// said and the field takes the focus; one the business keeps
// with a mark nobody sees is saved clean, and her own name with one is not
// offered, as it would keep no row; someone nobody named reads "בלי שם";
// whoever may not change the person gets no row, nor does someone made an
// owner while that change waits for its undo. Nothing is stored.
test("the person demo fixes a name, with the change back as its undo", async ({
  page,
}) => {
  const tt = he.app.team;
  const tc = tt.changes;
  const main = page.getByRole("main");
  const nameRow = main
    .getByRole("button")
    .filter({ has: page.getByText(tc.name, { exact: true }) });
  const heading = (name: string) =>
    main.getByRole("heading", { level: 1, name, exact: true });

  await page.goto("/design/shell/team/noa");
  await expect(nameRow).toContainText("נועה כהן");
  await nameRow.click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("heading", { name: tc.nameSheet }),
  ).toBeVisible();
  await expectCleanPage(page, "", true);
  const field = sheet.getByLabel(tt.invite.name, { exact: true });
  await field.fill(" ");
  await sheet.getByRole("button", { name: tc.nameSubmit }).click();
  // The field takes the focus, read as invalid, and the announcer says why
  // after its read (team-a11y.spec.ts), so no alert says it as well; on
  // screen, it shows under the field.
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(sheet.getByText(tt.invite.errors.name.required)).toBeVisible();
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  await field.fill("נועה  כהן-לוי");
  await sheet.getByRole("button", { name: tc.nameSubmit }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(heading("נועה כהן-לוי")).toBeVisible();
  await expect(nameRow).toContainText("נועה כהן-לוי");
  // The role row stays, in the same group.
  await expect(
    main.getByRole("button", { name: new RegExp(`^${tc.role}`) }),
  ).toBeVisible();
  await main
    .getByRole("status")
    .filter({
      hasText: heT("app.team.changes.nameChanged", { name: "נועה כהן-לוי" }),
    })
    .getByRole("button", { name: he.app.manage.undo })
    .click();
  await expect(heading("נועה כהן")).toBeVisible();
  await expect(
    page.getByText(heT("app.team.changes.nameBack", { name: "נועה כהן" })),
  ).toBeVisible();
  await expectCleanPage(page);

  // A name the business keeps with a mark nobody sees: the sheet saves it
  // clean as it opens, though it reads the same.
  await page.goto("/design/shell/team/noa?state=marked");
  await nameRow.click();
  await expect(field).toHaveValue("\u{200F}נועה כהן");
  const submit = sheet.getByRole("button", { name: tc.nameSubmit });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(heading("נועה כהן")).toBeVisible();
  await expect(
    main.getByRole("status").filter({
      hasText: heT("app.team.changes.nameChanged", { name: "נועה כהן" }),
    }),
  ).toBeVisible();

  // Her own name with that mark, and none of the business's: saving it, or
  // it written clean, would keep no row, so neither is offered.
  await page.goto("/design/shell/team/noa?state=ownMarked");
  await nameRow.click();
  await expect(field).toHaveValue("\u{200F}נועה כהן");
  await expect(submit).toBeDisabled();
  await field.fill("נועה כהן");
  await expect(submit).toBeDisabled();
  await field.fill("נועה כהן-לוי");
  await expect(submit).toBeEnabled();

  // Someone nobody named.
  await page.goto("/design/shell/team/noa?state=nameless");
  await expect(heading(tt.noName)).toBeVisible();
  await expect(nameRow).toContainText(tt.noName);

  // Never on an owner, who appears by his own name: the owner changes Uri's
  // role, not his name. Nor for a manager, nor for whoever only sees the
  // team.
  await page.goto("/design/shell/team/uri");
  await expect(heading("אורי בן דוד")).toBeVisible();
  await expect(
    main.getByRole("button", { name: new RegExp(`^${tc.role}`) }),
  ).toBeVisible();
  await expect(nameRow).toHaveCount(0);
  await page.goto("/design/shell/team/uri?as=manager");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(nameRow).toHaveCount(0);
  await page.goto("/design/shell/team/noa?as=viewer");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(nameRow).toHaveCount(0);

  // Made an owner: "תפקיד" alone as soon as the screen shows her as one,
  // and no undo of a fix just made, while the change waits for its own
  // undo, as writing it drops the business's name for her. Taken back, "שם"
  // again.
  await page.goto("/design/shell/team/noa");
  await nameRow.click();
  await field.fill("נועה כהן-לוי");
  await submit.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const fixed = main.getByRole("status").filter({
    hasText: heT("app.team.changes.nameChanged", { name: "נועה כהן-לוי" }),
  });
  await expect(fixed).toBeVisible();
  const role = main.getByRole("button", { name: new RegExp(`^${tc.role}`) });
  await role.click();
  const roleSheet = page.getByRole("dialog");
  await roleSheet.locator('input[name="member-role"][value="owner"]').check();
  await roleSheet.getByRole("button", { name: tc.roleSubmit }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(role).toContainText(tt.roles.owner);
  await expect(nameRow).toHaveCount(0);
  await expect(fixed).toHaveCount(0);
  await main
    .getByRole("status")
    .filter({
      hasText: heT("app.team.changes.roleChanged", {
        name: "נועה כהן",
        role: tt.roles.owner,
      }),
    })
    .getByRole("button", { name: he.app.manage.undo })
    .click();
  await expect(role).toContainText(tt.roles.worker);
  await expect(nameRow).toContainText("נועה כהן-לוי");
  await expect(nameRow).toBeEnabled();
});

// "השם שלי" on the profile demo: Shiran changes her own name, shown at once
// in the title; where the business keeps a name of its own for her, the row,
// the sheet and the word after saving say that one stays, and so does the
// title, even where that name is her own until she saves; an empty name is
// said as an alert and the field takes the focus; someone nobody named is
// asked for one; one saved with a mark nobody sees is saved clean; a demo
// business keeps names. Nothing is stored.
test("the profile demo changes her own name, and says where the business keeps its own", async ({
  page,
}) => {
  const m = he.app.me;
  const tt = he.app.team;
  const business = "מסעדת הדגמה";
  const main = page.getByRole("main");
  const nameRow = main.getByRole("button", {
    name: new RegExp(`^${m.name.row} `),
  });
  const heading = (name: string) =>
    main.getByRole("heading", { level: 1, name, exact: true });
  const sheet = page.getByRole("dialog", { name: m.name.row });
  const field = sheet.getByLabel(tt.invite.name, { exact: true });
  const save = sheet.getByRole("button", { name: m.name.save });

  await page.goto("/design/shell/me");
  await expect(nameRow).toContainText("שירן אלון");
  await nameRow.click();
  await expect(field).toHaveValue("שירן אלון");
  await expect(sheet).toContainText(m.name.note);
  // Nothing to save until a letter differs.
  await expect(save).toBeDisabled();
  await field.fill("שירן  אלון");
  await expect(save).toBeDisabled();
  await expectCleanPage(page, "", true);
  await field.fill(" ");
  await save.click();
  // Said as it shows, and the field takes the focus, read with it.
  await expect(sheet.getByRole("alert")).toHaveText(
    tt.invite.errors.name.required,
  );
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(
    tt.invite.errors.name.required,
  );
  await field.fill("שירן  אלון-כהן");
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(heading("שירן אלון-כהן")).toBeVisible();
  await expect(nameRow).toContainText("שירן אלון-כהן");
  await expect(
    page.getByRole("status").filter({ hasText: m.name.saved }),
  ).toBeVisible();

  // A business that keeps its own name for her.
  const kept = { business, name: "שירן א." };
  await page.goto("/design/shell/me?name=kept");
  await expect(heading("שירן א.")).toBeVisible();
  await expect(nameRow).toContainText("שירן אלון");
  await expect(nameRow).toContainText(heT("app.me.name.kept", kept));
  await nameRow.click();
  await expect(sheet).toContainText(heT("app.me.name.noteKept", kept));
  await field.fill("שירן אלון-כהן");
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: heT("app.me.name.savedKept", kept) }),
  ).toBeVisible();
  await expect(heading("שירן א.")).toBeVisible();
  await expect(nameRow).toContainText("שירן אלון-כהן");
  await expectCleanPage(page);

  // A business that keeps her own name as its own (a manager's fix she
  // later took for herself): the row says nothing more, but it is still the
  // business's, so the sheet warns, the title stays it, and so does the word.
  const same = { business, name: "שירן אלון" };
  await page.goto("/design/shell/me?name=same");
  await expect(heading("שירן אלון")).toBeVisible();
  await expect(nameRow).toContainText("שירן אלון");
  await expect(nameRow).not.toContainText(heT("app.me.name.kept", same));
  await nameRow.click();
  await expect(sheet).toContainText(heT("app.me.name.noteKept", same));
  await field.fill("שירן אלון-כהן");
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: heT("app.me.name.savedKept", same) }),
  ).toBeVisible();
  await expect(heading("שירן אלון")).toBeVisible();
  await expect(nameRow).toContainText("שירן אלון-כהן");
  await expect(nameRow).toContainText(heT("app.me.name.kept", same));

  // Someone nobody named: their number for a title, and the row asks.
  await page.goto("/design/shell/me?name=none");
  await expect(heading("050-123-4567")).toBeVisible();
  await expect(nameRow).toContainText(m.name.missing);
  await nameRow.click();
  await expect(field).toHaveValue("");
  await field.fill("שירן אלון");
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(heading("שירן אלון")).toBeVisible();

  // Her own name saved with a mark nobody sees: the sheet saves it clean as
  // it opens, though it reads the same.
  await page.goto("/design/shell/me?name=marked");
  await nameRow.click();
  await expect(field).toHaveValue("\u{200F}שירן אלון");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: m.name.saved }),
  ).toBeVisible();
  await expect(heading("שירן אלון")).toBeVisible();

  // A demo business keeps its people's names: the row says so, and opens
  // nothing.
  await page.goto("/design/shell/me?state=demo");
  await expect(main.getByText(m.name.demo)).toBeVisible();
  await expect(nameRow).toHaveCount(0);
});

// Each person's page in the clock demo shows their own shifts, not Noa's.
test("a person's hours in the demo match their row in the team list", async ({
  page,
}) => {
  // Yoav's cancelled shift is listed and counts as none.
  for (const [person, shifts] of [
    ["yoav", "5 משמרות"],
    ["shiran", "3 משמרות"],
  ] as const) {
    await page.goto(`/design/shell/clock/team/${person}`);
    await expect(
      page.getByText(`שעות, ${shifts}`).filter({ visible: true }).first(),
    ).toBeVisible();
  }
});

// A cancelled shift (the clock plan's PR3) in every shape: "בוטלה" instead of
// its hours, and who cancelled it, when and why; the worker reads the same in
// her history, where it can't be pressed (a manager's opens it, below), and
// the pay demo lists it apart.
test("the clock demo lists a cancelled shift with who, when and why", async ({
  page,
}) => {
  const cancelled = (time: string, note: string) =>
    heT.markup("app.clock.history.cancelledBy", {
      ltr: (chunks: string) => chunks,
      name: "שירן הדגמה",
      time,
      note,
    });
  for (const [path, line] of [
    [
      "/design/shell/clock/team/yoav",
      cancelled("4.11, 15:10", "נרשמה פעמיים בטעות"),
    ],
    [
      "/design/shell/clock/team/noa",
      cancelled("08:20", "נכנסה בטעות ביום חופש"),
    ],
    [
      "/design/shell/clock/history",
      cancelled("08:20", "נכנסה בטעות ביום חופש"),
    ],
  ] as const) {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(
      main.getByText(line).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(
      main
        .getByText(he.app.clock.history.cancelled, { exact: true })
        .filter({ visible: true }),
    ).toHaveCount(1);
    if (path.endsWith("/history")) {
      await expect(
        main.getByRole("button").filter({ hasText: line }),
      ).toHaveCount(0);
    }
  }
  await page.goto("/design/shell/clock/pay/noa");
  await expect(
    page
      .getByRole("heading", { name: he.app.pay.person.cancelledTitle })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("main")
      .getByText(
        cancelled("18.10, 09:40", "נרשמה בטעות, נועה לא עבדה ביום שישי"),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// The clock station (#78 phase 5) on its twins: the code screen locks the
// device into a station, which shows the code with nobody's name and no
// frame, or says in words why there is none, and the team's hours stop a
// station at once with "ביטול".
test("the station demo locks the device on the code, and the team's hours stop a station with a way back", async ({
  page,
}) => {
  const lock = he.app.clock.station.lock;
  const listed = he.app.clock.team.stations;

  await page.goto("/design/shell/clock/code");
  await page.getByRole("button", { name: lock.open }).click();
  const sheet = page.getByRole("dialog", { name: lock.title });
  // Three run in the demo, the third called "עמדת שעון 3": the next is 4.
  await expect(sheet.getByLabel(lock.name)).toHaveValue(
    lock.defaultName.replace("{n}", "4"),
  );
  await expectCleanPage(page, "", true);
  await sheet.getByRole("button", { name: lock.submit }).click();
  await expect(page).toHaveURL(/\/design\/shell\/station$/);
  await expect(
    page.getByRole("img", { name: he.app.clock.code.qrLabel }),
  ).toBeVisible();
  await expect(page.getByText(/^\d{3} \d{3}$/)).toBeVisible();
  // No frame: nobody is signed in on a station to have one.
  await expect(
    page.getByRole("navigation", { name: he.ui.appShell.mainNav }),
  ).toHaveCount(0);

  // Running with a code, it says no refusal. Refused one while running (the
  // clock switched off, or codes on a manager's phone only), it says why in
  // words and shows no code: the twin's stand-in refuses as /station/code.
  const qr = page.getByRole("img", { name: he.app.clock.code.qrLabel });
  const digits = page.getByText(/^\d{3} \d{3}$/);
  const refused = he.station.refused;
  for (const words of [refused.clockOff, refused.managerOnly]) {
    await expect(page.getByText(words)).toHaveCount(0);
  }
  for (const state of ["clockOff", "managerOnly"] as const) {
    await page.goto(`/design/shell/station?state=${state}`);
    await expect(page.getByText(refused[state])).toBeVisible();
    await expect(qr).toHaveCount(0);
    await expect(digits).toHaveCount(0);
  }

  // Signed in on a device that is no station, with ten running: it says why
  // it can't be one, offers nothing it can't do, and home is the way on.
  const signedIn = he.station.signedIn;
  await page.goto("/design/shell/station?state=signedInFull");
  await expect(
    page.getByText(heT("app.clock.station.lock.full", { count: 10 })),
  ).toBeVisible();
  await expect(page.getByText(signedIn.lockNew)).toHaveCount(0);
  await expect(page.getByRole("button", { name: signedIn.lock })).toHaveCount(
    0,
  );
  await expect(page.getByRole("link", { name: signedIn.home })).toBeVisible();
  // Where it can be locked, it says so, and locking is the main action.
  await page.goto("/design/shell/station?state=signedIn");
  await expect(page.getByText(signedIn.lockAgain)).toBeVisible();
  await expect(page.getByRole("button", { name: signedIn.lock })).toBeVisible();

  await page.goto("/design/shell/clock/team");
  const name = "טאבלט המטבח";
  // Each says whether it shows the code now, or when it last did.
  const stations = page
    .getByRole("main")
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: listed.title }) });
  await expect(stations.getByText(listed.showing)).toBeVisible();
  await expect(stations.getByText("23:12")).toBeVisible();
  await expect(stations.getByText(listed.never)).toBeVisible();
  const stop = page.getByRole("button", {
    name: listed.stopLabel.replace("{name}", name),
  });
  await stop.click();
  const undo = page
    .getByRole("status")
    .filter({ hasText: listed.stopped.replace("{name}", name) })
    .getByRole("button", { name: listed.undo });
  await expect(undo).toBeVisible();
  await expect(stop).toHaveCount(0);
  await undo.click();
  await expect(
    page.getByText(listed.restarted.replace("{name}", name)),
  ).toBeVisible();
  await expect(stop).toBeVisible();
});

// "ביטול היציאה" on the clock's twin, left to its time with the focus on it
// (the server's two minutes, here the page's clock run on): the card goes by
// itself, and the circle has the focus, never the page's body.
test("the clock demo gives the focus to the circle when the way back from leaving runs out", async ({
  page,
}) => {
  const c = he.app.clock;
  await page.clock.install();
  await page.goto("/design/shell/clock?state=left");
  await page.waitForLoadState("networkidle");
  const undo = page.getByRole("button", { name: c.undo });
  await undo.focus();
  await expect(undo).toBeFocused();
  await page.clock.fastForward(121_000);
  await expect(undo).toHaveCount(0);
  await expect(page.locator('[data-clock="circle"]')).toBeFocused();
});

// The clock's lock on a device that is the business's kitchen's screen
// (accessibility, part 5), on the code screen's twin: the stop opens the
// lock, and the toast's "ביטול" takes the focus. Its time up (a mouse's
// press waits for nothing), the lock has the focus; pressed, the lock has
// it until the kitchen's screen runs again, and then the stop back in its
// place, and only then does the toast say it runs again. Enter held down
// presses neither the lock nor the stop that take the focus from "ביטול".
test("the code demo on a kitchen's screen gives the focus to the lock after its stop, or back to the stop", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const lock = he.app.clock.station.lock;
  const name = "מסך המטבח";
  const stop = page.getByRole("button", {
    name: heT("app.clock.station.lock.stopOther", { name }),
  });
  const open = page.getByRole("button", { name: lock.open });
  const undo = page
    .getByRole("status")
    .filter({ hasText: heT("app.clock.station.lock.stoppedOther", { name }) })
    .getByRole("button", { name: lock.undo });
  await page.goto("/design/shell/clock/code?other=prep");
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByText(heT("app.clock.station.lock.other", { name })),
  ).toBeVisible();
  await expect(open).toHaveCount(0);

  await stop.click();
  await expect(undo).toBeFocused();
  await expect(open).toBeVisible();
  await expect(stop).toHaveCount(0);
  await expect(undo).toHaveCount(0, { timeout: 15_000 });
  await expect(open).toBeFocused();
  // A key held down from elsewhere (`repeat`, a second keydown with no
  // keyup) opens nothing on it: only a key's first press counts.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.down("Enter");
  await open.focus();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Nothing is kept: stopped again with Enter held down. "ביטול" takes the
  // focus in the stop's place, and the key repeating on it takes nothing
  // back: the kitchen's screen stays stopped.
  const restarted = heT("app.clock.station.lock.restartedOther", { name });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await stop.focus();
  await page.keyboard.down("Enter");
  await expect(undo).toBeFocused();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.waitForTimeout(1_000);
  await expect(undo).toBeFocused();
  await expect(open).toBeVisible();
  await expect(stop).toHaveCount(0);
  await expect(page.getByText(restarted)).toHaveCount(0);

  // Stopped again, from the keyboard, and taken back with Enter held down:
  // the key repeating on the stop back in the lock's place stops nothing
  // again.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await stop.focus();
  await page.keyboard.press("Enter");
  await expect(undo).toBeFocused();
  await noteFocusWhenSaid(
    page,
    restarted,
    "button",
    heT("app.clock.station.lock.stopOther", { name }),
  );
  await page.keyboard.down("Enter");
  await expect(page.getByText(restarted)).toBeVisible();
  await expect(open).toHaveCount(0);
  await expect(stop).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.waitForTimeout(1_000);
  await expect(stop).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// The same stop with no way back (`&restart=off`, as for someone who can't
// start the kitchen's screen again): the stop goes with the focus on it, the
// lock it opened takes the focus, and then the toast says the kitchen's
// screen stopped.
test("the code demo's stop with no way back gives the focus to the lock, then says so", async ({
  page,
}) => {
  const lock = he.app.clock.station.lock;
  const name = "מסך המטבח";
  const stop = page.getByRole("button", {
    name: heT("app.clock.station.lock.stopOther", { name }),
  });
  const open = page.getByRole("button", { name: lock.open });
  const stopped = heT("app.clock.station.lock.stoppedOther", { name });
  const toast = page.getByRole("status").filter({ hasText: stopped });
  await page.goto("/design/shell/clock/code?other=prep&restart=off");
  await page.waitForLoadState("networkidle");
  await stop.focus();
  await noteFocusWhenSaid(page, stopped, "button", lock.open);
  await page.keyboard.press("Enter");
  await expect(toast).toBeVisible();
  await expect(toast.getByRole("button")).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
});

// The same stop refused: with no signal (`&stop=failed`) nothing changes,
// and the stop, busy meanwhile, has the focus back before the alert says
// why; with the kitchen's screen gone meanwhile (`&stop=gone`), the screen
// read again opens the lock, which has the focus, and the alert says why
// under it.
test("the code demo's refused stop gives the focus back, then says why", async ({
  page,
}) => {
  const lock = he.app.clock.station.lock;
  const name = "מסך המטבח";
  const stop = page.getByRole("button", {
    name: heT("app.clock.station.lock.stopOther", { name }),
  });
  const open = page.getByRole("button", { name: lock.open });
  const failure = he.app.orders.stations.failure;
  await page.goto("/design/shell/clock/code?other=prep&stop=failed");
  await page.waitForLoadState("networkidle");
  await stop.focus();
  await noteFocusWhenSaid(
    page,
    failure.failed,
    "button",
    heT("app.clock.station.lock.stopOther", { name }),
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("alert").filter({ hasText: failure.failed }),
  ).toBeVisible();
  await expect(stop).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);

  await page.goto("/design/shell/clock/code?other=prep&stop=gone");
  await page.waitForLoadState("networkidle");
  await stop.focus();
  await noteFocusWhenSaid(page, failure.gone, "button", lock.open);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("alert").filter({ hasText: failure.gone }),
  ).toBeVisible();
  await expect(stop).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
});

// Approving the hours that wait (accessibility, part 5), on the team's
// twin, whose stand-in keeps nothing: an approved entry leaves the card, the
// focus goes on to the next entry's words (never its "אישור", which Enter
// held down would press too), and the toast names whose hours were approved
// once the focus has landed. The last one takes the card along, and the
// page's title has the focus.
test("the team's hours demo goes on to the next entry after each approval, and names whose hours", async ({
  page,
}) => {
  const approve = (name: string) =>
    page.getByRole("button", {
      name: heT("app.clock.team.confirm.approveLabel", { name }),
    });
  const words = (id: string) =>
    page.locator(`[data-confirm-target="${id}"]`).filter({ visible: true });
  const yoav = {
    name: "יואב לוי",
    entry: "68000000-0000-4000-a000-000000000031",
  };
  const noa = {
    name: "נועה כהן",
    entry: "68000000-0000-4000-a000-000000000032",
  };
  await page.goto("/design/shell/clock/team");
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", {
      name: heT("app.clock.team.confirm.title", { count: 2 }),
    }),
  ).toBeVisible();

  // Yoav's, the first: on to Noa's words, the next one down.
  const yoavDone = heT("app.clock.team.confirm.done", { name: yoav.name });
  await noteFocusWhenSaid(
    page,
    yoavDone,
    `[data-confirm-target="${noa.entry}"]`,
  );
  await approve(yoav.name).click();
  await expect(approve(yoav.name)).toHaveCount(0);
  await expect(words(noa.entry)).toBeFocused();
  await expect(words(noa.entry)).toContainText(noa.name);
  await expect(
    page.getByRole("status").filter({ hasText: yoavDone }),
  ).toBeVisible();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
  await expect(
    page.getByRole("heading", {
      name: heT("app.clock.team.confirm.title", { count: 1 }),
    }),
  ).toBeVisible();
  await expect(words(yoav.entry)).toHaveCount(0);

  // Noa's, the last: the card goes with it, and the page's title has it.
  const noaDone = heT("app.clock.team.confirm.done", { name: noa.name });
  await noteFocusWhenSaid(page, noaDone, "main h1");
  await approve(noa.name).click();
  await expect(page.locator("[data-confirm-title]")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.clock.team.title }),
  ).toBeFocused();
  await expect(
    page.getByRole("status").filter({ hasText: noaDone }),
  ).toBeVisible();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
});

// A refused approval (the network dropped on the way, on the team's twin):
// the entry stays, its "אישור", busy meanwhile, has the focus back, and
// then the alert says why.
test("the team's hours demo gives the focus back to a refused approval, then says why", async ({
  page,
}) => {
  const label = heT("app.clock.team.confirm.approveLabel", {
    name: "יואב לוי",
  });
  const approve = page.getByRole("button", { name: label });
  const failed = he.app.clock.team.failure.failed;
  await page.goto("/design/shell/clock/team");
  await page.waitForLoadState("networkidle");
  const teamPath = (url: URL) => url.pathname === "/design/shell/clock/team";
  await page.route(teamPath, async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      request.headers()["next-action"] !== undefined
    ) {
      await route.abort();
      return;
    }
    await route.fallback();
  });
  await noteFocusWhenSaid(page, failed, `button[aria-label="${label}"]`);
  await approve.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("alert").filter({ hasText: failed }),
  ).toBeVisible();
  await expect(approve).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
  await page.unroute(teamPath);
});

// Everyone's hours on the team's twin, drawn in the browser from one compact
// copy (the heavy pages, step 2): the document's flight carries the people
// as that copy, and none of the trees of the list's rows or the table's,
// whose class strings went with them.
test("the team's hours demo sends its people as one copy, not as their rows", async ({
  page,
}) => {
  const response = await page.goto("/design/shell/clock/team");
  const flight = flightOf((await response?.text()) ?? "");
  // The copy: Yoav's row, packed, among the rest.
  expect(flight).toContain('["yoav","יואב לוי",0,');
  expect(flight).not.toContain("shadow-float xl:hidden");
  expect(flight).not.toContain("border-line border-t px-4 py-3");
  await expect(
    page
      .getByRole("main")
      .locator('a[href="/design/shell/clock/team/yoav?month=2026-11"]'),
  ).toHaveCount(4);
});

// The first entries on the team's twin with eight waiting (the heavy pages,
// step 2): the five oldest are drawn, and a press under them says how many
// more. Approving the fifth slides the sixth in, which takes the focus, and
// the press counts one fewer. Reached by Tab and pressed with Enter, it
// draws the rest from what the page holds, with no request, and the first
// entry it drew has the focus, where it was. Approving down to six draws
// all six, with no press.
test("the team's hours demo draws the five oldest entries, and the rest at one press", async ({
  page,
}) => {
  const ids = Array.from(
    { length: 8 },
    (_, n) => `68000000-0000-4000-a000-00000000050${n + 1}`,
  );
  const [first = "", second = "", , , fifth = "", sixth = "", seventh = ""] =
    ids;
  const drawn = page.locator("[data-confirm-target]").filter({ visible: true });
  const words = (id: string) =>
    page.locator(`[data-confirm-target="${id}"]`).filter({ visible: true });
  const entry = (id: string) =>
    page
      .locator("li")
      .filter({ has: page.locator(`[data-confirm-target="${id}"]`) })
      .filter({ visible: true });
  const approveOf = (id: string, name: string) =>
    entry(id).getByRole("button", {
      name: heT("app.clock.team.confirm.approveLabel", { name }),
    });
  const title = (count: number) =>
    page.getByRole("heading", {
      name: heT("app.clock.team.confirm.title", { count }),
    });
  const more = page.locator("[data-confirm-more]");
  const rest = (count: number) =>
    heT("app.clock.team.confirm.showRest", { count });

  await page.goto("/design/shell/clock/team?waiting=many");
  await page.waitForLoadState("networkidle");
  await expect(title(8)).toBeVisible();
  await expect(drawn).toHaveCount(5);
  await expect(
    page.getByRole("main").getByRole("button", {
      name: new RegExp(
        `^${heT("app.clock.team.confirm.approveLabel", { name: "" })}`,
      ),
    }),
  ).toHaveCount(5);
  await expect(more).toBeVisible();
  await expect(more).toHaveText(rest(3));

  // The fifth, Yoav's: the sixth slides in and has the focus, the toast
  // names whose hours once it landed, and the press counts two.
  const done = heT("app.clock.team.confirm.done", { name: "יואב לוי" });
  await noteFocusWhenSaid(page, done, `[data-confirm-target="${sixth}"]`);
  await approveOf(fifth, "יואב לוי").click();
  await expect(words(fifth)).toHaveCount(0);
  await expect(words(sixth)).toBeFocused();
  await expect(
    page.getByRole("status").filter({ hasText: done }),
  ).toBeVisible();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
  await expect(title(7)).toBeVisible();
  await expect(drawn).toHaveCount(5);
  await expect(more).toHaveText(rest(2));

  // From here on, nothing goes to the page's address: no document, no page
  // read again and no action (a prefetch of a link, which reads nothing it
  // shows, aside).
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname !== "/design/shell/clock/team") return;
    const headers = request.headers();
    if (
      headers["next-router-prefetch"] !== undefined ||
      headers["next-router-segment-prefetch"] !== undefined
    ) {
      return;
    }
    if (
      request.resourceType() === "document" ||
      headers.rsc === "1" ||
      headers["next-action"] !== undefined
    ) {
      asked.push(`${request.method()} ${url.search}`);
    }
  });
  // Tab from the last entry drawn reaches the press; Enter draws the rest,
  // and the first entry it drew has the focus.
  await entry(sixth).getByRole("link").focus();
  await page.keyboard.press("Tab");
  await expect(more).toBeFocused();
  // While it draws it is busy and keeps the focus: it never turns
  // `disabled`, which drops the focus to the page's body, and no frame
  // finds the focus there, up to the one after the press went.
  await page.evaluate(() => {
    const press = document.querySelector("[data-confirm-more]");
    const seen = { disabled: false, body: false, done: false };
    (window as unknown as { __rest: typeof seen }).__rest = seen;
    if (!press) return;
    new MutationObserver(() => {
      if (press.hasAttribute("disabled")) seen.disabled = true;
    }).observe(press, { attributes: true, attributeFilter: ["disabled"] });
    const frame = () => {
      if (document.activeElement === document.body) seen.body = true;
      if (press.isConnected) requestAnimationFrame(frame);
      else seen.done = true;
    };
    requestAnimationFrame(frame);
  });
  await page.keyboard.press("Enter");
  await expect(more).toHaveCount(0);
  await expect(words(seventh)).toBeFocused();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __rest: { done: boolean } }).__rest.done,
      ),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __rest: { disabled: boolean; body: boolean } })
          .__rest,
    ),
  ).toMatchObject({ disabled: false, body: false });
  await expect(drawn).toHaveCount(7);
  await expect(title(7)).toBeVisible();
  // A second for a request sent later (an effect after the commit, a
  // refresh in a transition). Not `waitForLoadState("networkidle")`: the
  // document reached it at the start and stays there, so it returns at once.
  await page.waitForTimeout(1_000);
  expect(asked).toEqual([]);

  // Afresh: two approvals leave six, all drawn, and no press.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(more).toHaveText(rest(3));
  await approveOf(first, "נועה כהן").click();
  await expect(words(first)).toHaveCount(0);
  await expect(more).toHaveText(rest(2));
  await approveOf(second, "יואב לוי").click();
  await expect(words(second)).toHaveCount(0);
  await expect(more).toHaveCount(0);
  await expect(drawn).toHaveCount(6);
  await expect(title(6)).toBeVisible();
});

// The press that draws the rest, while an approval is on its way (the heavy
// pages, step 2, after the second review): the rest are drawn at once, from
// what the page holds, with the approval's answer still held back, and the
// first entry drawn has the focus. A transition started then would wait for
// the approval, server and all. Once the answer comes, the approved entry
// leaves.
test("the team's hours demo draws the rest at once while an approval is on its way", async ({
  page,
}) => {
  const ids = Array.from(
    { length: 8 },
    (_, n) => `68000000-0000-4000-a000-00000000050${n + 1}`,
  );
  const [first = "", , , , , sixth = ""] = ids;
  const drawn = page.locator("[data-confirm-target]").filter({ visible: true });
  const words = (id: string) =>
    page.locator(`[data-confirm-target="${id}"]`).filter({ visible: true });
  const more = page.locator("[data-confirm-more]");
  const title = (count: number) =>
    page.getByRole("heading", {
      name: heT("app.clock.team.confirm.title", { count }),
    });
  const approve = page
    .locator("li")
    .filter({ has: page.locator(`[data-confirm-target="${first}"]`) })
    .filter({ visible: true })
    .getByRole("button", {
      name: heT("app.clock.team.confirm.approveLabel", { name: "נועה כהן" }),
    });

  await page.goto("/design/shell/clock/team?waiting=many");
  await page.waitForLoadState("networkidle");
  await expect(title(8)).toBeVisible();
  await expect(drawn).toHaveCount(5);

  // The approval's answer waits on its way until let go.
  const teamPath = (url: URL) => url.pathname === "/design/shell/clock/team";
  let letGo = () => {};
  const answer = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  let held = 0;
  await page.route(teamPath, async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      request.headers()["next-action"] !== undefined
    ) {
      held += 1;
      await answer;
    }
    await route.fallback();
  });
  try {
    await approve.click();
    await expect.poll(() => held).toBe(1);
    await more.focus();
    await page.keyboard.press("Enter");
    // Every entry drawn, the one on its way among them, before its answer.
    await expect(more).toHaveCount(0);
    await expect(drawn).toHaveCount(8);
    await expect(words(sixth)).toBeFocused();
    expect(held).toBe(1);
    letGo();
    await expect(words(first)).toHaveCount(0);
    await expect(drawn).toHaveCount(7);
    await expect(title(7)).toBeVisible();
    await expect(
      page.getByRole("status").filter({
        hasText: heT("app.clock.team.confirm.done", { name: "נועה כהן" }),
      }),
    ).toBeVisible();
  } finally {
    letGo();
    await page.unroute(teamPath);
  }
});

// A record of days away removed on the person's twin (accessibility, part
// 5): the toast's "ביטול" has the focus and says what it brings back; once
// pressed, the record's row has the focus. Removed again and left to its
// time (a mouse's press waits for nothing), the days away's title has it,
// as the row went with the removal.
test("the person's demo says what a removal's way back brings back, and gives the focus to the row or the days away's title", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const ta = he.app.clock.absences;
  const vacation = page
    .getByRole("button", { name: ta.kinds.vacation })
    .filter({ visible: true })
    .first();
  const remove = page
    .getByRole("dialog", { name: ta.sheet.editTitle })
    .getByRole("button", { name: ta.sheet.remove });
  const undo = page
    .getByRole("status")
    .filter({ hasText: ta.done.remove })
    .getByRole("button", { name: ta.done.undo });
  await page.goto("/design/shell/clock/team/noa?absences=1");
  await page.waitForLoadState("networkidle");

  await vacation.click();
  await remove.click();
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleName(ta.done.undoRemove);
  await expect(undo).toHaveText(ta.done.undo);
  // On its way: the days away's title first, where the toast's going leaves
  // the focus (the row went with the removal), then the row brought back.
  // The stand-in keeps the row in the list, so the step between is what
  // tells the title's part. The toast says it came back once the row has it.
  await noteFocusWhenSaid(page, ta.done.restore, "button", ta.kinds.vacation);
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { focusSeen?: string[] }).focusSeen = seen;
    document.addEventListener("focusin", (event) => {
      const at = event.target as Element;
      seen.push(`${at.tagName} ${at.textContent?.trim() ?? ""}`);
    });
  });
  await page.keyboard.press("Enter");
  await expect(page.getByText(ta.done.restore).first()).toBeVisible();
  await expect(vacation).toBeFocused();
  await expect.poll(() => focusWhenSaid(page)).toBe(true);
  const seen = await page.evaluate(
    () => (window as unknown as { focusSeen?: string[] }).focusSeen ?? [],
  );
  expect(seen[0]).toBe(`H2 ${ta.title}`);
  expect(seen.at(-1)).toContain(ta.kinds.vacation);

  await vacation.click();
  await remove.click();
  await expect(undo).toBeFocused();
  await expect(undo).toHaveCount(0, { timeout: 15_000 });
  await expect(
    page.getByRole("heading", { level: 2, name: ta.title, exact: true }),
  ).toBeFocused();
});

// Cancelling and bringing back (the clock plan's PR4), on the demo's
// stand-ins: "ביטול המשמרת" sits under fixing a shift; its step asks why,
// cancels at once and offers "ביטול" in the toast rather than asking first. A
// cancelled shift opens from its row on every shape, with "החזרת המשמרת":
// Yoav's copy can't come back over the evening left, Noa's comes back open.
test("the clock demo cancels a shift with a way back, and brings one back", async ({
  page,
}, testInfo) => {
  const team = he.app.clock.team;
  const desktop = testInfo.project.name === "desktop";

  await page.goto("/design/shell/clock/team/yoav?state=edit");
  const edit = page.getByRole("dialog", { name: team.sheet.editTitle });
  await edit.getByRole("button", { name: team.sheet.cancelShift }).click();
  const cancel = page.getByRole("dialog", { name: team.cancel.title });
  await expect(cancel.getByText(team.cancel.hint)).toBeVisible();
  const reason = cancel.getByLabel(team.cancel.reason);
  await expect(reason).toBeFocused();

  // Without why, nothing goes: the field says so, and has the focus.
  await cancel.getByRole("button", { name: team.cancel.save }).click();
  await expect(cancel.getByText(team.cancel.reasonNeeded)).toBeVisible();
  await expect(reason).toBeFocused();
  await expectCleanPage(page, "", true);

  // Back to fixing it, the focus where it left, and on again.
  await cancel.getByRole("button", { name: team.cancel.back }).click();
  await expect(
    edit.getByRole("button", { name: team.sheet.cancelShift }),
  ).toBeFocused();
  await edit.getByRole("button", { name: team.sheet.cancelShift }).click();
  await cancel.getByLabel(team.cancel.reason).fill("נרשמה פעמיים");
  await cancel.getByRole("button", { name: team.cancel.save }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const toast = page.getByRole("status").filter({ hasText: team.done.cancel });
  const undo = toast.getByRole("button", { name: team.done.undo });
  await expect(undo).toBeVisible();
  // It has the focus, and its name says what it brings back, starting with
  // the word it shows: no second "ביטול" right after "ביטול המשמרת".
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleName(team.done.undoCancel);
  await expect(undo).toHaveText(team.done.undo);
  await undo.click();
  await expect(
    page.getByRole("status").filter({ hasText: team.done.restore }),
  ).toBeVisible();

  // A cancelled shift opens from its row: the whole row on phones and
  // tablets, its "החזרה" on desktop.
  await page.goto("/design/shell/clock/team/yoav");
  const main = page.getByRole("main");
  const line = heT.markup("app.clock.history.cancelledBy", {
    ltr: (chunks: string) => chunks,
    name: "שירן הדגמה",
    time: "4.11, 15:10",
    note: "נרשמה פעמיים בטעות",
  });
  await (desktop
    ? main.getByRole("button", {
        name: new RegExp(before(he.app.clock.history.restoreShift)),
      })
    : main.getByRole("button").filter({ hasText: line })
  )
    .filter({ visible: true })
    .click();
  const cancelled = page.getByRole("dialog", { name: team.cancelled.title });
  await expect(cancelled.getByText(line)).toBeVisible();
  await cancelled.getByRole("button", { name: team.cancelled.restore }).click();
  await expect(cancelled.getByRole("alert")).toHaveText(team.failure.overlap);
  await expectCleanPage(page, "", true);

  // Noa's was still open when it was cancelled: it comes back open.
  await page.goto("/design/shell/clock/team/noa?state=cancelled");
  await expect(cancelled.getByText(team.cancelled.openHint)).toBeVisible();
  await cancelled.getByRole("button", { name: team.cancelled.restore }).click();
  await expect(cancelled).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: team.done.restore }),
  ).toBeVisible();
});

// Fixing breaks (the clock plan's PR5), on the demo's stand-ins: under the
// shift's times, a row for each break and "הוספת הפסקה"; a break's step
// refuses one over another break or outside the shift, in words, goes back
// with the focus on its row, saves, and removes at once with "ביטול" in the
// toast. A break still running opens nothing.
test("the clock demo fixes a shift's breaks, with a way back from a removal", async ({
  page,
}) => {
  const team = he.app.clock.team;
  await page.goto("/design/shell/clock/team/yoav?state=edit");
  const edit = page.getByRole("dialog", { name: team.sheet.editTitle });
  const breaks = edit.getByRole("group", { name: team.breaks.title });
  // Yoav's two breaks of that evening, and the way to add one.
  await expect(breaks.getByRole("button")).toHaveCount(3);
  const first = breaks.getByRole("button", { name: /18:30–18:45/ });
  await expect(first).toContainText(team.breaks.unpaid);
  await first.click();
  const step = page.getByRole("dialog", { name: team.breakStep.editTitle });
  const start = step.getByLabel(team.breakStep.start);
  await expect(start).toBeFocused();
  await expect(start).toHaveValue("18:30");

  // Over his other break, then before the shift began: refused in words.
  await step.getByLabel(team.breakStep.end).fill("21:05");
  await step.getByLabel(team.sheet.reason).fill("ההפסקה נמשכה יותר");
  await step.getByRole("button", { name: team.breakStep.save }).click();
  await expect(step.getByRole("alert")).toHaveText(team.failure.breakOverlap);
  await start.fill("15:00");
  await step.getByLabel(team.breakStep.end).fill("15:20");
  await step.getByRole("button", { name: team.breakStep.save }).click();
  await expect(step.getByRole("alert")).toHaveText(team.failure.breakOutside);
  await expectCleanPage(page, "", true);

  // Back to fixing the shift, the focus on the break's row; then saved.
  await step.getByRole("button", { name: team.breakStep.back }).click();
  await expect(first).toBeFocused();
  await first.click();
  await step.getByLabel(team.breakStep.end).fill("18:50");
  await step.getByLabel(team.sheet.reason).fill("ההפסקה נמשכה יותר");
  await step.getByRole("button", { name: team.breakStep.save }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: team.done.changeBreak }),
  ).toBeVisible();

  // Removed at once, with "ביטול" in the toast, which brings it back.
  await page.goto("/design/shell/clock/team/yoav?state=break");
  await step.getByLabel(team.sheet.reason).fill("נלחצה בטעות");
  await step.getByRole("button", { name: team.breakStep.remove }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const undo = page
    .getByRole("status")
    .filter({ hasText: team.done.removeBreak })
    .getByRole("button", { name: team.done.undo });
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleName(team.done.undoRemoveBreak);
  await undo.click();
  await expect(
    page.getByRole("status").filter({ hasText: team.done.restoreBreak }),
  ).toBeVisible();

  // His break of today still runs: shown, and nothing to press but adding.
  await page.goto("/design/shell/clock/team/yoav?state=openBreak");
  await expect(breaks.getByText(team.breaks.running)).toBeVisible();
  await expect(breaks.getByRole("button")).toHaveCount(1);
});

// The switcher's twins (payroll P3b): the demo's accountant keeps the books of
// the restaurant, where she is, and of a shop with two unread lines. A desktop
// switches from the sidebar's menu; phones and tablets from Home's list and
// the profile's sheet, with the same words.
test("the switcher's demo offers both businesses on every screen", async ({
  page,
}, testInfo) => {
  const b = he.ui.businesses;
  const shop = /חנות הדגמה/;
  const unread = heT("ui.businesses.unread", { count: 2 });
  await page.goto("/design/shell/today/businesses");
  if (testInfo.project.name === "desktop") {
    await expect(page.getByRole("heading", { name: b.title })).toBeHidden();
    // The sidebar is the accountant's own, with no staff tab.
    const sidebar = page.locator("aside");
    await expect(
      sidebar.getByRole("link", { name: /גלית הדגמה/ }),
    ).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: he.shell.nav.team, exact: true }),
    ).toHaveCount(0);
    // The shop's two lines show under the name before anything is pressed,
    // and the menu's name says them too.
    const elsewhere = { count: 2, businesses: 1 };
    await expect(
      page
        .getByText(heT("ui.businesses.unreadElsewhere", elsewhere))
        .filter({ visible: true }),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: heT("ui.businesses.menuUnread", {
          name: "מסעדת הדגמה",
          ...elsewhere,
        }),
      })
      .click();
    await expect(
      page.getByRole("menuitemradio", { name: /מסעדת הדגמה/ }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("menuitemradio", { name: shop })).toContainText(
      unread,
    );
    // While it is open, Radix hides the rest of the page from screen readers:
    // the menu alone, then the whole page once it is closed.
    const open = await new AxeBuilder({ page })
      .include('[role="menu"]')
      .analyze();
    expect(open.violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    return;
  }
  await expect(
    page.getByRole("heading", { level: 2, name: b.title }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: shop }).filter({ visible: true }),
  ).toContainText(unread);
  await expect(
    page.getByText(b.here).filter({ visible: true }).first(),
  ).toBeVisible();

  await page.goto("/design/shell/me/businesses");
  await page.getByRole("button", { name: new RegExp(b.switch) }).click();
  const sheet = page.getByRole("dialog", { name: b.title });
  await expect(sheet.getByText(b.here)).toBeVisible();
  await expect(sheet.getByRole("button", { name: shop })).toBeVisible();
  // The sheet hides the page from screen readers, heading and all: axe alone.
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

// The activity demo draws the breaks a correction changed: one cut, one removed.
test("the activity demo says which breaks a correction changed", async ({
  page,
}) => {
  await page.goto("/design/shell/manage/activity");
  // The headline up to its day, which the screen formats by the device.
  const [headline = ""] = heT("app.manage.activity.actions.clock.breakFit", {
    kind: "other",
    count: 2,
    person: "יואב לוי",
    day: "\u0000",
  }).split("\u0000");
  await expect(
    page.getByText(headline).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(he.app.manage.activity.actions.clock.breakRemoved)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// The activity demo names a role's permission as the roles screen does.
test("the activity demo says which permission a role gained or lost", async ({
  page,
}) => {
  await page.goto("/design/shell/manage/activity");
  const lines = [
    heT("app.manage.activity.actions.rolePermission.editOn", {
      role: "worker",
      area: he.modules.scheduling.name,
    }),
    heT("app.manage.activity.actions.rolePermission.extraOff", {
      role: "manager",
      extra: he.app.manage.roles.extras.schedule.publish.phrase,
    }),
  ];
  for (const line of lines) {
    await expect(
      page.getByText(line).filter({ visible: true }).first(),
    ).toBeVisible();
  }
});

// The activity demo says whose name was fixed, by who they are now, never the
// name it had or was given.
test("the activity demo says whose name was fixed", async ({ page }) => {
  await page.goto("/design/shell/manage/activity");
  await expect(
    page
      .getByText(
        heT("app.manage.activity.actions.member.name", { person: "נועה כהן" }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// The activity demo says a list invited in one go, and one taken back, by
// their counts alone (inviting from a list, part 3): never who.
test("the activity demo says a list's invites and their undo", async ({
  page,
}) => {
  await page.goto("/design/shell/manage/activity");
  for (const line of [
    heT("app.manage.activity.actions.invite.import", { made: 4, updated: 1 }),
    heT("app.manage.activity.actions.invite.importUndo", { count: 3 }),
    heT("app.manage.activity.actions.invite.import", { made: 3, updated: 0 }),
  ]) {
    await expect(
      page.getByText(line).filter({ visible: true }).first(),
    ).toBeVisible();
  }
});

// The activity demo names the hiring file's parts that changed and why a view
// was refused (profile H4), never a value: the line holds no digit.
test("the activity demo names the file's fields, never a value", async ({
  page,
}) => {
  const e = he.app.manage.activity.actions.employee;
  await page.goto("/design/shell/manage/activity");
  const details = heT("app.manage.activity.actions.employee.details", {
    person: "נועה כהן",
    fields: `${e.fields.identity} ו${e.fields.address}`,
  });
  expect(details).not.toMatch(/\d/);
  await expect(
    page.getByText(details).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(
        heT("app.manage.activity.actions.employee.viewDenied", {
          person: "נועה כהן",
          reason: "not_holder",
        }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(
        heT("app.manage.activity.actions.member.emergency", {
          person: "נועה כהן",
        }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// The activity demo says what was cancelled at table 12 (waiter mode P3): the
// line's quantity and unit price, the price in an LTR span, the department
// after a separator, why and who sent it, and never a total.
test("the activity demo says what was cancelled, with its price", async ({
  page,
}) => {
  const o = he.app.manage.activity.actions.order;
  await page.goto("/design/shell/manage/activity");
  await expect(
    page
      .getByText(
        heT("app.manage.activity.actions.order.cancel", { name: "שניצל" }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(
        heT.markup("app.manage.activity.actions.order.quantity", {
          ltr: (chunks: string) => chunks,
          quantity: 2,
          price: "62.00 ₪",
        }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .locator('span[dir="ltr"]')
      .filter({ hasText: "62.00 ₪" })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  for (const note of [
    heT("app.manage.activity.actions.order.place", { name: "12" }),
    heT("app.manage.activity.actions.order.department", {
      department: "מטבח",
    }),
    heT("app.manage.activity.actions.order.reason", {
      reason: o.reasons.guest,
    }),
    heT("app.manage.activity.actions.order.sender", { person: "יואב לוי" }),
  ]) {
    await expect(
      page.getByText(note).filter({ visible: true }).first(),
    ).toBeVisible();
  }
  // Two at 62.00 ₪ are never added up.
  await expect(page.getByText("124.00").filter({ visible: true })).toHaveCount(
    0,
  );
});

// The activity demo names the app for what it did on its own: Sunday's floor
// opening, which nobody did, closed by the lists' job. On a computer the "who"
// cell is the app; on a phone or a tablet, the row's title over that line.
// Never "someone no longer in the app".
test("the activity demo names the app for a list it closed", async ({
  page,
}, testInfo) => {
  const a = he.app.manage.activity;
  const line = heT("app.manage.activity.actions.lists.missed", {
    name: "פתיחת אולם",
  });
  await page.goto("/design/shell/manage/activity");
  if (testInfo.project.name === "desktop") {
    await expect(
      page.getByRole("row").filter({ hasText: line }).getByRole("rowheader"),
    ).toHaveText(a.who.app);
  } else {
    await expect(
      page
        .getByText(a.who.app, { exact: true })
        .filter({ visible: true })
        .locator(".."),
    ).toContainText(line);
  }
  await expect(
    page.getByText(a.who.unknown).filter({ visible: true }),
  ).toHaveCount(0);
});

// The lists demo sends and takes a sending back, keeps its five minutes to
// take a finish back after it hydrates, and reads a freezer below zero.
// Lists, reached right after the press that sent, gives "ביטול" the focus,
// which says where the list went, and gives it back once taking the list
// back was refused (accessibility, part 8).
test("the lists demo sends, takes back, and keeps a finished list as it was", async ({
  page,
}) => {
  const l = he.app.lists;
  await page.goto("/design/shell/lists/send");
  await page
    .getByRole("button", {
      name: l.send.submit.department.replace("{name}", "מטבח"),
    })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(
    /\/design\/shell\/lists\?sent=list-floor-opening$/,
  );
  const sent = l.send.sent.replace("{to}", "לאולם");
  const takeBack = page
    .getByRole("status")
    .filter({ hasText: sent })
    .getByRole("button", { name: he.app.manage.undo });
  await expect(takeBack).toBeFocused();
  // Refused (the connection dropped): the row stays and says so, and its
  // "ביטול", disabled while it waited, has the focus back, before the line
  // that says so comes, which the focus's move would cut off.
  const takingBack = (url: URL) => url.pathname === "/design/shell/lists";
  await page.route(takingBack, async (route) => {
    if (route.request().method() === "POST") await route.abort();
    else await route.fallback();
  });
  await noteFocusWhenSaid(
    page,
    l.send.cancelFailed,
    "button",
    he.app.manage.undo,
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("alert").filter({ hasText: l.send.cancelFailed }),
  ).toBeVisible();
  await expect(takeBack).toBeFocused();
  expect(await focusWhenSaid(page)).toBe(true);
  await page.unroute(takingBack);
  await takeBack.click();
  await expect(page).toHaveURL(/\/design\/shell\/lists$/);
  await expect(
    page.getByRole("status").filter({ hasText: l.send.cancelled }),
  ).toBeVisible();

  await page.goto("/design/shell/lists/list-kitchen-opening?state=finished");
  const finishUndo = page
    .getByRole("status")
    .filter({ hasText: l.list.finished })
    .getByRole("button", { name: he.app.manage.undo });
  await expect(finishUndo).toBeVisible();
  await expect(page.getByRole("button", { name: l.list.reopen })).toHaveCount(
    0,
  );
  // Nor a fix (L6b-1) while her own five minutes last.
  await expect(
    page.getByRole("button", { name: l.list.fix.action }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel(l.list.readingOf.replace("{label}", "מקפיא")),
  ).toHaveValue("-19");

  // Taking the finish back refused (the request dropped): its "ביטול",
  // disabled while it waited, has the focus back, and only then does the
  // toast say why (accessibility, part 8).
  await page.waitForLoadState("networkidle");
  const reopening = (url: URL) =>
    url.pathname === "/design/shell/lists/list-kitchen-opening";
  await page.route(reopening, async (route) => {
    if (route.request().method() === "POST") await route.abort();
    else await route.fallback();
  });
  await noteFocusWhenSaid(
    page,
    l.list.failed.failed,
    "button",
    he.app.manage.undo,
  );
  await finishUndo.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: l.list.failed.failed }),
  ).toBeVisible();
  await expect(finishUndo).toBeFocused();
  expect(await focusWhenSaid(page)).toBe(true);
  await page.unroute(reopening);
});

// The template editor's demo (lists L3): an item added from its sheet saves
// itself and moves up, one already there opens in its own sheet, and an order
// whose asking department was removed holds its saves until another asks, or
// none (L5); the console's twin has nothing to send; a template whose
// department was removed sends to nobody until someone is chosen; a list
// typed now goes out from the send screen.
test("the template demo adds an item, moves it, and a typed list is sent", async ({
  page,
}) => {
  const l = he.app.lists;
  await page.goto("/design/shell/lists/templates/t-kitchen-opening");
  await page.getByRole("button", { name: l.items.add, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: l.items.newTitle });
  await sheet
    .getByRole("button", { name: l.items.kinds.number, exact: true })
    .click();
  await sheet.getByLabel(l.items.label, { exact: true }).fill("מקרר משקאות");
  await sheet
    .getByRole("button", {
      name: l.items.minusOf.replace("{field}", l.items.min),
    })
    .click();
  await sheet.getByLabel(l.items.min, { exact: true }).fill("1");
  await sheet.getByLabel(l.items.max, { exact: true }).fill("4");
  // The sheet hides the page from screen readers: axe on it alone.
  const open = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .analyze();
  expect(open.violations.map((v) => v.id)).toEqual([]);
  await sheet
    .getByRole("button", { name: l.items.create, exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: he.app.manage.saved }),
  ).toBeVisible();
  await expect(
    page.getByText("−1 – 4").filter({ visible: true }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: l.items.up.replace("{label}", "מקרר משקאות"),
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: l.items.down.replace("{label}", "מקרר משקאות"),
    }),
  ).toBeEnabled();

  // An item already there opens in its sheet, with the way to remove it.
  await page.getByRole("button", { name: /^מקפיא/ }).click();
  const existing = page.getByRole("dialog", { name: "מקפיא" });
  await expect(
    existing.getByRole("button", { name: l.items.remove, exact: true }),
  ).toBeVisible();
  await expect(existing.getByLabel(l.items.min, { exact: true })).toHaveValue(
    "25",
  );
  const sheetOpen = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .analyze();
  expect(sheetOpen.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(existing).toBeHidden();

  // The bar's order after the bar was removed (L5): it says so and holds its
  // saves until another department asks, or none, which saves it as a list
  // of its own.
  await page.goto("/design/shell/lists/templates/t-bar-order?state=barGone");
  await expect(
    page.getByRole("status").filter({ hasText: l.templates.editor.askingGone }),
  ).toBeVisible();
  await expect(
    page.getByLabel(l.templates.editor.name, { exact: true }),
  ).toBeEnabled();
  // Named as it reads while the removed one holds it: still to choose.
  await page
    .getByRole("button", {
      name: `${l.templates.editor.asking}: ${l.templates.editor.choose}`,
    })
    .click();
  await page
    .getByRole("menuitemradio", {
      name: l.templates.editor.askingNone,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: he.app.manage.saved }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: l.templates.editor.askingGone }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: l.templates.editor.archive }),
  ).toBeVisible();

  await page.goto(
    "/design/console/businesses/demo-restaurant/lists/t-kitchen-opening",
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "פתיחת מטבח" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: l.templates.editor.sendNow }),
  ).toHaveCount(0);

  // The kitchen's opening list after the kitchen was removed: nobody is
  // chosen for it, and the screen says why.
  await page.goto("/design/shell/lists/send?state=kitchenGone");
  await expect(
    page.getByRole("status").filter({ hasText: l.send.gone }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("button", { name: l.send.choose, exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeDisabled();

  await page.goto("/design/shell/lists/send?template=new");
  await page.getByLabel(l.send.typedName, { exact: true }).fill("בדיקת בר");
  await page.getByRole("button", { name: l.items.add, exact: true }).click();
  await page
    .getByRole("dialog", { name: l.items.newTitle })
    .getByLabel(l.items.label, { exact: true })
    .fill("מילוי קרח");
  await page
    .getByRole("dialog", { name: l.items.newTitle })
    .getByRole("button", { name: l.items.create, exact: true })
    .click();
  await page
    .getByRole("button", { name: l.send.kinds.shift, exact: true })
    .click();
  await page.getByRole("radio", { name: /^ערב/ }).check();
  await page
    .getByRole("button", {
      name: l.send.submit.shift.replace("{name}", "ערב"),
    })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(
    /\/design\/shell\/lists\?sent=list-floor-opening$/,
  );
});

// The order demo (lists L5): the bar's order at the storeroom says how many
// were given and how many are short, and passes on from its sheet, which
// names where it goes; passed back, its timeline keeps the note; Lists shows
// it waiting elsewhere, and the department filter keeps the bar's lists.
test("the order demo gives counts, passes the list on, and filters by department", async ({
  page,
}, testInfo) => {
  const l = he.app.lists;
  const one = (text: string) =>
    /one \{([^}]*)\}/.exec(text)?.[1] ?? text.replace(/\{.*\}/, "");
  await page.goto("/design/shell/lists/list-bar-order");
  await expect(
    page.getByRole("spinbutton", {
      name: l.list.givenOfIn
        .replace("{unit}", "בקבוקים")
        .replace("{label}", "יין לבן"),
    }),
  ).toHaveValue("4");
  await expect(
    page
      .getByText(
        // Counted in bottles (A3b).
        l.list.shortIn.replace("{count}", "2").replace("{unit}", "בקבוקים"),
        { exact: true },
      )
      .first(),
  ).toBeVisible();
  await page.getByRole("button", { name: l.list.pass.action }).click();
  const sheet = page.getByRole("dialog", { name: l.list.pass.title });
  await sheet.getByRole("radio", { name: /^בר/ }).check();
  await sheet
    .getByLabel(l.list.pass.note, { exact: true })
    .fill("חסר יין לבן, יגיע מחר");
  const open = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .analyze();
  expect(open.violations.map((v) => v.id)).toEqual([]);
  await sheet
    .getByRole("button", { name: l.list.pass.submit.replace("{name}", "בר") })
    .click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: l.list.pass.passed.replace("{name}", "בר") }),
  ).toBeVisible();

  // Passed back from the storeroom, with its note. A phone folds what
  // happened at the end: it opens first.
  await page.goto("/design/shell/lists/list-bar-order?state=passed");
  if (testInfo.project.name === "phone") {
    await page
      .locator("summary")
      .filter({ hasText: l.list.timeline.title })
      .filter({ visible: true })
      .click();
  }
  // It was sent to the storeroom, and passed from there to the bar.
  const [sentBefore = ""] = l.list.timeline.sent.split("{name}");
  await expect(
    page
      .getByText(
        new RegExp(
          `^${sentBefore}.+ ${l.card.to.department.replace("{name}", "מחסן")},`,
        ),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(
        l.list.timeline.note.replace(
          "{note}",
          "יין לבן יגיע מחר בבוקר. השאר כאן.",
        ),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();

  // Lists: the bar's order waits at the storeroom; the bar's lists alone.
  await page.goto("/design/shell/lists");
  await expect(
    page.getByRole("heading", { name: one(l.asked) }).filter({ visible: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: l.filter.menu
        .replace("{label}", l.filter.label)
        .replace("{name}", l.filter.all),
    })
    .filter({ visible: true })
    .click();
  await page.getByRole("menuitemradio", { name: "בר", exact: true }).click();
  await expect(page).toHaveURL(/\/design\/shell\/lists\?department=dep-bar$/);
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: /^הזמנה מהבר למחסן/ })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: /^פתיחת אולם/ })
      .filter({ visible: true }),
  ).toHaveCount(0);
});

// Photos on a list (L6), on the weekly cleaning's demo: a photo taken from the
// phone's chooser shows at once and says it was saved; removing it offers an
// undo that brings it back; a demo business says it takes none, with no way
// to take one; one past the days the business keeps photos says so; and the
// finished list shows the photo with who took it.
test("the photo demo takes a photo, removes it and brings it back", async ({
  page,
}) => {
  const l = he.app.lists.list;
  const main = page.getByRole("main");
  const label = "צילום של המטבח אחרי הניקיון";
  const photo = main.getByRole("img", {
    name: l.photo.alt.replace("{label}", label),
  });

  await page.goto("/design/shell/lists/list-weekly-cleaning");
  await expect(photo).toBeVisible();
  await expect(
    main.getByRole("button", { name: new RegExp(`^${l.photo.take}`) }),
  ).toHaveCount(0);

  await page.goto("/design/shell/lists/list-weekly-cleaning?state=photo");
  await expect(photo).toHaveCount(0);
  const take = main.getByRole("button", { name: `${l.photo.take}: ${label}` });
  await expect(take).toBeVisible();
  await expect(main.getByText(l.photo.takeHint)).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await take.click();
  await (await chooser).setFiles({
    name: "photo.jpg",
    mimeType: "image/jpeg",
    buffer: await cameraPhoto(page),
  });
  await expect(
    page.getByRole("status").filter({ hasText: l.photo.saved }),
  ).toBeVisible();
  await expect(photo).toBeVisible();
  await expect(
    main.getByRole("button", { name: `${l.photo.replace}: ${label}` }),
  ).toBeVisible();
  const taken = await new AxeBuilder({ page }).analyze();
  expect(taken.violations.map((v) => v.id)).toEqual([]);

  // The remove button goes with the photo: "ביטול" takes its focus, and
  // gives it back to the photo's remove button once the photo is back
  // (accessibility, part 8).
  const remove = main.getByRole("button", {
    name: `${l.photo.remove}: ${label}`,
  });
  await remove.click();
  const undo = page.getByRole("status").filter({ hasText: l.photo.removed });
  await expect(undo).toBeVisible();
  await expect(photo).toHaveCount(0);
  const undoButton = undo.getByRole("button", { name: he.app.manage.undo });
  await expect(undoButton).toBeFocused();
  // Bringing it back refused (the request dropped): its "ביטול", disabled
  // while it waited, has the focus back and still says what was removed;
  // the line under it says the photo didn't come back, once the focus is
  // back, and the row's own words never turn into that.
  const bringsBack = (url: URL) =>
    url.pathname === "/design/shell/lists/list-weekly-cleaning";
  await page.route(bringsBack, async (route) => {
    if (route.request().method() === "POST") await route.abort();
    else await route.fallback();
  });
  const statusWords = await noteStatusWords(page);
  await noteFocusWhenSaid(
    page,
    l.photo.undoFailed,
    "button",
    he.app.manage.undo,
  );
  await page.keyboard.press("Enter");
  const notBack = main
    .getByRole("alert")
    .filter({ hasText: l.photo.undoFailed });
  await expect(notBack).toBeVisible();
  await expect(undoButton).toBeFocused();
  await expect(undoButton).toHaveAccessibleName(undoNamed(l.photo.removed));
  expect(await focusWhenSaid(page)).toBe(true);
  expect(
    (await statusWords()).filter(({ words }) =>
      words.includes(l.photo.undoFailed),
    ),
  ).toEqual([]);
  await page.unroute(bringsBack);
  await undoButton.click();
  await expect(photo).toBeVisible();
  await expect(undo).toHaveCount(0);
  await expect(notBack).toHaveCount(0);
  await expect(remove).toBeFocused();

  await page.goto("/design/shell/lists/list-weekly-cleaning?state=demo");
  await expect(main.getByText(l.photo.demo, { exact: true })).toBeVisible();
  await expect(
    main.getByRole("button", { name: new RegExp(`^${l.photo.take}`) }),
  ).toHaveCount(0);

  await page.goto("/design/shell/lists/list-weekly-cleaning?state=gone");
  await expect(
    main.getByText(heT("app.lists.list.photo.removedAfter")),
  ).toBeVisible();
  await expect(photo).toHaveCount(0);
});

// Each item's story on the demo (L6a): the line under the fridge names who
// changed its reading last (Itay, after Noa's), with how many more changes,
// and opens the sheet that lists all three with names and times; a tick
// taken back says so on its line. The sheet is clean in both appearances, and
// on a computer the readings table's "who" opens the same story.
for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`an item's story, ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("the history demo opens an item's story from its line", async ({
      page,
    }, testInfo) => {
      const h = he.app.lists.list.history;
      const path = "/design/shell/lists/list-kitchen-opening?state=history";
      const literal = (text: string) =>
        text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const storyOf = (label: string) =>
        new RegExp(
          `^${literal(heT("app.lists.list.history.open", { label }))}:\\s`,
        );
      const main = page.getByRole("main");
      const sheet = page.getByRole("dialog", { name: h.title });

      await page.goto(path);
      // Under the item, with its time (the readings table's has none).
      const fridge = main
        .getByRole("button", { name: storyOf("מקרר ראשי") })
        .filter({ visible: true, hasText: "08:02" });
      await expect(fridge).toHaveCount(1);
      await expect(fridge).toContainText("איתי מזרחי");
      await expect(fridge).toContainText(
        heT("app.lists.list.history.more", { count: 2 }),
      );
      const surfaces = main
        .getByRole("button", { name: storyOf("ניקוי משטחי עבודה") })
        .filter({ visible: true });
      await expect(surfaces).toContainText(h.unchecked);
      await expect(surfaces).toContainText("08:08");
      await expect(surfaces).toContainText(
        heT("app.lists.list.history.more", { count: 1 }),
      );

      await fridge.click();
      await expect(sheet).toBeVisible();
      for (const text of [
        "נועה כהן",
        "07:42",
        "איתי מזרחי",
        "08:02",
        "08:05",
        "הדלת נשארה פתוחה",
      ]) {
        await expect(sheet).toContainText(text);
      }
      await expectCleanPage(page, path, true);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();

      if (testInfo.project.name === "desktop") {
        const who = main
          .getByRole("table")
          .getByRole("button", { name: storyOf("מקרר ראשי") });
        await expect(who).toContainText("איתי מזרחי");
        await expect(who).toContainText(
          heT("app.lists.list.history.more", { count: 2 }),
        );
        await who.click();
        await expect(sheet).toContainText("נועה כהן");
        await expect(sheet).toContainText("08:05");
      }
    });
  });
}

// Fixing a closed list on the demo (L6b-1): Shiran, who runs the lists, has
// "תיקון הרשימה" where opening it again was; being fixed, the list says it
// stays closed, keeps a required tick, refuses to empty a required reading
// and saves a new one at once as a fix; "סיום התיקון" says it was saved.
// Fixed, the list says so after who closed it, the item names its fixer
// with the mark the sheet repeats, and the manager's day says it too.
test("the fix demo fixes a closed list in place and marks what was fixed", async ({
  page,
}) => {
  const l = he.app.lists.list;
  const main = page.getByRole("main");
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const plain = (text: string, values: Record<string, string>) =>
    Object.entries(values).reduce(
      (out, [key, value]) => out.replaceAll(`{${key}}`, value),
      text.replaceAll(/<\/?ltr>/g, ""),
    );

  await page.goto("/design/shell/lists/list-weekly-cleaning");
  await expect(main.getByRole("button", { name: l.fix.action })).toBeVisible();
  await expect(
    main.getByRole("button", { name: l.reopen, exact: true }),
  ).toHaveCount(0);

  await page.goto("/design/shell/lists/list-kitchen-opening?state=fix");
  const card = main.getByRole("region", { name: l.fix.title });
  await expect(card).toContainText("נועה כהן");
  await expect(
    card.getByRole("button", { name: l.fix.reopenAll }),
  ).toBeVisible();
  // A required tick taken back stays ticked, and says why.
  const surfaces = main.getByRole("checkbox", { name: "ניקוי משטחי עבודה" });
  await expect(surfaces).toBeChecked();
  await surfaces.click();
  await expect(
    page.getByRole("status").filter({ hasText: l.failed.keepRequired }),
  ).toBeVisible();
  await expect(surfaces).toBeChecked();
  const freezer = main.getByLabel(l.readingOf.replace("{label}", "מקפיא"));
  await freezer.fill("");
  await freezer.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: l.failed.keepRequired }),
  ).toBeVisible();
  await expect(freezer).toHaveValue("12");
  await freezer.fill("19");
  await freezer.press("Enter");
  const story = main
    .getByRole("button", {
      name: new RegExp(
        `^${literal(heT("app.lists.list.history.open", { label: "מקפיא" }))}:\\s`,
      ),
    })
    .filter({ visible: true })
    .first();
  await expect(story).toContainText(l.fix.item);
  await page
    .getByRole("button", { name: l.fix.done })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: l.fix.saved }),
  ).toBeVisible();
  await expect(card).toHaveCount(0);
  // The keyboard is back where the fix began.
  await expect(main.getByRole("button", { name: l.fix.action })).toBeFocused();

  await page.goto("/design/shell/lists/list-kitchen-opening?state=fixed");
  const hero = main.getByRole("region", { name: l.progressLabel });
  await expect(hero).toContainText("נועה כהן");
  await expect(hero).toContainText(
    plain(he.app.lists.card.fixed, { time: "08:10" }),
  );
  const fixed = main
    .getByRole("button", {
      name: new RegExp(
        `^${literal(heT("app.lists.list.history.open", { label: "מקפיא" }))}:\\s`,
      ),
    })
    .filter({ visible: true, hasText: "08:10" });
  await expect(fixed).toHaveCount(1);
  await expect(fixed).toContainText(l.fix.item);
  await expect(fixed).toContainText("שירן");
  await fixed.click();
  const sheet = page.getByRole("dialog", { name: l.history.title });
  await expect(sheet).toContainText(l.fix.badge);
  await expect(sheet).toContainText("נועה כהן");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await page.goto("/design/shell/lists/today?state=fixed");
  await expect(
    main
      .getByText(plain(he.app.lists.card.fixed, { time: "08:10" }))
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    main
      .getByText(new RegExp(`·\\s${literal(l.readings.fixed)}$`))
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// Fixing closed lists at view (L6b-2), for Omer of the kitchen, in "עובד
// בכיר": the hero says until when, a day after Noa closed it; being fixed,
// the card has no way to open it again for everyone, and a required reading
// refused empty says to ask whoever runs the lists. His fix is his.
test("the fix demo for a role given fixing closed lists fixes for a day, never opening it for everyone", async ({
  page,
}) => {
  const l = he.app.lists.list;
  const main = page.getByRole("main");
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const plain = (text: string, values: Record<string, string>) =>
    Object.entries(values).reduce(
      (out, [key, value]) => out.replaceAll(`{${key}}`, value),
      text.replaceAll(/<\/?ltr>/g, ""),
    );
  const path = "/design/shell/lists/list-kitchen-opening?state=fix-worker";

  await page.goto(path);
  const hero = main.getByRole("region", { name: l.progressLabel });
  await expect(hero).toContainText("נועה כהן");
  await expect(hero).toContainText(
    plain(l.fix.untilOn, { date: "4.11", time: "08:05" }),
  );
  await expect(
    main.getByRole("button", { name: l.reopen, exact: true }),
  ).toHaveCount(0);
  await expectCleanPage(page, path);

  await main.getByRole("button", { name: l.fix.action }).click();
  const card = main.getByRole("region", { name: l.fix.title });
  await expect(card).toContainText("נועה כהן");
  await expect(card.getByRole("button", { name: l.fix.reopenAll })).toHaveCount(
    0,
  );
  const freezer = main.getByLabel(l.readingOf.replace("{label}", "מקפיא"));
  await freezer.fill("");
  await freezer.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: l.failed.keepRequiredAsk }),
  ).toBeVisible();
  await expect(freezer).toHaveValue("12");
  await freezer.fill("19");
  await freezer.press("Enter");
  const story = main
    .getByRole("button", {
      name: new RegExp(
        `^${literal(heT("app.lists.list.history.open", { label: "מקפיא" }))}:\\s`,
      ),
    })
    .filter({ visible: true })
    .first();
  await expect(story).toContainText(l.fix.item);
  await expect(story).toContainText("עומר אזולאי");
  await expectCleanPage(page, path);
});

// "עוד אפשר לתקן" (L6b-2): Noa, given fixing closed lists, has yesterday's
// opening, which she closed, after today's closed lists, while its day
// lasts; without it there is no such section.
test("the lists demo keeps yesterday's closed list to fix for whoever may", async ({
  page,
}) => {
  const main = page.getByRole("main");
  const title = heT("app.lists.fixable.title", { count: 1 });
  // Yesterday's opening, apart from this morning's of the same name.
  const yesterday = main
    .locator('a[href$="/lists/list-kitchen-opening-mon"]')
    .filter({ visible: true });
  await page.goto("/design/shell/lists/worker?state=fixable");
  await expect(
    main
      .getByRole("heading", { level: 2, name: title })
      .filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    main.getByText(he.app.lists.fixable.hint).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(yesterday).toHaveCount(1);
  // It says the day it closed, beside today's of the same name, and until
  // when it can be fixed, this morning.
  const plain = (text: string, values: Record<string, string>) =>
    Object.entries(values).reduce(
      (out, [key, value]) => out.replaceAll(`{${key}}`, value),
      text.replaceAll(/<\/?ltr>/g, ""),
    );
  await expect(
    main
      .getByText(
        plain(he.app.lists.card.finishedByOn, {
          date: "2.11",
          time: "08:20",
          name: "נועה כהן",
        }),
      )
      .filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    main
      .getByText(plain(he.app.lists.list.fix.until, { time: "08:20" }))
      .filter({ visible: true }),
  ).toHaveCount(1);
  await page.goto("/design/shell/lists/worker");
  await expect(
    main.getByRole("heading", { level: 1 }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(main.getByText(title)).toHaveCount(0);
  await expect(yesterday).toHaveCount(0);
});

// Orel's case on the roles twin (L6b-2): "עובד בכיר" keeps lists at view
// with "תיקון רשימות שנסגרו" on, marked "שונה" against workers. The switch
// changes at view, with its own toast and undo; raising lists to edit holds
// it, on and locked, "כלול בעריכה", and says only what raising always said.
// Nothing is stored.
test("the roles demo gives a senior role fixing closed lists at view, which edit covers", async ({
  page,
}, testInfo) => {
  const r = he.app.manage.roles;
  const lists = he.modules.lists.name;
  const senior = "עובד בכיר";
  const main = page.getByRole("main");
  const fix = (role: string) =>
    main
      .getByRole("switch", {
        name: heT("app.manage.roles.extraLabel", {
          extra: r.extras.lists.fix.label,
          role,
        }),
      })
      .filter({ visible: true });
  const level = heT("app.manage.roles.levelLabel", {
    area: lists,
    role: senior,
  });
  const covered = main
    .getByText(r.coveredByEdit, { exact: true })
    .filter({ visible: true });
  const toast = (text: string) =>
    main.getByRole("status").filter({ hasText: text });

  const path = "/design/shell/manage/roles?state=senior&role=senior";
  await page.goto(path);
  await expectLevel(page, level, r.levels.view);
  await expect(fix(senior)).toHaveAttribute("aria-checked", "true");
  await expect(fix(senior)).toBeEnabled();
  if (testInfo.project.name === "desktop") {
    // Workers start without it, live at view; managers hold it with edit.
    await expect(fix(he.app.team.roles.worker)).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await expect(fix(he.app.team.roles.worker)).toBeEnabled();
    await expect(fix(he.app.team.roles.manager)).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(fix(he.app.team.roles.manager)).toBeDisabled();
  }
  await expectCleanPage(page, path);

  await fix(senior).click();
  await expect(fix(senior)).toHaveAttribute("aria-checked", "false");
  const off = toast(
    heT("app.manage.roles.done.extraOff", {
      role: senior,
      extra: r.extras.lists.fix.phrase,
    }),
  );
  await expect(off).toBeVisible();
  await off.getByRole("button", { name: he.app.manage.undo }).click();
  await expect(toast(r.done.undone)).toBeVisible();
  await expect(fix(senior)).toHaveAttribute("aria-checked", "true");

  const coveredBefore = await covered.count();
  await chooseLevel(page, level, r.levels.edit);
  await expectLevel(page, level, r.levels.edit);
  await expect(fix(senior)).toHaveAttribute("aria-checked", "true");
  await expect(fix(senior)).toBeDisabled();
  await expect(covered).toHaveCount(coveredBefore + 1);
  await expect(
    toast(
      heT("app.manage.roles.done.editWith", {
        role: senior,
        area: lists,
        extras: r.extras.lists.send.phrase,
      }),
    ),
  ).toBeVisible();
  await expectCleanPage(page, path);
});

// In a demo business, which takes no photos (L6), the template editor keeps a
// photo item optional, so its list can still be finished: "חובה" is off and
// still, and the sheet says why, for an item already there and a new one.
test("the template demo keeps a photo item optional in a demo business", async ({
  page,
}) => {
  const l = he.app.lists;
  const label = "צילום של המטבח אחרי הניקיון";
  await page.goto("/design/shell/lists/templates/t-weekly-cleaning?state=demo");
  await page.getByRole("button", { name: new RegExp(`^${label}`) }).click();
  const sheet = page.getByRole("dialog", { name: label });
  const required = sheet.getByRole("switch", {
    name: l.items.required,
    exact: true,
  });
  await expect(required).toBeDisabled();
  await expect(required).toHaveAttribute("aria-checked", "false");
  await expect(sheet.getByText(l.items.photoOptional)).toBeVisible();
  const open = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .analyze();
  expect(open.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await page.getByRole("button", { name: l.items.add, exact: true }).click();
  const added = page.getByRole("dialog", { name: l.items.newTitle });
  await expect(
    added.getByRole("switch", { name: l.items.required, exact: true }),
  ).toBeEnabled();
  await added
    .getByRole("button", { name: l.items.kinds.photo, exact: true })
    .click();
  await expect(
    added.getByRole("switch", { name: l.items.required, exact: true }),
  ).toBeDisabled();
  await expect(added.getByText(l.items.photoOptional)).toBeVisible();
});

// The pay demo's wage (payroll P4): under the minimum warns in words and
// still saves, and the sheet's button says from when.
test("the pay demo sets a wage, and warns under the minimum", async ({
  page,
}) => {
  await page.goto("/design/shell/clock/pay/noa");
  await page
    .getByRole("button", { name: he.app.pay.wage.change })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(he.app.pay.wage.sheet.amount).fill("30");
  const warning = heT.markup("app.pay.wage.warning", {
    ltr: (chunks: string) => chunks,
    band: "adult",
    from: "1.4.2026",
    minimum: "35.40 ₪",
  });
  await expect(sheet.getByText(warning)).toBeVisible();
  // The sheet hides the page from screen readers, heading and all: axe alone.
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await sheet
    .getByRole("button", {
      name: heT("app.pay.wage.sheet.save", { date: "1.11" }),
    })
    .click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole("status").filter({
      hasText: heT("app.pay.wage.done", { date: "1.11.2026" }),
    }),
  ).toBeVisible();
});

// Everyone's details for payroll on one screen (closing the pilot, PR 22),
// on the twin, whose saves read the row by the app's own rules and store
// nothing: in one press of two rows, what is wrong in one is said under its
// field, which takes the keyboard, with nothing of that row sent, while the
// other saves; Enter in that field, which keeps the keyboard, has the
// announcer say why, each time, and the toast's same sentence said again;
// Maya's number and wage save together; and a wage saved reads as set, with
// no way back here, the keyboard on the title. The real screen's saves are
// in e2e/pay-details.spec.ts.
test("the pay demo's details for everyone: a wrong number said on its row while another saves, then the row saved", async ({
  page,
}, testInfo) => {
  const ev = he.app.pay.everyone;
  const desktop = testInfo.project.name === "desktop";
  const MAYA = "מאיה פרץ";
  const NOA = "נועה כהן";
  const fieldOf = (name: string, kind: "number" | "wage") =>
    desktop
      ? page.getByRole("textbox", {
          name: heT(
            kind === "number"
              ? "app.pay.everyone.numberOf"
              : "app.pay.everyone.wageOf",
            { name },
          ),
          exact: true,
        })
      : page.getByRole("group", { name, exact: true }).getByRole("textbox", {
          name: kind === "number" ? ev.number : ev.wage,
          exact: true,
        });
  const field = (kind: "number" | "wage") => fieldOf(MAYA, kind);
  const save = (count: number) =>
    page.getByRole("button", {
      name: heT("app.pay.everyone.save", { count }),
      exact: true,
    });
  await page.goto("/design/shell/clock/pay/details");
  await expect(
    page.getByRole("heading", { level: 1, name: ev.title }),
  ).toBeVisible();
  await expect(save(0)).toBeDisabled();

  // A space in Maya's number: said under it, and nothing of hers goes;
  // Noa's new number, in the same press, saves.
  await field("number").fill("10 4");
  await field("wage").fill("34");
  await fieldOf(NOA, "number").fill("999");
  await save(2).click();
  await expect(field("number")).toHaveAttribute("aria-invalid", "true");
  await expect(field("number")).toBeFocused();
  await expect(
    page.getByText(he.app.pay.details.errors.number).filter({ visible: true }),
  ).toBeVisible();
  const mixed = page
    .getByRole("status")
    .filter({ hasText: heT("app.pay.everyone.failed", { count: 1 }) });
  await expect(mixed).toBeVisible();
  await expect(mixed).toContainText(
    heT("app.pay.everyone.done", { count: 1, name: NOA }),
  );
  await expect(fieldOf(NOA, "number")).toHaveValue("999");
  await expect(fieldOf(NOA, "number")).not.toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expectCleanPage(page, "/design/shell/clock/pay/details");

  // Enter in her field, which keeps the keyboard: nothing goes, the page's
  // announcer says why at once, and the field leaves it out of its
  // description while it has the focus, so it isn't said twice; the toast
  // says the Enter's own sentence.
  const why = he.app.pay.details.errors.number;
  const refused = heT("app.pay.everyone.failed", { count: 1 });
  const assertive = announcer(page, "assertive");
  await heardSoFar(assertive);
  await field("number").press("Enter");
  await expect(saidSince(assertive, why)).toHaveCount(1);
  await expect(mixed).toHaveText(refused);
  await expect(field("number")).toBeFocused();
  await expect(field("number")).toHaveAttribute("aria-invalid", "true");
  await expect(field("number")).not.toHaveAccessibleDescription(why);
  // Again: why is said again, and the toast's same sentence is a new line
  // of its own, which its live region says again.
  await mixed
    .locator("span")
    .first()
    .evaluate((words) => words.setAttribute("data-said", ""));
  await pastSameWords(page);
  await heardSoFar(assertive);
  await field("number").press("Enter");
  await expect(saidSince(assertive, why)).toHaveCount(1);
  await expect(mixed.locator("[data-said]")).toHaveCount(0);
  await expect(mixed.locator("span").first()).toHaveText(refused);
  // Once the focus leaves her field, its description says why again.
  await fieldOf(NOA, "number").focus();
  await expect(field("number")).toHaveAccessibleDescription(why);

  // Fixed: both save, and the row reads them.
  await field("number").fill("104");
  await expect(field("number")).not.toHaveAttribute("aria-invalid", "true");
  await save(1).click();
  const done = page.getByRole("status").filter({
    hasText: heT("app.pay.everyone.done", { count: 1, name: MAYA }),
  });
  await expect(done).toBeVisible();
  await expect(done.getByRole("button")).toHaveCount(0);
  // Nothing left to press: the keyboard goes to the title.
  await expect(
    page.getByRole("heading", { level: 1, name: ev.title }),
  ).toBeFocused();
  await expect(field("number")).toHaveValue("104");
  await expect(field("wage")).toHaveCount(0);
  await expect(
    page
      .getByText(
        heT.markup("app.pay.wage.perHour", {
          ltr: (chunks: string) => chunks,
          amount: "34.00 ₪",
        }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByText(ev.state.saved).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(save(0)).toBeDisabled();
});

// While a press on the details twin saves (its saves held on the way), the
// person goes on to another row: the press takes the keyboard from nothing
// they went on to. Numbers saved come back with "ביטול", which never takes
// it from there (their next Enter would press it); a row refused never
// takes it back; and what "ביטול" did is drawn, and said, before a press
// made meanwhile says its own.
test("the pay demo's details leave the keyboard where the person went on to while a press saves", async ({
  page,
}, testInfo) => {
  const ev = he.app.pay.everyone;
  const desktop = testInfo.project.name === "desktop";
  const MAYA = "מאיה פרץ";
  const NOA = "נועה כהן";
  const YOAV = "יואב לוי";
  const path = "/design/shell/clock/pay/details";
  const fieldOf = (name: string) =>
    desktop
      ? page.getByRole("textbox", {
          name: heT("app.pay.everyone.numberOf", { name }),
          exact: true,
        })
      : page.getByRole("group", { name, exact: true }).getByRole("textbox", {
          name: ev.number,
          exact: true,
        });
  const save = (count: number) =>
    page.getByRole("button", {
      name: heT("app.pay.everyone.save", { count }),
      exact: true,
    });
  const status = (words: string) =>
    page.getByRole("status").filter({ hasText: words });
  await page.goto(path);
  await expect(
    page.getByRole("heading", { level: 1, name: ev.title }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  const cameIn = await noteStatusWords(page);
  // Each save waits on its way until the test lets it go.
  let letGo = () => {};
  let held = Promise.resolve();
  const hold = () => {
    held = new Promise<void>((resolve) => {
      letGo = resolve;
    });
  };
  const onPath = (url: URL) => url.pathname === path;
  await page.route(onPath, async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  const yoav = fieldOf(YOAV);
  try {
    // Noa's number saved by the dock while the person went on to Yoav's
    // row, nothing typed there yet: "ביטול" is offered, and the keyboard
    // stays in his field.
    await fieldOf(NOA).fill("999");
    hold();
    await save(1).click();
    await expect(save(1)).toHaveAttribute("aria-busy", "true");
    await yoav.focus();
    letGo();
    const noaSaved = status(
      heT("app.pay.everyone.done", { count: 1, name: NOA }),
    );
    await expect(noaSaved.getByRole("button", { name: ev.undo })).toBeVisible();
    await pastDrawing(page);
    await expect(yoav).toBeFocused();

    // A press with Maya's number refused, while the person went on to
    // Yoav's row: her field is marked, and the keyboard stays with him.
    await fieldOf(MAYA).fill("10 4");
    await fieldOf(NOA).fill("888");
    hold();
    await save(2).click();
    await expect(save(2)).toHaveAttribute("aria-busy", "true");
    await yoav.focus();
    letGo();
    const mixed = status(heT("app.pay.everyone.failed", { count: 1 }));
    await expect(mixed).toContainText(
      heT("app.pay.everyone.done", { count: 1, name: NOA }),
    );
    await expect(fieldOf(MAYA)).toHaveAttribute("aria-invalid", "true");
    await pastDrawing(page);
    await expect(yoav).toBeFocused();

    // "ביטול" on its way, and Enter in Yoav's row meanwhile: his row goes
    // once the way back is done, and what the way back did is drawn first.
    hold();
    await mixed.getByRole("button", { name: ev.undo }).click();
    await yoav.fill("7");
    await yoav.press("Enter");
    letGo();
    await expect(
      status(heT("app.pay.everyone.done", { count: 1, name: YOAV })),
    ).toBeVisible();
    expect((await cameIn()).some((one) => one.words.includes(ev.undone))).toBe(
      true,
    );
    await expect(yoav).toBeFocused();
  } finally {
    letGo();
    await page.unroute(onPath);
  }
});

// Tab through the details twin's rows on a phone and a tablet, from the
// title: every name and field it reaches comes into view clear of the dock
// and the tab bar floating over the page's bottom (WCAG 2.4.11), the page
// scrolling up to it where it would sit under them. The browser counts
// nothing fixed over the page, so before, a field already on screen under
// the dock stayed there.
test("the pay demo's details bring each row Tab reaches clear of the dock", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === "desktop",
    "A desktop's dock is in its corner, beside the table.",
  );
  const ev = he.app.pay.everyone;
  const width = page.viewportSize()?.width ?? 390;
  await page.setViewportSize({ width, height: 600 });
  await page.goto("/design/shell/clock/pay/details");
  const title = page.getByRole("heading", { level: 1, name: ev.title });
  await expect(title).toBeVisible();
  const dock = page.getByRole("button", {
    name: heT("app.pay.everyone.save", { count: 0 }),
    exact: true,
  });
  await expect(dock).toBeVisible();
  await title.focus();
  let reached = 0;
  for (let press = 0; press < 40; press += 1) {
    await page.keyboard.press("Tab");
    const what = await page.evaluate(() => {
      const active = document.activeElement;
      return active instanceof HTMLElement && active.dataset.row
        ? `${active.tagName.toLowerCase()} ${active.dataset.row}`
        : null;
    });
    if (what === null) {
      if (reached > 0) break;
      continue;
    }
    reached += 1;
    await expect
      .poll(
        async () => {
          const top = (await dock.boundingBox())?.y ?? 0;
          const bottom = await page.evaluate(
            () => document.activeElement?.getBoundingClientRect().bottom ?? 0,
          );
          return Math.round(top - bottom);
        },
        { message: what },
      )
      .toBeGreaterThanOrEqual(0);
  }
  expect(reached, "no row of the twin reached").toBeGreaterThan(2);
});

// The pay demo's details (payroll P5): a start copied from joining is marked,
// a minor's birth date says what it makes of her age and is never kept, and
// a period that overlaps another is refused in words.
test("the pay demo's details: a joined start, a birth date, and periods that never overlap", async ({
  page,
}) => {
  const d = he.app.pay.details;
  const parts = he.app.pay.dateParts;
  await page.goto("/design/shell/clock/pay/noa");
  await expect(
    page.getByText(d.joined).filter({ visible: true }).first(),
  ).toBeVisible();

  await page.goto("/design/shell/clock/pay/maya");
  await expect(
    page.getByText(d.numberMissing, { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: d.edit })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog", {
    name: heT("app.pay.details.sheet.title", { name: "מאיה פרץ" }),
  });
  const birth = sheet.getByRole("group", { name: d.sheet.birth });
  await birth.getByLabel(parts.day, { exact: true }).fill("15");
  await birth.getByLabel(parts.month, { exact: true }).fill("4");
  await birth.getByLabel(parts.year, { exact: true }).fill("2009");
  await expect(
    sheet.getByText(
      heT.markup("app.pay.details.sheet.birthYouth", {
        ltr: (chunks: string) => chunks,
        until: "4.2027",
      }),
    ),
  ).toBeVisible();
  // The sheet hides the page from screen readers, heading and all: axe alone.
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await sheet.getByRole("button", { name: d.sheet.save }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: d.done }),
  ).toBeVisible();

  // Yoav worked here from June to December 2024: October 2024 overlaps.
  await page.goto("/design/shell/clock/pay/yoav");
  await page
    .getByRole("button", { name: d.addPeriod })
    .filter({ visible: true })
    .click();
  const period = page.getByRole("dialog", {
    name: heT("app.pay.details.period.titleNew", { name: "יואב לוי" }),
  });
  const from = period.getByRole("group", { name: d.period.from });
  await from.getByLabel(parts.day, { exact: true }).fill("1");
  await from.getByLabel(parts.month, { exact: true }).fill("10");
  await from.getByLabel(parts.year, { exact: true }).fill("2024");
  const to = period.getByRole("group", { name: d.period.to });
  await to.getByLabel(parts.day, { exact: true }).fill("31");
  await to.getByLabel(parts.month, { exact: true }).fill("10");
  await to.getByLabel(parts.year, { exact: true }).fill("2024");
  await period.getByRole("button", { name: d.period.save }).click();
  await expect(
    period.getByText(
      heT("app.pay.details.period.errors.overlap", { name: "יואב לוי" }),
    ),
  ).toBeVisible();
});

// The pay demo by the hours engine (payroll P7): Yoav's election day not
// worked is paid, with what to check; Maya's short breaks are in words; the
// way it is worked out opens in a sheet, with how each of Yoav's weeks was
// read, and the clock's own estimate has the worker's words, without them.
test("the pay demo's rates: a day not worked paid, remarks in words, and how it is worked out", async ({
  page,
}) => {
  const p = he.app.pay;
  const flat = (key: Parameters<typeof heT.markup>[0], values = {}) =>
    heT.markup(key, { ltr: (chunks: string) => chunks, ...values });
  await page.goto("/design/shell/clock/pay/yoav");
  await expect(
    page
      .getByText(
        flat("app.pay.holidayPay.oneOff", {
          day: he.modules.time_clock.oneOffRestDays.knesset_2026,
          date: "27.10",
        }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(heT("app.pay.holidayPay.checks.wasScheduled", { form: "m" }))
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByText(p.estimate.label, { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await page
    .getByRole("button", { name: p.method.open })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog", { name: p.method.title });
  await expect(sheet.getByText(p.method.weeks.title)).toBeVisible();
  // The sheet hides the page from screen readers, heading and all: axe alone.
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await sheet.getByRole("button", { name: p.method.close }).click();
  await expect(sheet).toBeHidden();

  // Without amounts: the rates stay, and no estimate.
  await page.goto("/design/shell/clock/pay/yoav?estimate=off");
  await expect(
    page.getByText(p.estimate.offShort).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    page.getByText(p.estimate.label, { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);

  // The month's card names Maya's short breaks, first of the minors.
  await page.goto("/design/shell/clock/pay");
  await expect(
    page
      .getByText(
        flat("modules.time_clock.payroll.flags.minorBreak", {
          date: "1.10",
          minutes: 30,
        }),
      )
      .first(),
  ).toBeVisible();

  // The clock: Noa's own month, before tax, and the way it is worked out
  // without what waits for an accountant.
  await page.goto("/design/shell/clock");
  await expect(
    page.getByText(he.app.clock.ownPay.label, { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: p.method.open }).click();
  const own = page.getByRole("dialog", { name: p.method.title });
  await expect(own.getByText(p.method.excluded)).toBeVisible();
  await expect(own.getByText(p.method.readings)).toHaveCount(0);
  await page.goto("/design/shell/clock?estimate=off");
  await expect(
    page.getByText(he.app.clock.ownPay.label, { exact: true }),
  ).toHaveCount(0);
});

// What the hours list counts and what the rates leave out agree in words: a
// shift still open is said apart, holiday pay is listed where it is counted,
// and "nothing to check" waits for both shifts and remarks.
test("the pay demo says what it counts: open shifts, holiday pay and remarks", async ({
  page,
}) => {
  const p = he.app.pay;
  const flat = (key: Parameters<typeof heT.markup>[0], values = {}) =>
    heT.markup(key, { ltr: (chunks: string) => chunks, ...values });
  // Shiran's shift left open: in the month's hours, not yet in the rates.
  await page.goto("/design/shell/clock/pay");
  await expect(
    page
      .getByText(heT("app.pay.beforePayroll.open", { count: 1 }))
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await page.goto("/design/shell/clock/pay/shiran");
  await expect(
    page
      .getByText(heT("app.pay.beforePayroll.open", { count: 1 }))
      .filter({ visible: true }),
  ).toHaveCount(1);

  // Yoav's election day not worked is in his remarks, where it is counted.
  await page.goto("/design/shell/clock/pay/yoav");
  await expect(
    page
      .getByText(
        flat("app.pay.remarks.oneOff", {
          day: he.modules.time_clock.oneOffRestDays.knesset_2026,
          date: "27.10",
        }),
      )
      .filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    page.getByText(p.remarks.none).filter({ visible: true }),
  ).toHaveCount(0);

  // Every shift approved and closed, remarks still to check: the hero names
  // the people and the remarks, and no "nothing to check".
  await page.goto("/design/shell/today/accountant?state=checked");
  const escapeText = (text: string) =>
    text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const people = escapeText(heT("app.pay.captionParts.people", { count: 4 }));
  const remarks = escapeText(
    heT("app.pay.captionParts.remarks", { count: 2 }),
  ).replace("2", "\\d+");
  await expect(
    page.getByText(new RegExp(`^${people} · ${remarks}$`)),
  ).toBeVisible();
  await expect(
    page.getByText(new RegExp(escapeText(p.captionParts.nothing))),
  ).toHaveCount(0);

  // At work, Noa's own card says the shift she is in counts once it ends.
  await page.goto("/design/shell/clock?state=working");
  await expect(
    page.getByText(heT("app.clock.ownPay.openShift", { count: 1 })),
  ).toBeVisible();
});

// The pay demo's people drawn once, from one compact copy (fix F3). On a
// tablet a row shows its person beside the list at once, the address
// keeping what else it says (the demo's own `estimate`): with amounts off,
// no estimate beside the list either.
test("the pay demo's tablet shows a person beside the list, the address keeping its state", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "the tablet's column");
  const p = he.app.pay;
  const main = page.getByRole("main");
  const column = main.locator("section");
  const yoav = main.locator(
    'a[href="/design/shell/clock/pay/yoav?month=2026-10"]:not(section a)',
  );
  // Noa, the first, is beside the list once the page knows it is there.
  const ready = () =>
    expect(main.locator('a[aria-current="true"]:not(section a)')).toHaveText(
      /נועה כהן/,
    );

  await page.goto("/design/shell/clock/pay");
  await ready();
  await yoav.click();
  await expect(page).toHaveURL(/\/design\/shell\/clock\/pay\?person=yoav$/);
  await expect(column.getByRole("heading", { level: 2 })).toHaveText(
    "יואב לוי",
  );
  await expect(
    column.getByText(p.estimate.label, { exact: true }),
  ).toBeVisible();

  await page.goto("/design/shell/clock/pay?estimate=off");
  await ready();
  await yoav.click();
  await expect(page).toHaveURL(/\?estimate=off&person=yoav$/);
  await expect(column.getByRole("heading", { level: 2 })).toHaveText(
    "יואב לוי",
  );
  await expect(column.getByText(p.estimate.label, { exact: true })).toHaveCount(
    0,
  );
  await expectCleanPage(page, "/design/shell/clock/pay?estimate=off");
});

// And on a desktop the sheet over the table holds the person's days, from
// what the page holds.
test("the pay demo's desktop sheet holds a person's days", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the desktop's table");
  await page.goto("/design/shell/clock/pay");
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /^נועה כהן/ })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog", { name: "נועה כהן" });
  await expect(sheet).toBeVisible();
  await expect(
    sheet.getByText(
      heT("app.pay.day.corrected", {
        name: "שירן הדגמה",
        note: "שכחה לצאת",
      }),
    ),
  ).toBeVisible();
  await expect(sheet.getByText("09:00–17:00").first()).toBeVisible();
  // The sheet hides the page from screen readers, heading and all: axe alone.
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

// The file for payroll on the demo (payroll P8): the main action downloads
// the demo's October, four sheets right to left, and says when the last file
// went out, warned once the hours changed since.
test("the pay demo's file: its action, what it holds, and the workbook", async ({
  page,
}, testInfo) => {
  const f = he.app.pay.file;
  await page.goto("/design/shell/clock/pay?file=changed");
  const action = page.getByRole("link", { name: f.download });
  await expect(action).toBeVisible();
  await expect(action).toHaveAttribute(
    "href",
    "/design/shell/clock/pay/export?month=2026-10",
  );
  await expect(page.getByText(f.what).filter({ visible: true })).toBeVisible();
  const changed = heT.markup("app.pay.file.changed", {
    ltr: (chunks: string) => chunks,
    month: "אוקטובר 2026",
    date: "3.11",
    time: "10:00",
  });
  await expect(page.getByText(changed).filter({ visible: true })).toBeVisible();

  if (testInfo.project.name !== "desktop") return;
  const download = page.waitForEvent("download");
  await action.click();
  const file = await download;
  const bytes = readFileSync(await file.path());
  const { sheets, strings } = readWorkbook(unzip(bytes));
  expect(sheets.map((sheet) => sheet.name)).toEqual([
    f.sheets.summary,
    f.sheets.daily,
    f.sheets.check,
    f.sheets.about,
  ]);
  for (const sheet of sheets) expect(sheet.xml).toContain('rightToLeft="1"');
  expect(strings).toContain("אוקטובר 2026");
  // Noa's payroll number stays text, and her correction keeps its reason.
  expect(strings).toContain("102");
  expect(strings).toContain("שכחה לצאת");
});

// Closing a month on the demo (payroll P9): the owner closes October beside
// its file, with no "are you sure"; once closed, the header says when and by
// whom, a day changed since says where it goes, and reopening asks why. A
// manager reads it closed, with nothing to press; the month after a closed
// and changed one has its differences in its file, even with no hours of its
// own; a wage can't start in a closed month, and the sheet says from when.
test("the pay demo closes a month, says so, and reopens it with a reason", async ({
  page,
}, testInfo) => {
  const c = he.app.pay.close;
  const r = he.app.pay.reopen;
  const flat = (key: Parameters<typeof heT.markup>[0], values = {}) =>
    heT.markup(key, { ltr: (chunks: string) => chunks, ...values });

  // Ended and not closed: the file first, closing beside it, and what then.
  await page.goto("/design/shell/clock/pay");
  await expect(
    page.getByRole("link", { name: he.app.pay.file.download }),
  ).toBeVisible();
  const close = page.getByRole("button", { name: c.action });
  await expect(close).toBeVisible();
  await expect(page.getByText(c.hint).filter({ visible: true })).toBeVisible();
  await close.click();
  await expect(
    page.getByRole("status").filter({
      hasText: heT("app.pay.close.done", { month: "אוקטובר 2026" }),
    }),
  ).toBeVisible();

  // Closed by Galit: the header says so, and closing gives way to reopening.
  await page.goto("/design/shell/clock/pay?close=closed");
  await expect(
    page
      .getByText(
        flat("app.pay.close.closedBy", { date: "3.11", name: "גלית הדגמה" }),
      )
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: c.action })).toHaveCount(0);
  await expect(page.getByText(c.hint)).toHaveCount(0);
  await page.getByRole("button", { name: r.action }).click();
  const sheet = page.getByRole("dialog", {
    name: heT("app.pay.reopen.title", { month: "אוקטובר 2026" }),
  });
  await expect(sheet).toBeVisible();
  // The sheet hides the page from screen readers, heading and all: axe alone.
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  // A reason is needed, said under its field.
  await sheet.getByRole("button", { name: r.save }).click();
  await expect(sheet.getByText(r.reasonNeeded)).toBeVisible();
  await sheet.getByLabel(r.reason).fill("חסרה משמרת של יואב");
  await sheet.getByRole("button", { name: r.save }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole("status").filter({
      hasText: heT("app.pay.reopen.done", { month: "אוקטובר 2026" }),
    }),
  ).toBeVisible();

  // A day changed since it closed: it goes into November's file.
  await page.goto("/design/shell/clock/pay?close=changed");
  await expect(
    page
      .getByText(heT("app.pay.diff.changed", { count: 1, next: "נובמבר 2026" }))
      .filter({ visible: true }),
  ).toBeVisible();

  // A manager with pay access reads it closed, and presses nothing.
  await page.goto("/design/shell/clock/pay?close=manager");
  await expect(
    page
      .getByText(
        flat("app.pay.close.closedBy", { date: "3.11", name: "גלית הדגמה" }),
      )
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: r.action })).toHaveCount(0);
  await expect(page.getByRole("button", { name: c.action })).toHaveCount(0);

  // September closed and changed: October's file says it holds them, and
  // the demo's file does.
  const inFile = heT("app.pay.diff.inFile", {
    month: "ספטמבר 2026",
    count: 2,
  });
  const sheetsOf = async (href: string) => {
    const response = await page.request.get(href);
    expect(response.ok()).toBe(true);
    return readWorkbook(unzip(await response.body())).sheets.map(
      (one) => one.name,
    );
  };
  const names = he.app.pay.file.sheets;
  const withDifferences = [
    names.summary,
    names.daily,
    names.check,
    names.differences,
    names.about,
  ];
  await page.goto("/design/shell/clock/pay?close=before");
  await expect(page.getByText(inFile).filter({ visible: true })).toBeVisible();
  const before = page.getByRole("link", { name: he.app.pay.file.download });
  await expect(before).toHaveAttribute(
    "href",
    "/design/shell/clock/pay/export?close=before&month=2026-10",
  );
  if (testInfo.project.name === "desktop") {
    expect(
      await sheetsOf(
        "/design/shell/clock/pay/export?close=before&month=2026-10",
      ),
    ).toEqual(withDifferences);
    expect(
      await sheetsOf("/design/shell/clock/pay/export?month=2026-10"),
    ).not.toContain(names.differences);
  }

  // An October with no hours of its own still has its file, for them.
  await page.goto("/design/shell/clock/pay?close=empty");
  await expect(
    page
      .getByText(heT("app.pay.empty.title", { month: "אוקטובר 2026" }))
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByText(inFile).filter({ visible: true })).toBeVisible();
  const empty = page.getByRole("link", { name: he.app.pay.file.download });
  await expect(empty).toBeVisible();
  await expect(empty).toHaveAttribute(
    "href",
    "/design/shell/clock/pay/export?close=empty&month=2026-10",
  );
  await expect(page.getByRole("button", { name: c.action })).toHaveCount(0);
  if (testInfo.project.name === "desktop") {
    expect(
      await sheetsOf(
        "/design/shell/clock/pay/export?close=empty&month=2026-10",
      ),
    ).toEqual(withDifferences);
  }

  // A wage can't start in the closed month, in words, and the sheet says
  // from when it may.
  await page.goto("/design/shell/clock/pay/noa?close=closed");
  await page
    .getByRole("button", { name: he.app.pay.wage.change })
    .filter({ visible: true })
    .click();
  const wage = page.getByRole("dialog");
  await expect(
    wage.getByText(
      flat("app.pay.wage.sheet.fromHintClosed", {
        month: "אוקטובר 2026",
        date: "1.11.2026",
      }),
    ),
  ).toBeVisible();
  await wage.getByLabel(he.app.pay.wage.sheet.amount).fill("40");
  await wage.getByLabel(he.app.pay.wage.sheet.from).fill("2026-10-15");
  await wage.getByRole("button", { name: /^שמירת השכר/ }).click();
  await expect(
    wage.getByText(he.app.pay.wage.errors.from.closed),
  ).toBeVisible();
});

// A template's times in the editor's demo (lists L4): a saved time says when
// it is sent next, a paused one says so, and a time added in its sheet, here
// one that follows a shift, saves itself and says when it goes; the sheet is
// clean. The manager's day leads to a list from its table, late first, and
// the week on top opens a day of the history.
test("the times demo adds a time by a shift, and the day's overview reads its history", async ({
  page,
}) => {
  const ls = he.app.lists.schedules;
  const lo = he.app.lists.overview;
  await page.goto("/design/shell/lists/templates/t-kitchen-opening");
  // Tuesday at 08:12: today's opening went at 07:30, the next is tomorrow.
  await expect(
    page.getByRole("button", { name: /07:30/ }).filter({ hasText: "עד" }),
  ).toContainText(ls.next.tomorrow.replace("<ltr>{time}</ltr>", "07:30"));

  await page.getByRole("button", { name: ls.add, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: ls.sheet.newTitle });
  await sheet
    .getByRole("button", { name: ls.sheet.anchors.shift, exact: true })
    .click();
  await expect(
    sheet
      .getByRole("button", { name: new RegExp(`^${ls.sheet.shift}`) })
      .first(),
  ).toBeVisible();
  const open = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .analyze();
  expect(open.violations.map((v) => v.id)).toEqual([]);
  await sheet
    .getByRole("button", { name: ls.sheet.create, exact: true })
    .click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: he.app.manage.saved }),
  ).toBeVisible();

  // The weekly cleaning's time is paused.
  await page.goto("/design/shell/lists/templates/t-weekly-cleaning");
  await expect(page.getByText(ls.next.paused).first()).toBeVisible();

  // With the evening gone from the settings, the bar's closing says on top
  // that its time holds the saves, and the way to it opens that time.
  await page.goto(
    "/design/shell/lists/templates/t-bar-closing?state=shiftGone",
  );
  const held = page.getByRole("status").filter({
    hasText: heT("app.lists.templates.editor.held", { count: 1 }),
  });
  await expect(held).toBeVisible();
  await held
    .getByRole("button", { name: he.app.lists.templates.editor.fixTime })
    .click();
  await expect(
    page.getByRole("dialog", { name: ls.sheet.title }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/design/shell/lists/today");
  await expect(
    page
      .getByText(heT("app.lists.overview.readings.outOfRange", { count: 1 }), {
        exact: true,
      })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  // Monday's dot says what it has to look at: last night's closing, late,
  // with its fridge out of range.
  await expect(
    page
      .getByRole("group", { name: lo.pick })
      .getByRole("button", { name: /^ב׳\s*2(\s|$)/ }),
  ).toContainText(heT("app.lists.overview.readings.outOfRange", { count: 1 }));
  // Sunday the 1st, five days before.
  await page
    .getByRole("group", { name: lo.pick })
    .getByRole("button", { name: /^א׳\s*1(\s|$)/ })
    .click();
  await expect(page).toHaveURL(
    /\/design\/shell\/lists\/today\?day=2026-11-01$/,
  );
  // Sunday's floor opening nobody did: a section of its own on a phone and
  // a tablet, a row in the table on a computer.
  await expect(
    page
      .getByText(heT("app.lists.overview.sections.missed", { count: 1 }))
      .first(),
  ).toBeAttached();
  await expect(
    page.getByText("פתיחת אולם").filter({ visible: true }).first(),
  ).toBeVisible();
});

// Pictures in the chat demo (C4): Noa's photo in the kitchen opens whole in a
// sheet, with what she wrote under it; one picked from the attach button is
// made ready on the page as the app makes it, shown over the field, and goes
// with the next message; the removed desserts group keeps a message whose
// picture is no longer kept, and says so.
test("the chat demo opens a picture whole, sends a picked photo, and says when a file is no longer kept", async ({
  page,
}) => {
  const c = he.app.chat;
  const log = page
    .getByRole("log", { name: c.conversation.log })
    .filter({ visible: true });
  const alt = c.image.alt.replace("{name}", "נועה כהן");

  await page.goto("/design/chat/kitchen");
  await log.getByRole("img", { name: alt }).click();
  const sheet = page.getByRole("dialog", { name: alt });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("ככה המטבח נראה עכשיו")).toBeVisible();
  // The sheet hides the page from screen readers while it is open: axe alone.
  const opened = await new AxeBuilder({ page }).analyze();
  expect(opened.violations.map((v) => v.id)).toEqual([]);
  await sheet.getByRole("button", { name: c.image.close }).click();
  await expect(sheet).toHaveCount(0);

  // The attach button opens the attach sheet; its picture row, the picker.
  await page
    .getByRole("button", { name: c.conversation.attach, exact: true })
    .filter({ visible: true })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByRole("dialog", { name: c.attach.title })
    .getByRole("button", { name: new RegExp(`^${c.attach.photo}`) })
    .click();
  await (await chooser).setFiles({
    name: "photo.jpg",
    mimeType: "image/jpeg",
    buffer: await cameraPhoto(page),
  });
  const chosen = page
    .getByRole("img", { name: c.image.chosen })
    .filter({ visible: true });
  await expect(chosen).toBeVisible();
  await expectCleanPage(page);
  const send = page
    .getByRole("button", { name: c.conversation.send, exact: true })
    .filter({ visible: true });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(log.getByRole("img", { name: c.image.altOwn })).toBeVisible();
  await expect(chosen).toHaveCount(0);

  await page.goto("/design/chat/desserts");
  await expect(
    log.getByText(c.message.fileGone, { exact: true }),
  ).toBeVisible();
});

// PDFs in the chat demo (C5): Omer's menu in the kitchen is a download; one
// picked from the attach sheet is checked for its name and size, shows over
// the field, goes up with its bar and becomes a download of the file picked;
// one too big is said over the field and goes nowhere; one part of the way up
// stops, and its words come back; one that didn't go tries again.
test("the chat demo sends a PDF from the attach sheet, stops one on its way, and tries one again", async ({
  page,
}) => {
  const c = he.app.chat;
  const log = page
    .getByRole("log", { name: c.conversation.log })
    .filter({ visible: true });
  const visibleButton = (name: string | RegExp) =>
    page
      .getByRole("button", {
        name,
        exact: typeof name === "string" ? true : undefined,
      })
      .filter({ visible: true });
  const pdfRow = () =>
    page
      .getByRole("dialog", { name: c.attach.title })
      .getByRole("button", { name: new RegExp(`^${c.attach.pdf}`) });

  await page.goto("/design/chat/kitchen");
  // Written without its ".pdf" (the line under it says PDF); saved with it.
  const menu = log.getByRole("link", { name: /תפריט סתיו 2026/ });
  await expect(menu).toBeVisible();
  expect(await menu.getAttribute("href")).toMatch(/^data:application\/pdf;/);
  expect(await menu.getAttribute("download")).toBe("תפריט סתיו 2026.pdf");

  // Too big: said over the field, and nothing is chosen.
  await visibleButton(c.conversation.attach).click();
  let chooser = page.waitForEvent("filechooser");
  await pdfRow().click();
  await (await chooser).setFiles({
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 0x20),
  });
  await expect(
    page
      .getByText(c.pdfFailure.tooBig.replace("<ltr>{max}</ltr>", "10"))
      .filter({ visible: true }),
  ).toBeVisible();

  // A PDF goes with the next message, up a bit at a time, then downloads.
  await visibleButton(c.conversation.attach).click();
  chooser = page.waitForEvent("filechooser");
  await pdfRow().click();
  await (await chooser).setFiles({
    name: "הזמנה.pdf",
    mimeType: "application/pdf",
    buffer: minimalPdf("ConceptApp design"),
  });
  await expect(visibleButton(c.pdf.remove)).toBeVisible();
  await expectCleanPage(page);
  await visibleButton(c.conversation.send).click();
  await expect(
    log.getByRole("progressbar", { name: c.pdf.progress }),
  ).toBeVisible();
  const sent = log.getByRole("link", { name: /הזמנה/ });
  await expect(sent).toBeVisible({ timeout: 10_000 });
  expect(await sent.getAttribute("href")).toMatch(/^blob:/);
  await expect(visibleButton(c.pdf.remove)).toHaveCount(0);

  // Part of the way up: its bar says how far; stopped, it goes, and says so.
  await page.goto("/design/chat/kitchen?state=uploading");
  const bar = log.getByRole("progressbar", { name: c.pdf.progress });
  await expect(bar).toHaveAttribute("aria-valuenow", "45");
  await log.getByRole("button", { name: c.pdf.cancel }).click();
  await expect(bar).toHaveCount(0);
  await expect(
    page.getByText(c.pdfFailure.cancelled).filter({ visible: true }),
  ).toBeVisible();

  // One that didn't go says so over the field, and goes when tried again.
  await page.goto("/design/chat/kitchen?state=pdfFailed");
  await expect(
    page.getByText(c.pdfFailure.failed).filter({ visible: true }),
  ).toBeVisible();
  await log.getByRole("button", { name: c.conversation.failed }).click();
  await expect(log.getByRole("link", { name: /הזמנה לספק/ })).toBeVisible({
    timeout: 10_000,
  });

  // One her own PDFs of the last minutes kept back says so in its own words,
  // keeps its retry, and goes when tried again.
  await page.goto("/design/chat/kitchen?state=pdfOwn");
  await expect(
    page.getByText(c.pdfFailure.busyOwn).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText(c.pdfFailure.busy).filter({ visible: true }),
  ).toHaveCount(0);
  await log.getByRole("button", { name: c.conversation.failed }).click();
  await expect(log.getByRole("link", { name: /הזמנה לספק/ })).toBeVisible({
    timeout: 10_000,
  });
});

// A sender whose switch for sending documents is off (the roles plan's R8):
// what she sent stays under "שלחת", and a line says who sends now instead of
// the way to send one.
test("the documents demo keeps what a manager sent once she no longer sends", async ({
  page,
}) => {
  const d = he.app.chat.documents;
  await page.goto("/design/chat/documents?as=manager&state=noSend");
  await expect(
    page.getByRole("heading", { name: d.sent.title, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(d.sent.noSend)).toBeVisible();
  await expect(
    page.getByRole("link", { name: d.sendToPeople, exact: true }),
  ).toHaveCount(0);
});

// Bigger teams, on the twins: the space for documents full, told once above
// whichever shape the width shows, and on the send screen above the way's
// switch whichever way is chosen; "כל הצוות" of 1,203 more than one document
// takes, said in the count and, once pressed, in an alert, with nothing sent;
// and chat's settings saying how full both spaces are, and whom to ask.
test("the twins say when a document can't reach everyone and when space runs out", async ({
  page,
}) => {
  const d = he.app.chat.documents;
  await page.goto("/design/chat/documents?space=full");
  await expect(
    page
      .getByRole("heading", { name: d.space.full.title })
      .filter({ visible: true }),
  ).toHaveCount(1);
  await expectCleanPage(page);

  // A sender's own document to the business takes from the same space, so
  // the card stays when the way changes, and the switch doesn't move.
  await page.goto("/design/chat/documents/send?to=people&space=full");
  await page.waitForLoadState("networkidle");
  const full = page.getByRole("heading", { name: d.space.full.title });
  const way = page.getByRole("group", { name: d.send.way });
  await expect(full).toBeVisible();
  const toBusiness = way.getByRole("button", {
    name: d.send.toBusiness,
    exact: true,
  });
  await toBusiness.click();
  await expect(toBusiness).toHaveAttribute("aria-pressed", "true");
  await expect(full).toBeVisible();
  const card = await full.boundingBox();
  const ways = await way.boundingBox();
  expect(card?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(ways?.y ?? 0);
  await expectCleanPage(page);

  const path = "/design/chat/documents/send?to=people&state=tooMany";
  await page.goto(path);
  await expect(
    page
      .getByRole("status")
      .filter({
        hasText: heT("app.chat.documents.send.tooMany", {
          count: 1203,
          max: 1000,
        }),
      })
      .filter({ hasText: d.send.tooManyDepartments })
      .filter({ visible: true }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  // A file first, so the count is what stops it.
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: d.send.pdf }).click();
  await (await chooser).setFiles({
    name: "נוהל.pdf",
    mimeType: "application/pdf",
    buffer: minimalPdf("ConceptApp bigger teams"),
  });
  await page.getByRole("button", { name: d.send.submitPeople }).click();
  await expect(
    page.getByRole("alert").filter({
      hasText: heT("app.chat.documents.send.needsFewer", { max: 1000 }),
    }),
  ).toBeVisible();
  // The stand-in was never asked: no demo's answer, and still here.
  await expect(page.getByText(d.failure.demo)).toHaveCount(0);
  await expect(page).toHaveURL(/\/send\?to=people&state=tooMany$/);
  await expectCleanPage(page);

  const f = he.app.manage.fileSpace;
  await page.goto("/design/shell/manage/chat?space=near");
  await expect(page.getByText(f.documents, { exact: true })).toBeVisible();
  await expect(page.getByText(f.chat, { exact: true })).toBeVisible();
  await expect(page.getByText(f.documentsNear)).toBeVisible();
  await expect(page.getByText(f.more)).toBeVisible();
  await expectCleanPage(page);
});

// The documents' mock screens (chat C7): the office's three shapes, one thing
// at a time on a phone ("מחכה לך" or everyone by person), the people beside
// the chosen one's documents on a tablet, and the table with its filters and
// a preview on a desktop, which opens only the row chosen. Its notice to keep
// a copy goes once "הבנתי" is pressed.
test("the documents demo shows the office's documents in each device's shape", async ({
  page,
}, testInfo) => {
  const d = he.app.chat.documents;
  const project = testInfo.project.name;
  await page.goto("/design/chat/documents");
  await expect(
    page.getByRole("heading", { level: 1, name: d.title }),
  ).toBeVisible();
  const segments = page
    .getByRole("group", { name: d.office.segments })
    .filter({ visible: true });
  const table = page
    .getByRole("table", { name: d.office.table.caption })
    .filter({ visible: true });
  await expect(segments).toHaveCount(project === "phone" ? 1 : 0);
  await expect(table).toHaveCount(project === "desktop" ? 1 : 0);
  if (project === "phone") {
    await segments.getByRole("button", { name: d.office.all }).click();
    await expect(
      page
        .getByRole("link", { name: /^נועה כהן/ })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  } else if (project === "tablet") {
    await page
      .getByRole("link", { name: /^נועה כהן/ })
      .filter({ visible: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\?person=noa$/);
    await expect(
      page
        .getByRole("heading", {
          name: d.office.personTitle.replace("{name}", "נועה כהן"),
        })
        .filter({ visible: true }),
    ).toBeVisible();
  } else {
    // Nothing opens until a row is chosen; then its preview shows the photo.
    await expect(
      page.locator('img[src$="/demo-documents/sick-note.webp"]'),
    ).toHaveCount(0);
    // The row's button starts with the person it shows, then the document
    // and which way it went.
    await table
      .getByRole("button", {
        name: heT("app.chat.documents.office.table.rowLabel", {
          person: "נועה כהן",
          title: "אישור מחלה ליום שני",
          direction: d.office.directions.from_person,
        }),
        exact: true,
      })
      .click();
    await expect(
      page
        .getByRole("complementary", { name: d.office.preview.title })
        .getByRole("img"),
    ).toBeVisible();
  }
  const notice = page.getByRole("heading", { name: d.notice.title });
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: d.notice.ok }).click();
  await expect(notice).toHaveCount(0);
});

// A document's file deleted with a reason from the list, and put back from
// the toast: the row stays, saying why its file went.
test("the documents demo deletes a file with a reason, and the toast puts it back", async ({
  page,
}) => {
  const d = he.app.chat.documents;
  await page.goto("/design/chat/documents/sick-note");
  await page.getByRole("button", { name: d.removeFile }).click();
  const sheet = page.getByRole("dialog", { name: d.page.removeTitle });
  await sheet.getByRole("radio", { name: d.reasons.duplicate }).check();
  await sheet.getByRole("button", { name: d.removeFile }).click();
  const removed = d.removed.replace("{reason}", d.reasons.duplicate);
  await expect(page.getByRole("main").getByText(removed).first()).toBeVisible();
  await page
    .getByRole("status")
    .filter({ hasText: d.page.removedToast })
    .getByRole("button", { name: d.page.undo })
    .click();
  await expect(page.getByRole("main").getByText(removed)).toHaveCount(0);
  await expect(
    page.getByRole("main").getByRole("img", { name: /אישור מחלה ליום שני/ }),
  ).toBeVisible();
});

// Noa's payslip asks for her "קראתי ואישרתי", the page's main action: once
// pressed, the page says she confirmed.
test("the documents demo confirms a document that asks for it", async ({
  page,
}) => {
  const d = he.app.chat.documents;
  await page.goto("/design/chat/documents/payslip?as=staff");
  await page.getByRole("button", { name: d.confirm }).click();
  await expect(
    page.getByRole("status").filter({ hasText: d.confirmedNow }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: d.confirm })).toHaveCount(0);
});

// Who sees pay from the console (its twin): the business's people lead there,
// the screen goes back to the business by its name, and a team role that only
// reads businesses sees the switches and can't change them, told why in the
// console's own words. A business nobody has joined yet says nobody sees pay,
// and that whoever joins shows up.
test("the console's twin leads to who sees pay, and back to the business", async ({
  page,
}) => {
  const a = he.app.manage.access;
  const addMenu = page.getByRole("button", {
    name: `${heT("app.manage.access.personal.addLabel", { add: a.personal.add })}: ${a.personal.choose}`,
  });
  const removeNoa = page.getByRole("button", {
    name: heT("app.manage.access.personal.removeLabel", {
      remove: a.personal.remove,
      name: "נועה כהן",
    }),
  });
  const shiran = page.getByRole("menuitemradio", { name: /שירן אלון/ });
  await page.goto("/design/console/businesses/demo-restaurant");
  await page
    .getByRole("main")
    .getByRole("link", { name: new RegExp(`^${a.title}`) })
    .click();
  await expect(page).toHaveURL(
    /\/design\/console\/businesses\/demo-restaurant\/access$/,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: a.title }),
  ).toBeVisible();
  const managers = page.getByRole("switch", { name: a.roles.manager });
  await expect(managers).toBeEnabled();
  await expect(managers).toHaveAttribute("aria-checked", "false");
  // Noa sees pay on her own; Shiran, a manager, can be added.
  await expect(removeNoa).toBeEnabled();
  await addMenu.click();
  await expect(shiran).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(shiran).toHaveCount(0);
  await expect(page.getByText(he.admin.access.failure.viewOnly)).toHaveCount(0);

  await page.goto(
    "/design/console/businesses/demo-restaurant/access?state=readOnly",
  );
  await expect(page.getByText(he.admin.access.failure.viewOnly)).toBeVisible();
  await expect(page.getByText(a.failure.viewOnly)).toHaveCount(0);
  await expect(managers).toBeDisabled();
  await expect(removeNoa).toBeDisabled();
  await expect(addMenu).toHaveCount(0);
  await page.getByRole("link", { name: "מסעדת הדגמה", exact: true }).click();
  await expect(page).toHaveURL(
    /\/design\/console\/businesses\/demo-restaurant$/,
  );

  // Nobody in the business yet: nobody sees pay, and nobody is offered.
  await page.goto("/design/console/businesses/bar-hayam/access");
  await expect(
    page.getByText(heT("app.manage.access.count", { count: 0 })),
  ).toBeVisible();
  await expect(page.getByText(a.personal.noStaff)).toBeVisible();
  await expect(page.getByText(a.personal.nobody)).toHaveCount(0);
  await expect(page.getByText(he.admin.access.nobody)).toHaveCount(0);
  await expect(addMenu).toHaveCount(0);
});

/** The document's HTML without its flight's scripts: the markup alone. */
const markupOf = (html: string) =>
  html.replace(
    /<script\b[^>]*>self\.__next_f\.push\([\s\S]*?\)<\/script>/g,
    "",
  );

// The console's page of a business on its twin, its people drawn in the
// browser from one compact copy (the heavy pages, step 5): the flight
// carries the copy, where each member's row went out as a tree in each
// shape, the table's name cell with its link's long class and the list's
// row with `person-row-link`. A member's page is in the copy as the folder
// once and its own part, so its whole address is in the markup alone, once
// a shape. The page is the same at every width. Drawn in the browser as on
// the server: no error at all.
test("the console twin sends a business's people as one copy, not as their rows", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the same at every width");
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`page: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  const pathname = "/design/console/businesses/demo-restaurant";
  const response = await page.goto(pathname);
  const html = (await response?.text()) ?? "";
  const flight = flightOf(html);
  const markup = markupOf(html);
  const noa = `${pathname}/people/2`;
  // The twin is prerendered, and its document carries the page's payload
  // twice: the shell's, and the same again in a stream row of its own (as
  // on main, where every row's tree is in both). So the copy is counted
  // once for each time the people's section is sent.
  const sent = timesIn(flight, '"id":"people"');
  expect(sent).toBeGreaterThan(0);
  // The copy: the members' folder once, Noa's row as its last member.
  expect(timesIn(flight, `"${pathname}/people/"`)).toBe(sent);
  expect(flight).toContain('["נועה כהן",2,"+972541234560","2"]');
  expect(
    timesIn(
      flight,
      "-mx-2 flex min-h-11 items-center gap-3 rounded-control px-2",
    ),
  ).toBe(0);
  expect(timesIn(flight, "person-row-link")).toBe(0);
  for (const person of ["0", "1", "2"]) {
    expect(timesIn(flight, `${pathname}/people/${person}`)).toBe(0);
    expect(timesIn(markup, `href="${pathname}/people/${person}"`)).toBe(2);
  }
  // The table this width draws leads to Noa's page.
  await expect(
    page
      .getByRole("table", { name: he.admin.setup.people.listLabel })
      .getByRole("link", { name: /נועה כהן/ }),
  ).toHaveAttribute("href", noa);
  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
});

/**
 * The console twin's demo restaurant, whose `?people=many` adds 42 workers:
 * 45 members, 2 invites. The path alone, as the requests are matched by it.
 */
const CONSOLE_MANY = "/design/console/businesses/demo-restaurant";

/**
 * The console twin's people at this width: the shape it shows (the list
 * below 1280px, the table from it up), its rows and its press, and the
 * other shape, hidden but in the page (a CSS locator counts it, as
 * `getByRole` doesn't).
 */
function consolePeople(page: Page, desktop: boolean) {
  const main = page.getByRole("main");
  const label = he.admin.setup.people.listLabel;
  const which = desktop ? "table" : "list";
  const other = desktop ? "list" : "table";
  const more = (shape: "list" | "table") =>
    main.locator(`[data-people-more="${shape}"]`);
  const listItems = main
    .getByRole("list", { name: label })
    .locator(":scope > li");
  const tableRows = main
    .getByRole("table", { name: label })
    .locator(":scope > tbody > tr");
  return {
    /** The shape this width shows, as its press names it. */
    which,
    rows: desktop ? tableRows : listItems,
    press: more(which),
    otherPress: more(other),
    otherRows: desktop
      ? main.locator(`ul[aria-label="${label}"] > li`)
      : main.locator("table > tbody > tr"),
    /** The first member a press draws: the 41st row, its header in the table. */
    firstDrawn: desktop
      ? tableRows.nth(40).locator('th[scope="row"]')
      : listItems.nth(40),
  };
}

// The console's page of a business on its twin with 45 members
// (`?people=many`, the heavy pages, step 5): each shape draws its first 40,
// then a press that says how many more, 44 px tall at least, then every
// invite, Dana's first. Focused and pressed with Enter, it draws the other 5
// from what the page holds, with no request, busy meanwhile and keeping the
// focus, and the first member it drew has the focus, in view where the
// press was. The shape the width hides
// keeps its own window. A fresh load starts again at 40. Drawn in the
// browser as on the server: no error at all.
test("the console twin draws a business's first 40 members, and the rest at one press", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`page: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  const people = consolePeople(page, testInfo.project.name === "desktop");
  /** The first window, as a fresh load draws it: 40, the press, 2 invites. */
  const firstWindow = async () => {
    await expect(people.rows).toHaveCount(43);
    await expect(people.press).toHaveText(
      heT("admin.setup.people.showRest", { count: 5 }),
    );
    await expect(people.rows.nth(41)).toContainText("דנה אברהם");
    await expect(people.rows.nth(42)).toContainText(
      he.admin.setup.people.noName,
    );
  };

  await page.goto(`${CONSOLE_MANY}?people=many`);
  await page.waitForLoadState("networkidle");
  await firstWindow();
  const box = await people.press.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

  // From here on, nothing goes to the page's address: no document, no page
  // read again and no action (a prefetch of a member's page, which reads
  // nothing it shows, aside).
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname !== CONSOLE_MANY) return;
    const headers = request.headers();
    if (
      headers["next-router-prefetch"] !== undefined ||
      headers["next-router-segment-prefetch"] !== undefined
    ) {
      return;
    }
    if (
      request.resourceType() === "document" ||
      headers.rsc === "1" ||
      headers["next-action"] !== undefined
    ) {
      asked.push(`${request.method()} ${url.search}`);
    }
  });

  await people.press.focus();
  await expect(people.press).toBeFocused();
  // While it draws, this shape's press is busy (`aria-busy`, from its own
  // window's transition, whose pending state React commits before the
  // rest) and keeps the focus: it never turns `disabled`, which drops the
  // focus to the page's body, and no frame finds the focus there, up to
  // the one after the press went. As step 2's window test watches its press.
  await page.evaluate((which) => {
    const press = document.querySelector(`[data-people-more="${which}"]`);
    const seen = { disabled: false, busy: false, body: false, done: false };
    (window as unknown as { __rest: typeof seen }).__rest = seen;
    if (!press) return;
    new MutationObserver(() => {
      if (press.hasAttribute("disabled")) seen.disabled = true;
      if (press.getAttribute("aria-busy") === "true") seen.busy = true;
    }).observe(press, {
      attributes: true,
      attributeFilter: ["disabled", "aria-busy"],
    });
    const frame = () => {
      if (document.activeElement === document.body) seen.body = true;
      if (press.isConnected) requestAnimationFrame(frame);
      else seen.done = true;
    };
    requestAnimationFrame(frame);
  }, people.which);
  await page.keyboard.press("Enter");
  await expect(people.press).toHaveCount(0);
  await expect(people.rows).toHaveCount(47);
  await expect(people.firstDrawn).toBeFocused();
  await expect(people.firstDrawn).toBeInViewport();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __rest: { done: boolean } }).__rest.done,
      ),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () =>
        (
          window as unknown as {
            __rest: { disabled: boolean; busy: boolean; body: boolean };
          }
        ).__rest,
    ),
  ).toMatchObject({ disabled: false, busy: true, body: false });
  await expect(people.rows.nth(45)).toContainText("דנה אברהם");
  // The shape this width hides keeps its own window: 40, its press, 2.
  await expect(people.otherRows).toHaveCount(43);
  await expect(people.otherPress).toHaveCount(1);
  // A second for a request sent later (an effect after the commit, a
  // refresh in a transition).
  await page.waitForTimeout(1_000);
  expect(asked).toEqual([]);

  // Afresh: the window starts again at 40.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await firstWindow();
  expect(errors).toEqual([]);
});

// The press while an invite's link is on its way (the heavy pages, step 5):
// a transition started then would wait for that action, the server's
// answer and all, so the rest are drawn at once, outside one, as the team's
// hours do. Dana's link press is busy, its POST held; the press draws the
// 45 members while it still is; let go, the link arrives in Dana's row.
test("the console twin draws the rest of the team at once while a link is on its way", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`page: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  const people = consolePeople(page, testInfo.project.name === "desktop");
  const dana = "דנה אברהם";
  const inv = he.admin.setup.invite;
  await page.goto(`${CONSOLE_MANY}?people=many`);
  await page.waitForLoadState("networkidle");
  await expect(people.rows).toHaveCount(43);

  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = () => resolve();
  });
  const business = (url: URL) => url.pathname === CONSOLE_MANY;
  await page.route(business, async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  const create = page
    .getByRole("button", { name: inv.createFor.replace("{name}", dana) })
    .filter({ visible: true });
  await create.click();
  await expect(create).toHaveAttribute("aria-busy", "true");
  await people.press.click();
  await expect(people.press).toHaveCount(0);
  await expect(people.rows).toHaveCount(47);
  // Drawn while the link is still on its way.
  await expect(create).toHaveAttribute("aria-busy", "true");
  answer();
  await expect(
    page.getByLabel(inv.linkFor.replace("{name}", dana)).filter({
      visible: true,
    }),
  ).toHaveValue(/\/join\//);
  await expect(people.rows).toHaveCount(47);
  await page.unroute(business);
  expect(errors).toEqual([]);
});

/** The invite links' presses, by their words: the team's and the console's. */
const LINK_PRESSES = [
  he.app.team.link.new,
  he.app.team.pending.create,
  he.admin.setup.invite.create,
  he.admin.setup.invite.renew,
];

// The invite links' forms (the heavy pages, a follow-up): each row's press
// is a form over a plain function in the browser, so React writes none of
// its hidden fields (`$ACTION_REF_n`, `$ACTION_n:0`, `$ACTION_n:1`,
// `$ACTION_KEY`) into the page, and streams no part of its own for each.
// Its one small script that keeps a press made before the page is ready is
// in the document. The console's "צפייה בתור", one a page, keeps its own
// field. Drawn in the browser as on the server: no error at all.
test("the invite links' forms on the twins carry no hidden fields", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`page: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  for (const path of [
    "/design/shell/team",
    "/design/shell/team?state=many",
    CONSOLE_MANY,
    `${CONSOLE_MANY}?people=many`,
    "/design/console/businesses/bar-hayam",
  ]) {
    const markup = markupOf((await (await page.goto(path))?.text()) ?? "");
    expect(markup, path).not.toContain('name="$ACTION_REF_');
    expect(markup, path).not.toContain('name="$ACTION_KEY"');
    expect(markup, path).toContain("$$reactFormReplay");
    await page.waitForLoadState("networkidle");
    const forms = await page.evaluate((words) => {
      const presses = [
        ...document.querySelectorAll("main form button[type=submit]"),
      ].filter(
        (press) =>
          words.includes(press.textContent?.trim() ?? "") &&
          press.checkVisibility(),
      );
      return presses.map((press) => {
        const form = press.closest("form");
        return {
          action: form?.getAttribute("action") ?? "",
          hidden: form?.querySelectorAll('input[type="hidden"]').length ?? -1,
        };
      });
    }, LINK_PRESSES);
    expect(forms.length, path).toBeGreaterThan(0);
    for (const form of forms) {
      expect(form.action, path).toMatch(/^javascript:/);
      expect(form.hidden, path).toBe(0);
    }
  }
  expect(errors).toEqual([]);
});

// A link pressed before the page is ready (the heavy pages, a follow-up):
// React's small script in the document keeps the press, and once the page's
// scripts run, React makes it as any press, busy meanwhile: the link arrives
// in its row, "שליחה בוואטסאפ" has the focus, and the page is never sent
// again. The page's scripts are held, so the press is surely made before
// them: React's queue holds it (the form, its press and its FormData) and
// nothing is busy yet. The action's POST is held too, so the busy press
// can't be missed.
for (const twin of [
  {
    where: "the console twin",
    path: CONSOLE_MANY,
    name: "דנה אברהם",
    press: he.admin.setup.invite.createFor,
    link: he.admin.setup.invite.linkFor,
  },
  {
    where: "the team twin",
    path: "/design/shell/team",
    name: "רון שפירא",
    press: he.app.team.link.newFor,
    link: he.app.team.link.linkFor,
  },
]) {
  test(`${twin.where}'s link pressed before the page is ready is held, then made in place, with no reload`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => {
      errors.push(`page: ${error.message}`);
    });
    page.on("console", (message) => {
      if (message.type() === "error") {
        errors.push(`console: ${message.text()}`);
      }
    });
    const documents: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() !== "document") return;
      documents.push(`${request.method()} ${new URL(request.url()).pathname}`);
    });
    let scriptsGo = () => {};
    const scriptsHeld = new Promise<void>((resolve) => {
      scriptsGo = () => resolve();
    });
    let answer = () => {};
    const postHeld = new Promise<void>((resolve) => {
      answer = () => resolve();
    });
    let held = 0;
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (request.resourceType() === "script") {
        held += 1;
        await scriptsHeld;
      } else if (
        request.method() === "POST" &&
        request.headers()["next-action"] !== undefined
      ) {
        await postHeld;
      }
      await route.fallback();
    });

    await page.goto(twin.path, { waitUntil: "domcontentloaded" });
    const press = page
      .getByRole("button", { name: twin.press.replace("{name}", twin.name) })
      .filter({ visible: true });
    await expect(press).toHaveCount(1);
    await press.click();
    // Taken before the page's scripts: in React's queue, nothing busy.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document as unknown as { $$reactFormReplay?: unknown[] })
              .$$reactFormReplay?.length,
        ),
      )
      .toBe(3);
    expect(held).toBeGreaterThan(0);
    await expect(press).not.toHaveAttribute("aria-busy");

    scriptsGo();
    await expect(press).toHaveAttribute("aria-busy", "true");
    answer();
    await expect(
      page
        .getByLabel(twin.link.replace("{name}", twin.name))
        .filter({ visible: true }),
    ).toHaveValue(/\/join\//);
    await expect(
      page
        .getByRole("link", {
          name: heT("app.team.pending.whatsappFor", { name: twin.name }),
        })
        .filter({ visible: true }),
    ).toBeFocused();
    expect(documents).toEqual([`GET ${twin.path}`]);
    await page.unroute("**/*");
    expect(errors).toEqual([]);
  });
}

// Roles and permissions, the owner's screen's twin (roles plan R0; Orel's
// answers of 15 November 2026): raising workers' lists to edit turns sending
// lists on with it and offers its undo, which puts both back, and a role
// added from the sheet joins the roles. A phone opens the role on a screen of
// its own and goes back to the list; a tablet has the role beside the list,
// and a computer every role in one table. Nothing is stored.
test("the roles demo raises workers' lists with sending, undoes it, and adds a role", async ({
  page,
}, testInfo) => {
  const r = he.app.manage.roles;
  const worker = he.app.team.roles.worker;
  const lists = he.modules.lists.name;
  const phone = testInfo.project.name === "phone";
  const desktop = testInfo.project.name === "desktop";
  const main = page.getByRole("main");
  const title = (name: string) =>
    page.getByRole("heading", { level: 1, name }).filter({ visible: true });

  await page.goto("/design/shell/manage/roles");
  await expect(title(r.title)).toBeVisible();
  if (!desktop) {
    await main
      .getByRole("button", { name: new RegExp(`^${worker}`) })
      .filter({ visible: true })
      .click();
  }
  if (phone) {
    await expect(title(worker)).toBeVisible();
    // A step in the history, so the phone's own back leads to the roles.
    await expect(page).toHaveURL(/[?&]role=worker\b/);
    await expectCleanPage(page);
  }

  const level = heT("app.manage.roles.levelLabel", {
    area: lists,
    role: worker,
  });
  const send = main
    .getByRole("switch", {
      name: heT("app.manage.roles.extraLabel", {
        extra: r.extras.lists.send.label,
        role: worker,
      }),
    })
    .filter({ visible: true });
  await expectLevel(page, level, r.levels.view);
  await expect(send).toHaveAttribute("aria-checked", "false");
  await expect(send).toBeDisabled();

  await chooseLevel(page, level, r.levels.edit);
  await expectLevel(page, level, r.levels.edit);
  await expect(send).toHaveAttribute("aria-checked", "true");
  await expect(send).toBeEnabled();
  const raised = main.getByRole("status").filter({
    hasText: heT("app.manage.roles.done.editWith", {
      role: worker,
      area: lists,
      extras: r.extras.lists.send.phrase,
    }),
  });
  // By the keyboard: as the toast's button goes, the focus goes back to the
  // control that was changed.
  await raised.getByRole("button", { name: he.app.manage.undo }).press("Enter");
  await expectLevel(page, level, r.levels.view);
  await expect(levelControl(page, level, r.levels.edit)).toBeFocused();
  await expect(send).toHaveAttribute("aria-checked", "false");
  await expect(send).toBeDisabled();
  await expect(
    main.getByRole("status").filter({ hasText: r.done.undone }),
  ).toBeVisible();

  if (phone) {
    // The screen's own way back, then the phone's forward and back.
    await main.getByRole("button", { name: r.title }).click();
    await expect(title(r.title)).toBeVisible();
    await page.goForward();
    await expect(title(worker)).toBeVisible();
    await page.goBack();
    await expect(title(r.title)).toBeVisible();
    await expect(page).not.toHaveURL(/[?&]role=/);
  }
  await main
    .getByRole("button", { name: r.add })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: r.addSheet.name }).fill("אחראי בר");
  await sheet.getByRole("button", { name: r.addSheet.submit }).click();
  await expect(sheet).toHaveCount(0);
  await expect(
    main.getByRole("status").filter({
      hasText: heT("app.manage.roles.done.added", { name: "אחראי בר" }),
    }),
  ).toBeVisible();
  await expect(
    desktop
      ? main
          .getByRole("columnheader", { name: /^אחראי בר/ })
          .filter({ visible: true })
      : main
          .getByRole("button", { name: /^אחראי בר/ })
          .filter({ visible: true }),
  ).toBeVisible();
  await expectCleanPage(page);
});

// The roles plan's R10 (Orel, 16 November 2026): the shift lead, built on
// workers, differs from them in scheduling, lists and the team, each marked
// "שונה", and "חזרה להתחלה" puts all three back as workers are, with one
// toast whose undo brings them back. Nothing is stored.
test("the roles demo marks what differs from where a role started and puts it back", async ({
  page,
}) => {
  const r = he.app.manage.roles;
  const main = page.getByRole("main");
  await page.goto("/design/shell/manage/roles?role=shift-lead");
  const marks = main
    .getByText(r.changed, { exact: true })
    .filter({ visible: true });
  const reset = main
    .getByRole("button", { name: new RegExp(`^${r.reset.action}`) })
    .filter({ visible: true });
  await expect(marks).toHaveCount(3);
  await expect(reset).toHaveCount(1);
  await expect(
    main
      .getByText(
        heT("app.manage.roles.reset.hintNamed", {
          base: he.app.team.roles.worker,
        }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expectCleanPage(page);

  await reset.click();
  const back = main.getByRole("status").filter({
    hasText: heT("app.manage.roles.done.reset", { role: "אחראי משמרת" }),
  });
  await expect(back).toBeVisible();
  await expect(marks).toHaveCount(0);
  await expect(reset).toHaveCount(0);
  await back.getByRole("button", { name: he.app.manage.undo }).click();
  await expect(marks).toHaveCount(3);
});

// The inbox's twin has pay access the ConceptApp team gave from the console:
// its line says so, and on a computer the "who" cell is the team itself (the
// line's note names the team too, so the cell alone is checked).
test("the inbox twin says the ConceptApp team gave pay access", async ({
  page,
}, testInfo) => {
  const n = he.app.notifications;
  const byTeam = n.kinds.access.pay_granted.byTeam;
  await page.goto("/design/shell/notifications");
  await expect(
    page.getByText(byTeam).filter({ visible: true }).first(),
  ).toBeVisible();
  if (testInfo.project.name === "desktop") {
    await expect(
      page.getByRole("row").filter({ hasText: byTeam }).getByRole("rowheader"),
    ).toHaveText(n.who.team);
  }
});

/** Text to find as it is, inside a pattern. */
const asIs = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Goes to another screen of a demo through the tab bar, as a thumb would.
 * A long screen scrolled down shrinks the phone's bar to its current tab:
 * at the top it is full size again, each tab one tap away.
 */
async function throughTabBar(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator("nav[data-tab-compact]")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: he.ui.appShell.mainNav })
    .filter({ visible: true })
    // The name, and a count after it when the tab has one ("..., 2").
    .getByRole("link", { name: new RegExp(`^${asIs(name)}(\\s*,|$)`) })
    .click();
}

/** The twin's restaurant's words: the app's, with its template's sentences. */
const rt = createTranslator({
  locale: "he",
  messages: mergeWording(he as MessageTree, restaurantWording) as typeof he,
}) as typeof heT;

/**
 * The "ביטול" of the mode's toast that says `text`: the twin runs orders, so
 * its order screen has "ביטול ההזמנה" too, a button whose name holds the word.
 */
const orderUndo = (page: Page, text: string) =>
  page
    .getByRole("status")
    .filter({ hasText: text })
    .getByRole("button", { name: rt("app.orders.toast.undo"), exact: true });

// Waiter mode P8b's lines, in the restaurant's words: a ready order and a
// screen not connected, from Noa and from the app on a computer, and the
// screen not connected leading into the order twin, which says so too.
test("the inbox twin says an order is ready and a kitchen screen isn't connected", async ({
  page,
}, testInfo) => {
  const order = he.app.notifications.kinds.order;
  const kitchen = "מטבח";
  const ready = rt("app.notifications.kinds.order.ready.title", {
    place: rt("app.orders.place.numbered", { name: "11" }),
    department: kitchen,
  });
  const unseen = rt("app.notifications.kinds.order.unseen.title", {
    place: rt("app.orders.place.numbered", { name: "4" }),
    department: kitchen,
  });
  await page.goto("/design/shell/notifications/orders");
  await expect(
    page.getByText(ready).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(order.unseen.body).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(order.ready.settledNote).filter({ visible: true }).first(),
  ).toBeVisible();
  if (testInfo.project.name === "desktop") {
    await expect(
      page.getByRole("row").filter({ hasText: ready }).getByRole("rowheader"),
    ).toHaveText(/נועה/);
    await expect(
      page.getByRole("row").filter({ hasText: unseen }).getByRole("rowheader"),
    ).toHaveText(he.app.notifications.who.app);
  }
  await page
    .getByRole("link", { name: new RegExp(asIs(unseen)) })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(
    /\/design\/order-taking\/floor\/order\?place=table-4/,
  );
  await expect(
    page
      .getByText(
        rt("app.orders.ticketState.screenOff", { department: kitchen }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

// Waiter mode's twin (S0, #191) as a waiter times it on a phone: a free
// table opens on its items, two taps add two, one sends them, and the
// kitchen's part is on the prep screen. Marked ready there, it comes back
// ready on the floor, is served from the order with its undo, and the
// order's list for the till has both items and no total. One page, so the
// store in memory carries it all.
test("the waiter mode demo sends to the prep screen and comes back ready", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the walk is timed on a phone");
  const shown = (locator: Locator) => locator.filter({ visible: true });
  // Since P4 the mode's screens are the app's, in the restaurant's words.
  const table6 = rt("app.orders.place.numbered", { name: "6" });
  // The tile shows "שולחן" small above its large "6": its name starts so.
  const tile6 = new RegExp(`^${rt("app.orders.place.kind")}\\s*6(?!\\d)`);
  const kitchen = "מטבח";

  await page.goto("/design/order-taking/floor");
  await expect(
    page.getByRole("heading", { level: 1, name: rt("app.orders.floor.title") }),
  ).toBeVisible();
  await shown(page.getByRole("link", { name: tile6 })).click();
  await expect(page).toHaveURL(/place=table-6$/);
  await expect(
    page.getByRole("heading", { level: 1, name: table6 }),
  ).toBeVisible();

  await shown(page.getByRole("button", { name: /^לימונדה/ }))
    .first()
    .click();
  await shown(page.getByRole("button", { name: /^פוקאצ'ה/ }))
    .first()
    .click();
  const send = shown(
    page.getByRole("button", {
      name: new RegExp(`^${rt("app.orders.send.label")}`),
    }),
  );
  await expect(send).toHaveCount(1);
  await send.click();
  await expect(
    page.getByText(rt("app.orders.toast.sent", { place: table6 })),
  ).toBeVisible();
  // The round is on the order now, its kitchen part not yet on a screen.
  await expect(
    shown(page.getByRole("heading", { level: 3 })).filter({
      hasText: /^סבב 1/,
    }),
  ).toBeVisible();
  await expect(
    shown(page.getByText(rt("app.orders.ticketState.sent"), { exact: true })),
  ).toHaveCount(2);

  await throughTabBar(page, rt("modules.order_taking.mode.prep"));
  await expect(page).toHaveURL(/\/design\/order-taking\/prep$/);
  const ticket = page.getByRole("article", {
    name: rt("app.orders.prep.label", { place: table6, department: kitchen }),
  });
  await expect(ticket).toBeVisible();
  await expect(ticket.getByText(/פוקאצ'ה/)).toBeVisible();
  await ticket
    .getByRole("button", { name: rt("app.orders.prep.ready") })
    .click();
  await expect(
    page.getByText(
      rt("app.orders.toast.ready", { place: table6, department: kitchen }),
    ),
  ).toBeVisible();
  await expect(ticket).toHaveCount(0);

  // Table 6's ticket is the newest, far down the list: the page scrolled to
  // it, and the bar shrank.
  await throughTabBar(page, rt("modules.order_taking.mode.places"));
  const tile = shown(page.getByRole("link", { name: tile6 }));
  await expect(tile).toContainText(rt("app.orders.floor.state.ready"));
  await tile.click();
  // The phone's switch between the items and the order: a Segmented, whose
  // options are buttons with aria-pressed.
  await shown(
    page.getByRole("button", {
      name: new RegExp(`^${rt("app.orders.order.view.order")}`),
    }),
  )
    .first()
    .click();
  await shown(
    page.getByRole("button", {
      name: new RegExp(`^${rt("app.orders.order.serve")}.*${kitchen}`),
    }),
  ).click();
  const served = rt("app.orders.toast.served", {
    place: table6,
    department: kitchen,
  });
  await expect(page.getByText(served)).toBeVisible();
  await orderUndo(page, served).click();
  await expect(page.getByText(served)).toHaveCount(0);

  await shown(
    page.getByRole("link", { name: rt("app.orders.rounds.till") }),
  ).click();
  await expect(page).toHaveURL(/\/floor\/till\?order=/);
  // The app's own till since P5, in the restaurant's words.
  await expect(shown(page.getByText(rt("app.orders.till.note")))).toBeVisible();
  const list = shown(
    page.getByRole("list", { name: rt("app.orders.till.byItem") }),
  );
  await expect(list.getByText("לימונדה")).toBeVisible();
  await expect(list.getByText("פוקאצ'ה")).toBeVisible();
  await expectCleanPage(page);
});

// A burger has a doneness to choose (P6): its row opens its choices,
// "הוספה" waits for one, the draft reads them with the price they make, and
// the kitchen's ticket reads them under the burger. One page, so the store
// in memory carries it all.
test("the waiter mode demo adds a burger through its choices", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the walk is timed on a phone");
  const shown = (locator: Locator) => locator.filter({ visible: true });
  const table6 = rt("app.orders.place.numbered", { name: "6" });

  await page.goto(
    "/design/order-taking/floor/order?place=table-6&state=service",
  );
  await expect(
    page.getByRole("heading", { level: 1, name: table6 }),
  ).toBeVisible();
  const burger = shown(page.getByRole("button", { name: /^המבורגר/ })).first();
  await expect(burger).toContainText(rt("app.orders.picker.needsChoice"));
  await burger.click();
  const sheet = page.getByRole("dialog", { name: "המבורגר" });
  const add = sheet.getByRole("button", {
    name: rt("app.orders.choice.add", { count: 1 }),
    exact: true,
  });
  await expect(add).toBeDisabled();
  await sheet.getByRole("radio", { name: "מדיום", exact: true }).check();
  const cheese = sheet.getByRole("switch", { name: "גבינה", exact: true });
  await cheese.click();
  await expect(sheet).toContainText("74.00");
  // What an extra adds is read with its switch, as with a radio.
  await expect(cheese).toHaveAccessibleDescription(/6\.00/);
  // Both extras on: there is no other to choose, so nothing says to take
  // one off. Off again, the burger is as it was.
  const egg = sheet.getByRole("switch", { name: "ביצה", exact: true });
  await egg.click();
  await expect(egg).toHaveAttribute("aria-checked", "true");
  await expect(sheet).toContainText("80.00");
  await expect(
    sheet.getByText(rt("app.orders.choice.full", { max: 2 })),
  ).toHaveCount(0);
  await egg.click();
  await expect(egg).toHaveAttribute("aria-checked", "false");
  await expect(sheet).toContainText("74.00");
  await expect(add).toBeEnabled();
  await add.click();
  await expect(sheet).toHaveCount(0);

  await shown(
    page.getByRole("button", {
      name: new RegExp(`^${rt("app.orders.order.view.order")}`),
    }),
  )
    .first()
    .click();
  await expect(shown(page.getByText("מדיום · גבינה")).first()).toBeVisible();
  await expect(shown(page.getByText("74.00")).first()).toBeVisible();
  await shown(
    page.getByRole("button", {
      name: new RegExp(`^${rt("app.orders.send.label")}`),
    }),
  ).click();
  await expect(
    page.getByText(rt("app.orders.toast.sent", { place: table6 })),
  ).toBeVisible();

  await throughTabBar(page, rt("modules.order_taking.mode.prep"));
  const ticket = page.getByRole("article", {
    name: rt("app.orders.prep.label", { place: table6, department: "מטבח" }),
  });
  await expect(ticket.getByText("מדיום · גבינה")).toBeVisible();
  await expectCleanPage(page);
});

// The menu's twin gives the pasta a group of choices (P6), and on the
// floor its row opens them.
test("the waiter mode demo's menu gives an item a group of choices", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "one run is enough");
  const shown = (locator: Locator) => locator.filter({ visible: true });
  const m = he.app.orders.menu;
  await page.goto("/design/order-taking/menu?state=service");
  await shown(page.getByRole("button", { name: /^פסטה/ }))
    .first()
    .click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: m.groups.add }).click();
  const groupName = sheet.getByLabel(m.group.name, { exact: true });
  await groupName.fill("רוטב");
  const option = (n: number) =>
    sheet.getByLabel(rt("app.orders.menu.group.option", { n }), {
      exact: true,
    });

  // With no option, the save focuses "הוספת אפשרות", and the problem is
  // read with it.
  await sheet
    .getByRole("button", {
      name: rt("app.orders.menu.group.removeOption", {
        name: rt("app.orders.menu.group.option", { n: 1 }),
      }),
    })
    .click();
  const addOption = sheet.getByRole("button", { name: m.group.addOption });
  await sheet.getByRole("button", { name: m.sheet.save }).click();
  await expect(addOption).toBeFocused();
  await expect(addOption).toHaveAccessibleDescription(m.group.empty);
  await addOption.click();
  await expect(option(1)).toBeFocused();
  await option(1).fill("עגבניות");
  await addOption.click();
  await option(2).fill("שמנת");
  await addOption.click();
  await option(3).fill("פסטו");

  // "עד כמה בוחרים" cleared and typed again takes what is typed.
  const most = sheet.getByLabel(m.group.most, { exact: true });
  await most.fill("");
  await expect(most).toHaveValue("");
  await most.pressSequentially("2");
  await expect(most).toHaveValue("2");
  await expect(
    sheet.getByText(
      rt("app.orders.menu.sheet.rule.between", { min: 1, max: 2 }),
    ),
  ).toBeVisible();
  await sheet
    .getByRole("button", {
      name: rt("app.orders.menu.group.less", { name: "רוטב" }),
    })
    .click();
  await expect(most).toHaveValue("1");

  // Removed, its way back names it, and says it goes with the save.
  await sheet.getByRole("button", { name: m.group.remove }).click();
  const restore = sheet.getByRole("button", {
    name: new RegExp(`^${m.group.restore}.*רוטב`),
  });
  await expect(restore).toBeFocused();
  await expect(restore).toHaveAccessibleDescription(
    rt("app.orders.menu.group.removed", { name: "רוטב" }),
  );
  await restore.click();
  await expect(groupName).toBeFocused();
  await expectCleanPage(page, "", true);
  await sheet.getByRole("button", { name: m.sheet.save }).click();
  await expect(sheet).toHaveCount(0);
  // Its row counts it.
  await expect(
    shown(page.getByRole("button", { name: /^פסטה/ })).first(),
  ).toContainText(rt("app.orders.menu.choices", { count: 1 }));

  await throughTabBar(page, rt("modules.order_taking.mode.places"));
  await shown(
    page.getByRole("link", {
      name: new RegExp(`^${rt("app.orders.place.kind")}\\s*6(?!\\d)`),
    }),
  ).click();
  await shown(page.getByRole("button", { name: /^פסטה/ }))
    .first()
    .click();
  const choices = page.getByRole("dialog", { name: "פסטה" });
  await expect(choices.getByText("רוטב", { exact: true })).toBeVisible();
  await expect(
    choices.getByText(rt("app.orders.choice.rule.one")),
  ).toBeVisible();
});

// A ticket of Shiran's turns ready while she looks at the floor: the mode's
// one toast says so, and its "פתיחה" leads to the order (P4).
test("the waiter mode demo says what turned ready, and opens it", async ({
  page,
}) => {
  await page.goto("/design/order-taking/floor?state=readyNow");
  const ready = rt("app.orders.toast.ready", {
    place: rt("app.orders.place.numbered", { name: "4" }),
    department: "מטבח",
  });
  await expect(page.getByText(ready)).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: rt("app.orders.toast.open") }).click();
  await expect(page).toHaveURL(/floor\/order\?order=order-4$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: rt("app.orders.place.numbered", { name: "4" }),
    }),
  ).toBeVisible();
});

// The fish ran out after it was chosen: the send says so by its name, and
// the draft stays as it was, to take it off and send again (P4).
test("the waiter mode demo refuses a dish sold out meanwhile and keeps the draft", async ({
  page,
}, testInfo) => {
  await page.goto(
    "/design/order-taking/floor/order?place=table-6&state=soldOut",
  );
  if (testInfo.project.name === "phone") {
    await page
      .getByRole("button", {
        name: new RegExp(`^${rt("app.orders.order.view.order")}`),
      })
      .filter({ visible: true })
      .first()
      .click();
  }
  await page
    .getByRole("button", {
      name: new RegExp(`^${rt("app.orders.send.label")}`),
    })
    .filter({ visible: true })
    .first()
    .click();
  await expect(
    page
      .getByRole("alert")
      .filter({
        hasText: rt("app.orders.failed.unavailable", { items: "דג היום" }),
      })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("heading", { name: rt("app.orders.draft.title") })
      .filter({ visible: true }),
  ).toBeVisible();
});

// Off a shift, the floor waits and leads to the clock (P4).
test("the waiter mode demo offers the clock off a shift", async ({ page }) => {
  await page.goto("/design/order-taking/floor?state=offClock");
  await expect(
    page.getByRole("heading", { name: rt("app.orders.offClock.title") }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: rt("app.orders.offClock.action") }),
  ).toHaveAttribute("href", "/design/shell/clock");
});

// The twin's list of screens opens each one afresh in the state its row
// names, whatever the last row left: the store above the screens lives on
// between them, and only a link with a state starts it again.
test("the waiter mode demo's list opens each row in its own state", async ({
  page,
}) => {
  const o = he.design.orderTaking;
  // A row is the link whose title reads exactly so: "השולחנות" and the
  // places' row share a start.
  const row = (title: string) =>
    page
      .getByRole("link")
      .filter({ has: page.getByText(title, { exact: true }) });
  const shownText = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true });

  await page.goto("/design/order-taking");
  await row(o.index.screens.quiet.title).click();
  await expect(page).toHaveURL(/\/floor$/);
  await expect(shownText(o.floor.status.free)).toBeVisible();

  // Back on the list, the evening as it is: two ready to serve, not quiet.
  await page.goBack();
  await row(o.index.screens.floor.title).click();
  await expect(page).toHaveURL(/\/floor$/);
  await expect(
    page
      .getByText(heT("design.orderTaking.floor.status.ready", { count: 2 }))
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(shownText(o.floor.status.free)).toHaveCount(0);

  // After a business with no menu, the menu has its items again.
  await page.goBack();
  await row(o.index.screens.noMenu.title).click();
  await expect(shownText(o.picker.noMenu.title)).toBeVisible();
  await page.goBack();
  await row(o.index.screens.menu.title).click();
  await expect(page).toHaveURL(/\/menu$/);
  await expect(shownText(o.picker.noMenu.title)).toHaveCount(0);

  // After the quiet evening, table 4's list for the till is there.
  await page.goBack();
  await row(o.index.screens.quiet.title).click();
  await expect(page).toHaveURL(/\/floor$/);
  await page.goBack();
  await row(o.index.screens.tillItem.title).click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: rt("app.orders.till.title", {
        place: rt("app.orders.place.numbered", { name: "4" }),
      }),
    }),
  ).toBeVisible();
});

// The real menu screens on the twin (waiter mode P2), in the restaurant's
// words, on S0's routes and its one store: sold out with its undo, and once
// marked the floor's picker greys the item; a price changed in place on a
// computer; a new item in the category chosen for it, which the picker then
// offers; an item's choices shown as they are.

test("the waiter mode demo's menu marks sold out for the floor's picker, and adds and edits items", async ({
  page,
}, testInfo) => {
  const main = page.getByRole("main");
  const project = testInfo.project.name;
  const o = he.design.orderTaking;
  const m = he.app.orders.menu;
  const shown = (locator: Locator) => locator.filter({ visible: true });
  const toast = (text: string) =>
    page.getByRole("status").filter({ hasText: text });
  /** A category's own section: on a phone each one, on a tablet the chosen one. */
  const section = (name: string) =>
    shown(
      main.locator("section").filter({
        has: page.getByRole("heading", { name, exact: true }),
      }),
    );
  const choose = async (category: string) => {
    if (project === "tablet") {
      await shown(
        main.getByRole("button", { name: new RegExp(`^${asIs(category)}`) }),
      ).click();
    }
  };

  await page.goto("/design/order-taking/menu?state=service");
  await choose("עיקריות");
  const pasta = shown(
    main.getByRole("switch", {
      name: rt("app.orders.menu.soldOutFor", { name: "פסטה" }),
    }),
  );
  await pasta.click();
  await expect(pasta).toHaveAttribute("aria-checked", "true");
  await toast(rt("app.orders.menu.toast.soldOut", { name: "פסטה" }))
    .getByRole("button", { name: m.toast.undo })
    .click();
  await expect(pasta).toHaveAttribute("aria-checked", "false");
  // Marked again, for the floor to see.
  await pasta.click();
  await expect(pasta).toHaveAttribute("aria-checked", "true");

  if (project === "desktop") {
    // In place, on the table.
    const price = main.getByLabel(
      rt("app.orders.menu.priceFor", { name: "שניצל" }),
    );
    await price.fill("64");
    await price.press("Enter");
    await expect(
      toast(rt("app.orders.menu.toast.price", { name: "שניצל" })),
    ).toBeVisible();
    await expect(price).toHaveValue("64");
  }

  await shown(main.getByRole("button", { name: /^המבורגר/ }))
    .first()
    .click();
  const sheet = page.getByRole("dialog");
  // Its groups of choices, edited in place since P6: the first's name in
  // its field, and its rule as it reads now.
  await expect(
    sheet.getByLabel(rt("app.orders.menu.group.name"), { exact: true }).first(),
  ).toHaveValue("מידת עשייה");
  await expect(
    sheet.getByText(rt("app.orders.menu.sheet.rule.one")),
  ).toBeVisible();
  await expectCleanPage(page, "", true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  // A new item, in the category chosen for it.
  await shown(
    page.getByRole("button", { name: rt("app.orders.menu.add") }),
  ).click();
  await sheet.getByLabel(rt("app.orders.menu.sheet.name")).fill("סורבה");
  await sheet.getByLabel(m.sheet.price, { exact: true }).fill("28");
  await sheet
    .getByRole("button", { name: new RegExp(`^${asIs(m.sheet.category)}:`) })
    .click();
  await page.getByRole("menuitemradio", { name: /^קינוחים/ }).click();
  await sheet.getByRole("button", { name: m.sheet.add }).click();
  await expect(
    toast(rt("app.orders.menu.toast.added", { name: "סורבה" })),
  ).toBeVisible();
  await choose("קינוחים");
  if (project === "desktop") {
    await expect(
      main.getByRole("row").filter({ hasText: "סורבה" }),
    ).toContainText("קינוחים");
  } else {
    await expect(
      section("קינוחים").getByRole("button", { name: /^סורבה/ }),
    ).toBeVisible();
  }

  // On the floor the twin's one store has both: the pasta greyed in the
  // picker, which can't add it, and the new item there to add.
  await throughTabBar(page, o.nav.places);
  await expect(page).toHaveURL(/\/design\/order-taking\/floor$/);
  await shown(
    page.getByRole("link", {
      name: new RegExp(`^${o.place.tableWord}\\s*6(?!\\d)`),
    }),
  )
    .first()
    .click();
  await expect(page).toHaveURL(/place=table-6$/);
  const search = page.getByLabel(o.picker.search);
  const found = page.getByRole("list", { name: o.picker.found });
  await search.fill("פסטה");
  const pastaRow = found.getByRole("button", { name: /^פסטה/ });
  await expect(pastaRow).toBeDisabled();
  await expect(pastaRow).toContainText(o.picker.soldOut);
  await search.fill("סורבה");
  await expect(found.getByRole("button", { name: /^סורבה/ })).toBeEnabled();
});

// The real import screen on the twin: a line a PDF turned around turned
// back; lines to fix hold the import and say how many; and a café's paste
// added with each new category's department chosen, which the menu and the
// categories then show.
test("the waiter mode demo's paste turns lines back, holds what needs fixing, and adds each category where it is prepared", async ({
  page,
}) => {
  const main = page.getByRole("main");
  const i = he.app.orders.import;
  const shownText = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true });
  // The import's button, whatever it counts.
  const anyImport = new RegExp(
    asIs(rt("app.orders.import.action", { count: 7 })).replace("7", "\\d+"),
  );

  await page.goto("/design/order-taking/menu/import?state=reversed");
  const paste = page.getByLabel(i.paste);
  await expect(shownText(i.problem.reversed)).toBeVisible();
  await expect(page.getByRole("button", { name: anyImport })).toHaveCount(0);
  await page.getByRole("button", { name: i.unreverse }).click();
  await expect(paste).toHaveValue(/15 שוקו חם/);
  await expect(shownText(i.problem.reversed)).toHaveCount(0);
  await expect(page.getByRole("button", { name: anyImport })).toHaveCount(1);

  await page.goto("/design/order-taking/menu/import?state=problems");
  await expect(
    shownText(rt("app.orders.import.blocked", { count: 2 })),
  ).toBeVisible();
  await expect(shownText(i.problem.noPrice)).toBeVisible();
  await expect(page.getByRole("button", { name: anyImport })).toHaveCount(0);

  await page.goto("/design/order-taking/menu/import?state=service");
  await page
    .getByRole("button", {
      name: new RegExp(
        `^${asIs(heT("app.orders.import.department", { category: "ארוחות בוקר" }))}`,
      ),
    })
    .filter({ visible: true })
    .click();
  await page.getByRole("menuitemradio", { name: /^בר/ }).click();
  await page
    .getByRole("button", { name: rt("app.orders.import.action", { count: 5 }) })
    .click();
  await expect(
    page.getByText(rt("app.orders.import.done", { items: 5, categories: 2 })),
  ).toBeVisible();
  // The done card's way on: the app's words, apart from the back link's.
  await main.getByRole("link", { name: i.toMenu, exact: true }).click();
  await expect(page).toHaveURL(/\/design\/order-taking\/menu$/);
  await expect(
    page.getByText("ארוחות בוקר").filter({ visible: true }).first(),
  ).toBeVisible();
  await main
    .getByRole("link", {
      name: new RegExp(`^${asIs(rt("app.orders.menu.categoriesRow"))}`),
    })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/design\/order-taking\/menu\/categories$/);
  await expect(
    main.getByRole("button", {
      name: `${heT("app.orders.categories.department", { name: "ארוחות בוקר" })}: בר`,
    }),
  ).toBeVisible();
});

// The categories on the twin: on a tablet the count chooses the category
// whose items show beside the list, apart from typing its name; with no
// department yet the screen says only what it can do, and leads to the
// departments; and the departments of a business that takes orders without
// lists say what a department is for there.
test("the waiter mode demo's categories show the chosen one's items, and send a business with no department to its departments", async ({
  page,
}, testInfo) => {
  const main = page.getByRole("main");
  const c = he.app.orders.categories;
  const d = he.app.manage.departments;
  const shownText = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true });

  await page.goto("/design/order-taking/menu/categories?state=service");
  if (testInfo.project.name === "tablet") {
    const desserts = main.getByRole("button", {
      name: new RegExp(
        `${asIs(heT("app.orders.categories.itemsWhere", { name: "קינוחים" }))}$`,
      ),
    });
    await desserts.click();
    await expect(desserts).toHaveAttribute("aria-current", "true");
    await expect(
      main.getByRole("heading", {
        name: heT("app.orders.categories.itemsOf", { name: "קינוחים" }),
      }),
    ).toBeVisible();
    await expect(shownText("עוגת שוקולד")).toBeVisible();
  }

  await page.goto("/design/order-taking/menu/categories?state=noDepartments");
  await expect(shownText(c.emptyView)).toBeVisible();
  await expect(page.getByText(c.empty, { exact: true })).toHaveCount(0);
  await expect(shownText(c.noDepartments)).toBeVisible();
  await expect(main.getByRole("link", { name: c.toDepartments })).toBeVisible();

  await page.goto("/design/shell/manage/departments?state=menuEmpty");
  await expect(shownText(d.subtitleMenu)).toBeVisible();
  await expect(shownText(d.emptyMenu)).toBeVisible();
  await expect(page.getByText(d.empty, { exact: true })).toHaveCount(0);
});

// The twin's places made at once for a business with none, and the app
// demo's departments saying what each prepares, and what goes nowhere once
// one is removed.
test("the waiter mode demo makes its tables at once, and its departments count the menu", async ({
  page,
}) => {
  await page.goto("/design/order-taking/menu/places?state=noPlaces");
  // Whatever is typed, the button names what it makes: 0 makes one, and a
  // cleared field the 10 it started with.
  const count = page.getByLabel(he.app.orders.places.quick.count);
  await count.fill("0");
  await expect(
    page.getByRole("button", {
      name: rt("app.orders.places.quick.action", { count: 1 }),
    }),
  ).toBeVisible();
  await count.fill("");
  await page
    .getByRole("button", {
      name: rt("app.orders.places.quick.action", { count: 10 }),
    })
    .click();
  await expect(
    page.getByLabel(rt("app.orders.places.nameOf", { name: "10" })),
  ).toHaveValue("10");
  await expect(
    page.getByLabel(rt("app.orders.places.nameOf", { name: "11" })),
  ).toHaveCount(0);

  await page.goto("/design/shell/manage/departments?state=menu");
  await expect(
    page
      .getByText(heT("app.manage.departments.menuItems", { count: 9 }))
      .filter({ visible: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: heT("app.manage.departments.remove", { name: "מטבח" }),
    })
    .click();
  const undo = page
    .getByRole("status")
    .filter({
      hasText: heT("app.manage.departments.removedMenu", {
        name: "מטבח",
        count: 9,
      }),
    })
    .getByRole("button", { name: he.app.manage.undo });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(
    page
      .getByText(heT("app.manage.departments.menuItems", { count: 9 }))
      .filter({ visible: true }),
  ).toBeVisible();
});

// The kitchen's screen opened offline stays offline once the state comes
// off the address: after two asks that failed, its banner across the top
// (P8a), and its quiet line says so.
test("the waiter mode demo's kitchen screen stays offline", async ({
  page,
}) => {
  const words = he.app.orders.station;
  await page.goto("/design/order-taking/station/prep?state=offline");
  await expect(page).toHaveURL(/\/station\/prep$/);
  // The page's own alert, not the router's announcer.
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    words.offline,
    { timeout: 20_000 },
  );
  // The quiet line whole: the banner's title starts with the same words.
  await expect(
    page.getByText(`${words.offlineShort} · ${words.soundOn}`, {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(words.online, { exact: true })).toHaveCount(0);
});

// The kitchen's screen past its button on the twin (P8a) plays its sound,
// as the button's press leaves it: its quiet line says so and no banner
// asks for a tap. Only `soundLocked` shows the sound stopped, with the
// banner that is its button, and pressing it starts the sound.
test("the waiter mode demo's kitchen screen says its sound plays, but where it stopped", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "one width is enough");
  // A stand-in for the device's sound, which runs once tapped.
  await stubAudio(page);
  const words = he.app.orders.station;
  const banner = page.getByRole("button", {
    name: new RegExp(`^${words.soundLocked}`),
  });
  await page.goto("/design/order-taking/station/prep?state=open");
  await expect(page).toHaveURL(/\/station\/prep$/);
  await expect(
    page.getByText(`${words.online} · ${words.soundOn}`, { exact: true }),
  ).toBeVisible();
  await expect(banner).toHaveCount(0);

  await page.goto("/design/order-taking/station/prep?state=soundLocked");
  await expect(page).toHaveURL(/\/station\/prep$/);
  await expect(banner).toBeVisible();
  await expect(page.getByText(words.online, { exact: true })).toBeVisible();
  await banner.click();
  await expect(banner).toHaveCount(0);
  await expect(
    page.getByText(`${words.online} · ${words.soundOn}`, { exact: true }),
  ).toBeVisible();
});

// The kitchen's screen on the twin (P8a): it reads nothing until its one
// button; "מוכן" bumps a ticket with "ביטול" in the toast, then to "מוכנים
// לאחרונה", from where it goes back to be made.
test("the waiter mode demo's kitchen screen opens with its button, and bumps a ticket with its undo", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the walk is the phone's");
  const table4 = rt("app.orders.place.numbered", { name: "4" });
  const kitchen = "מטבח";
  await page.goto("/design/order-taking/station/prep?state=service");
  await expect(page).toHaveURL(/\/station\/prep$/);
  const ticket = page
    .getByRole("article", {
      name: rt("app.orders.prep.label", { place: table4, department: kitchen }),
    })
    .first();
  await expect(ticket).toHaveCount(0);
  await page
    .getByRole("button", { name: rt("app.orders.station.open") })
    .click();
  await expect(ticket).toBeVisible();
  await ticket
    .getByRole("button", { name: rt("app.orders.prep.ready") })
    .click();
  await expect(
    page.getByText(
      rt("app.orders.toast.ready", { place: table4, department: kitchen }),
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: rt("app.orders.toast.undo") }).click();
  await expect(
    ticket.getByRole("button", { name: rt("app.orders.prep.ready") }),
  ).toBeVisible();
  await ticket
    .getByRole("button", { name: rt("app.orders.prep.ready") })
    .click();
  await expect(
    page.getByRole("heading", { level: 2, name: rt("app.orders.prep.recent") }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: new RegExp(`^${rt("app.orders.prep.putBack")}`),
    })
    .first()
    .click();
  await expect(
    page.getByText(rt("app.orders.toast.putBack", { place: table4 })),
  ).toBeVisible();
});

// "מה נגמר" on the kitchen's screen (P8a): a switch marks the hummus sold
// out at once, and "ביטול" in the sheet puts it back.
test("the waiter mode demo's kitchen screen marks an item sold out, with its undo", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the walk is the phone's");
  await page.goto("/design/order-taking/station/prep?state=open");
  await page
    .getByRole("button", { name: rt("app.orders.station.soldOut.open") })
    .click();
  const sheet = page.getByRole("dialog");
  const hummus = sheet.getByRole("switch", { name: "חומוס" });
  await expect(hummus).toHaveAttribute("aria-checked", "false");
  await hummus.click();
  await expect(hummus).toHaveAttribute("aria-checked", "true");
  await expect(
    sheet.getByText(rt("app.orders.station.soldOut.done", { name: "חומוס" })),
  ).toBeVisible();
  await sheet
    .getByRole("button", { name: rt("app.orders.toast.undo") })
    .click();
  await expect(hummus).toHaveAttribute("aria-checked", "false");
});

// The till on the twin (P8a): table 9's close with "ביטול", closed again,
// and opened again from where it is.
test("the waiter mode demo's till closes a table with its undo, and opens it again", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the walk is the phone's");
  const table9 = rt("app.orders.place.numbered", { name: "9" });
  await page.goto("/design/order-taking/station/till?state=chosen");
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: rt("app.orders.till.title", { place: table9 }),
    }),
  ).toBeVisible();
  const close = page.getByRole("button", {
    name: rt("app.orders.close.place"),
  });
  await close.click();
  await expect(
    page.getByText(rt("app.orders.toast.closed", { place: table9 })),
  ).toBeVisible();
  await page.getByRole("button", { name: rt("app.orders.toast.undo") }).click();
  await expect(close).toBeVisible();
  await close.click();
  await page
    .getByRole("button", { name: rt("app.orders.close.reopen") })
    .click();
  await expect(
    page.getByText(rt("app.orders.toast.reopened", { place: table9 })),
  ).toBeVisible();
  await expect(close).toBeVisible();
});

// The till's "ביטול" (P8a) stays while the cashier goes on to the next
// order, chosen beside it on a tablet: table 9's close is taken back from
// the toast once table 4 is the one shown.
test("the waiter mode demo's till keeps a close's undo while the next order is chosen", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "tablet",
    "the list beside the order is the tablet's",
  );
  const table = (name: string) => rt("app.orders.place.numbered", { name });
  const row = (name: string) =>
    page
      .getByRole("button", { name: new RegExp(`^${table(name)}`) })
      .filter({ visible: true })
      .first();
  const title = (name: string) =>
    page.getByRole("heading", {
      level: 2,
      name: rt("app.orders.till.title", { place: table(name) }),
    });
  const close = page.getByRole("button", {
    name: rt("app.orders.close.place"),
  });
  await page.goto("/design/order-taking/station/till?state=chosen");
  await expect(title("9")).toBeVisible();
  await close.click();
  const closed = page
    .getByRole("status")
    .filter({ hasText: rt("app.orders.toast.closed", { place: table("9") }) });
  await expect(closed).toBeVisible();
  await row("4").click();
  await expect(title("4")).toBeVisible();
  await closed
    .getByRole("button", { name: rt("app.orders.toast.undo") })
    .click();
  await row("9").click();
  await expect(title("9")).toBeVisible();
  await expect(close).toBeEnabled();
  await expect(
    page.getByRole("button", { name: rt("app.orders.close.reopen") }),
  ).toHaveCount(0);
});

// On a phone the order chosen takes the list's place (P8a): one chosen at
// the foot of the till's list opens at the top, its way back and its title
// in sight.
test("the waiter mode demo's till opens an order chosen low in its list at the top", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "phone",
    "the order alone is the phone's",
  );
  await page.goto("/design/order-taking/station/till");
  const last = page
    .getByRole("main")
    .getByRole("button")
    .filter({ visible: true })
    .last();
  await expect(last).toBeVisible();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await last.click();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: new RegExp(`^${rt("app.orders.till.title", { place: "" }).trim()}`),
    }),
  ).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(
    page.getByRole("button", { name: rt("app.orders.station.till.back") }),
  ).toBeInViewport();
});

// The kitchen's gate (P8a) stands in the middle of the screen, with the
// foot under it at the bottom: on a phone, a tablet and a desktop alike.
test("the waiter mode demo's kitchen gate is centred on the screen", async ({
  page,
}) => {
  await page.goto("/design/order-taking/station/prep");
  const open = page.getByRole("button", {
    name: rt("app.orders.station.open"),
  });
  await expect(open).toBeVisible();
  const title = page
    .getByRole("heading", { level: 1 })
    .filter({ visible: true })
    .first();
  const top = (await title.boundingBox())?.y ?? 0;
  const button = await open.boundingBox();
  const bottom = (button?.y ?? 0) + (button?.height ?? 0);
  const height = page.viewportSize()?.height ?? 0;
  expect(Math.abs((top + bottom) / 2 - height / 2)).toBeLessThan(height * 0.15);
});

// The prep screen's lock on the twin (P8a): the kitchen's sheet, with its
// department and the name it offers, goes to the kitchen's twin.
test("the waiter mode demo's prep screen locks the device as the kitchen's screen", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "the walk is the phone's");
  await page.goto("/design/order-taking/prep?state=service");
  await page
    .getByRole("button", { name: rt("app.orders.stations.prep.lock") })
    .click();
  const sheet = page.getByRole("dialog", {
    name: rt("app.orders.stations.lock.prep.title"),
  });
  await expect(sheet.getByRole("radio", { name: "מטבח" })).toBeChecked();
  await expect(
    sheet.getByLabel(rt("app.orders.stations.lock.name")),
  ).toHaveValue(
    rt("app.orders.stations.lock.numbered", { name: "מטבח", n: 2 }),
  );
  await sheet
    .getByRole("button", { name: he.app.clock.station.lock.submit })
    .click();
  await expect(page).toHaveURL(/\/design\/order-taking\/station\/prep$/);
  await expect(
    page.getByRole("button", { name: rt("app.orders.station.open") }),
  ).toBeVisible();
});

// The desktop's table of what Shiran still has to serve reads each line as
// the phone's cards do: table 4's held mains carry the burger's allergy,
// and its starters their note.
test("the waiter mode demo's desktop table shows each line's allergy", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the table is the desktop's");
  const o = he.design.orderTaking;
  await page.goto("/design/order-taking/mine");
  const table = page.getByRole("table", { name: o.mine.tableTitle });
  await expect(table).toBeVisible();
  await expect(
    table.getByText(
      heT("design.orderTaking.line.allergy", { allergy: "שומשום" }),
    ),
  ).toBeVisible();
  await expect(
    table.getByText(heT("design.orderTaking.line.note", { note: "בלי שום" })),
  ).toBeVisible();
});

// A week's dates under the title read left to right, as everywhere else, so
// the first day stands on the left: "1.11–7.11", never "7.11–1.11". The
// schedule tab names its week in words, "1–7 בנובמבר", with the days in an
// isolate (`weekRange`), as in the message its share sends.
const subtitleRange = (sentence: string) => (main: Locator) =>
  main
    .locator("p")
    .filter({ hasText: sentence.split("<")[0] ?? "" })
    .locator('span[dir="ltr"]')
    .first();
const DAY_MONTHS = /^\d{1,2}\.\d{1,2}–\d{1,2}\.\d{1,2}$/;
for (const [path, rangeOn, shape] of [
  [
    "/design/shell/schedule",
    (main: Locator) =>
      main.locator("header p").filter({ hasText: /\d–\d/ }).first(),
    /^\u2066\d{1,2}–\d{1,2}\u2069 \S+$/,
  ],
  [
    "/design/shell/schedule/build",
    subtitleRange(he.app.build.subtitle),
    DAY_MONTHS,
  ],
  [
    "/design/shell/schedule/availability",
    subtitleRange(he.app.availability.subtitle),
    DAY_MONTHS,
  ],
  [
    "/design/shell/schedule/availability/team",
    subtitleRange(he.app.availability.subtitle),
    DAY_MONTHS,
  ],
] as const) {
  test(`the week's dates read left to right on ${path}`, async ({ page }) => {
    await page.goto(path);
    const range = rangeOn(page.getByRole("main"));
    await expect(range).toHaveText(shape);
    // The first date is drawn to the left of the last one.
    const [first, last] = await range.evaluate((element) => {
      const text = element.firstChild;
      if (!text) return [0, 0];
      const words = element.textContent ?? "";
      const at = (start: number) => {
        const r = document.createRange();
        r.setStart(text, start);
        r.setEnd(text, start + 1);
        return r.getBoundingClientRect().left;
      };
      return [at(words.search(/\d/)), at(words.indexOf("–") + 1)];
    });
    expect(first).toBeLessThan(last);
  });
}

// P5 on the twin: a dish cancelled with its reason, kept by the toast's
// undo and cancelled again; the beer given on the house, which the till's
// list marks with its price struck, the cancelled dish left out of it.
test("the waiter mode demo cancels a dish with a reason and its undo, and the manager's on the house shows at the till", async ({
  page,
}, testInfo) => {
  const shown = (locator: Locator) => locator.filter({ visible: true }).first();
  const dialog = page.getByRole("dialog");
  await page.goto(
    "/design/order-taking/floor/order?place=table-4&state=service",
  );
  if (testInfo.project.name === "phone") {
    await shown(
      page.getByRole("button", {
        name: new RegExp(`^${rt("app.orders.order.view.order")}`),
      }),
    ).click();
  }
  const fixHummus = shown(
    page.getByRole("button", {
      name: rt("app.orders.line.fix", { name: "חומוס" }),
    }),
  );
  const mistake = rt("app.orders.reasons.line.mistake");
  await fixHummus.click();
  await expect(dialog).toBeVisible();
  await expectCleanPage(page, "", true);
  // Closed with no choice, the sheet gives the focus back to what opened it.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(fixHummus).toBeFocused();
  await fixHummus.click();
  await dialog.getByRole("button", { name: mistake, exact: true }).click();
  const cancelled = rt("app.orders.line.cancelledWhy", { reason: mistake });
  await expect(shown(page.getByText(cancelled))).toBeVisible();
  await orderUndo(
    page,
    rt("app.orders.toast.cancelled", { name: "חומוס" }),
  ).click();
  await expect(page.getByText(cancelled)).toHaveCount(0);
  await fixHummus.click();
  await dialog.getByRole("button", { name: mistake, exact: true }).click();
  await expect(shown(page.getByText(cancelled))).toBeVisible();

  // The beer, on the house: the cancel held before it goes now.
  await shown(
    page.getByRole("button", {
      name: rt("app.orders.line.fix", { name: "בירה מהחבית" }),
    }),
  ).click();
  await dialog
    .getByRole("button", {
      name: rt("app.orders.reasons.comp.make_good"),
      exact: true,
    })
    .click();
  await expect(
    shown(
      page.getByText(
        rt("app.orders.line.comped", {
          reason: rt("app.orders.reasons.comp.make_good"),
        }),
      ),
    ),
  ).toBeVisible();

  await shown(
    page.getByRole("link", { name: rt("app.orders.rounds.till") }),
  ).click();
  await expect(page).toHaveURL(/\/floor\/till\?order=order-4/);
  const list = shown(
    page.getByRole("list", { name: rt("app.orders.till.byItem") }),
  );
  await expect(list).toContainText(rt("app.orders.till.free"));
  await expect(list).not.toContainText("חומוס");
  await expectCleanPage(page);
});

// Table 2, all served, closed from its till: the floor lists it under
// "נסגרו היום", and its till opens it again.
test("the waiter mode demo closes a table from the till, lists it under נסגרו היום, and opens it again", async ({
  page,
}, testInfo) => {
  const shown = (locator: Locator) => locator.filter({ visible: true }).first();
  const table2 = rt("app.orders.place.numbered", { name: "2" });
  await page.goto(
    "/design/order-taking/floor/till?order=order-2&state=service",
  );
  await shown(
    page.getByRole("button", { name: rt("app.orders.close.place") }),
  ).click();
  await expect(
    page.getByText(rt("app.orders.toast.closed", { place: table2 })),
  ).toBeVisible();
  const reopen = shown(
    page.getByRole("button", { name: rt("app.orders.close.reopen") }),
  );
  await expect(reopen).toBeEnabled();

  await throughTabBar(page, rt("modules.order_taking.mode.places"));
  const closed = page
    .getByRole("main")
    .locator("section")
    .filter({
      has: page.getByRole("heading", {
        level: 2,
        name: rt("app.orders.floor.closed.title"),
      }),
    });
  await expect(closed).toBeVisible();
  await expectCleanPage(page);
  await shown(
    closed.getByRole(testInfo.project.name === "desktop" ? "button" : "link", {
      name: new RegExp(`^${asIs(table2)}(\\D|$)`),
    }),
  ).click();
  await expect(page).toHaveURL(/\/floor\/till\?order=order-2/);
  await reopen.click();
  await expect(
    page.getByText(rt("app.orders.toast.reopened", { place: table2 })),
  ).toBeVisible();
  await expect(
    shown(page.getByRole("button", { name: rt("app.orders.close.place") })),
  ).toBeVisible();
});

// Table 4 moves to table 6, free: its page goes there and says where from.
test("the waiter mode demo moves an order to a free table", async ({
  page,
}, testInfo) => {
  const shown = (locator: Locator) => locator.filter({ visible: true }).first();
  await page.goto(
    "/design/order-taking/floor/order?place=table-4&state=service",
  );
  if (testInfo.project.name === "phone") {
    await shown(
      page.getByRole("button", {
        name: new RegExp(`^${rt("app.orders.order.view.order")}`),
      }),
    ).click();
  }
  await shown(
    page.getByRole("button", {
      name: new RegExp(`^${asIs(rt("app.orders.order.actions.move"))}`),
    }),
  ).click();
  const dialog = page.getByRole("dialog");
  const table6 = rt("app.orders.place.numbered", { name: "6" });
  await expect(
    dialog.getByRole("button", {
      name: rt("app.orders.place.numbered", { name: "7" }),
      exact: true,
    }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: table6, exact: true }).click();
  await expect(page).toHaveURL(/place=table-6$/);
  await expect(
    page.getByRole("heading", { level: 1, name: table6 }),
  ).toBeVisible();
  const moved = rt("app.orders.toast.moved", { place: table6 });
  await expect(page.getByText(moved)).toBeVisible();
  await expect(orderUndo(page, moved)).toBeFocused();
  // Under the title, where it came from.
  const from = `${he.app.orders.order.movedFrom.split("{from}")[0] ?? ""}${rt(
    "app.orders.place.numbered",
    { name: "4" },
  )}`;
  await expect(
    shown(page.getByText(new RegExp(`^${asIs(from)}`))),
  ).toBeVisible();
});

// A round that hasn't gone for ten minutes asks (P7): taken off the phone,
// with the toast's "ביטול" taking the focus, back on its undo, then sent;
// on a phone the question shows over the items too, and the floor's tile no
// longer says it hasn't gone.
test("the waiter mode demo's round that waited asks, comes back on its undo, and goes", async ({
  page,
}, testInfo) => {
  const shown = (locator: Locator) => locator.filter({ visible: true }).first();
  const table6 = rt("app.orders.place.numbered", { name: "6" });
  const question = rt("app.orders.outbox.ask", { count: 12 });
  await page.goto(
    "/design/order-taking/floor/order?place=table-6&state=asking",
  );
  // The phone opens on the order, where the round is; over the items too.
  await expect(shown(page.getByText(question))).toBeVisible();
  if (testInfo.project.name === "phone") {
    await shown(
      page.getByRole("button", {
        name: new RegExp(`^${asIs(rt("app.orders.order.view.add"))}`),
      }),
    ).click();
    await expect(shown(page.getByText(question))).toBeVisible();
  }
  await shown(
    page.getByRole("button", {
      name: rt("app.orders.outbox.removeLabel", { place: table6 }),
    }),
  ).click();
  const removed = rt("app.orders.toast.roundRemoved", { place: table6 });
  await expect(page.getByText(removed)).toBeVisible();
  await expect(orderUndo(page, removed)).toBeFocused();
  await orderUndo(page, removed).click();
  await expect(shown(page.getByText(question))).toBeVisible();
  await shown(
    page.getByRole("button", {
      name: rt("app.orders.outbox.sendLabel", { place: table6 }),
    }),
  ).click();
  await expect(page.getByText(question).filter({ visible: true })).toHaveCount(
    0,
  );
  await shown(
    page.getByRole("link", { name: rt("app.orders.order.noPlace.back") }),
  ).click();
  await expect(page).toHaveURL(/\/design\/order-taking\/floor$/);
  const tile6 = shown(
    page.getByRole("link", {
      name: new RegExp(`^${asIs(rt("app.orders.place.kind"))}\\s*6(\\D|$)`),
    }),
  );
  await expect(tile6).toBeVisible();
  await expect(tile6).not.toContainText(rt("app.orders.floor.state.unsent"));
});

// The kitchen strikes table 4's hummus, and still makes its focaccia. Its
// held mains are a ticket of their own, after it.
test("the waiter mode demo's kitchen strikes a cancelled dish", async ({
  page,
}) => {
  await page.goto("/design/order-taking/prep?state=fixed");
  const ticket = page
    .getByRole("article", {
      name: rt("app.orders.prep.label", {
        place: rt("app.orders.place.numbered", { name: "4" }),
        department: "מטבח",
      }),
    })
    .filter({ visible: true })
    .first();
  await expect(ticket).toContainText(rt("app.orders.line.cancelled"));
  await expect(ticket).toContainText("פוקאצ'ה");
});

// The owner's line on taking orders' settings: the day's counts, no shekels,
// leading to the activity log.
test("the owner's line counts the day's fixes", async ({ page }) => {
  await page.goto("/design/shell/manage/order_taking");
  const line = page.getByRole("link", {
    name: new RegExp(
      `^${asIs(heT("app.manage.orderFixes.today", { takenBack: 3, cancelled: 2, comped: 1 }))}`,
    ),
  });
  await expect(line.filter({ visible: true })).toBeVisible();
  await expect(line).toHaveAttribute("href", "/design/shell/manage/activity");
  await expect(line).not.toContainText("₪");
});

// The file demo, hydrated: its buttons answer and its boxes are laid out
// (CI pressed and measured before it was, twice).
async function openFileDemo(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

// The holders' view of the file on its twins (profile H6a): the duties, the
// twin's code (123456) and the file open, its account shown for a minute;
// the hour's limit in words; a manager's count with no way in; the
// accountant's Home leading to the files, and on to a file as the
// accountant reads it; and a link to /me/file that names nothing missing.
// The twins keep nothing.
const hf = he.app.team.file;

test("the file twin opens with the duties, then a code, and the account shows for a minute", async ({
  page,
}) => {
  await page.clock.install();
  await openFileDemo(page, "/design/shell/team/noa/file");
  await expect(
    page.getByRole("heading", { name: hf.duties.title }),
  ).toBeVisible();
  // The file's own check as it opens is answered before the minute below
  // passes, on the twin's channel (`hearFileCheck`).
  const checked = await hearFileCheck(page, FILE_TABS_TWIN_CHANNEL);
  await page.getByRole("button", { name: hf.duties.confirm }).click();
  const boxes = page.getByLabel(hf.code.label);
  await expect(boxes).toBeVisible();
  await boxes.fill("123456");
  await expect(page).toHaveURL(/\/design\/shell\/team\/noa\/file\?state=open$/);
  await checked();
  const bank = page.getByRole("region", { name: hf.sections.bank });
  await expect(bank.getByText("•••0001")).toBeVisible();
  await bank.getByRole("button", { name: he.app.file.masked.show }).click();
  await expect(bank.getByText("100001")).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(bank.getByText("100001")).toHaveCount(0);
  await expect(bank.getByText("•••0001")).toBeVisible();
});

// The week after the holder's own phone change (20261127000400): no code
// goes, and the card says from when the files open.
test("the file twin held after a phone change says when the files open, with no code to send", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/team/noa/file?state=held");
  await expect(
    page.getByRole("heading", { name: hf.locked.title }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("main")
      .getByRole("status")
      .filter({ hasText: hf.code.phoneHold.split("{date}")[0] ?? "" }),
  ).toHaveText(
    heT("app.team.file.code.phoneHold", { date: "27 בנובמבר 2026" }),
  );
  await expect(
    page.getByRole("button", { name: hf.locked.send }),
  ).toBeDisabled();
  await expect(page.getByLabel(hf.code.label)).toHaveCount(0);
  // No "אני לא רובוט" check while no code can go, not even a failed one's
  // line above the switched-off send.
  await openFileDemo(
    page,
    "/design/shell/team/noa/file?state=held&captcha=failed",
  );
  await expect(
    page.getByRole("button", { name: hf.locked.send }),
  ).toBeDisabled();
  await expect(page.locator("[data-captcha]")).toHaveCount(0);
  await expect(page.getByText(he.ui.captcha.failed)).toHaveCount(0);
});

test("the file twin's reveal over the limit says so in words", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/team/noa/file?state=limit");
  const identity = page.getByRole("region", { name: hf.sections.identity });
  await identity.getByRole("button", { name: he.app.file.masked.show }).click();
  await expect(identity.getByRole("alert")).toHaveText(hf.reveal.limit);
  await expect(identity.getByText("000000018")).toHaveCount(0);
  await expect(
    identity.getByRole("button", { name: he.app.file.masked.show }),
  ).toBeEnabled();
});

test("the manager's twin sees a count and no way into the file", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/team/yoav?file=manager");
  await expect(
    page.getByText(heT("app.team.file.card.missingCount", { count: 2 })),
  ).toBeVisible();
  await expect(page.getByText(hf.card.onlyHolders)).toBeVisible();
  await expect(
    page.getByRole("link", { name: hf.card.open }).filter({ visible: true }),
  ).toHaveCount(0);
  for (const group of Object.values(hf.groups)) {
    await expect(page.getByRole("main").getByText(group)).toHaveCount(0);
  }
});

test("the accountant's Today twin leads to the files", async ({ page }) => {
  await openFileDemo(page, "/design/shell/today/accountant?files=missing");
  const card = page.getByRole("region", {
    name: he.app.home.accountant.files.title,
  });
  await expect(
    card.getByText(heT("app.home.accountant.files.missing", { count: 2 })),
  ).toBeVisible();
  await card
    .getByRole("link", { name: he.app.home.accountant.files.open })
    .click();
  await expect(page).toHaveURL(/\/design\/shell\/team\?file=accountant$/);
  await expect(page.getByText(hf.filesOnly.note)).toBeVisible();
  const yoav = page
    .getByRole("link", { name: /יואב לוי/ })
    .filter({ visible: true })
    .first();
  await expect(yoav).toHaveAttribute(
    "href",
    "/design/shell/team/yoav/file?as=accountant",
  );

  // The file as the accountant reads it: back to the files, and no link to
  // send from a profile the accountant never sees.
  await yoav.click();
  await expect(page).toHaveURL(
    /\/design\/shell\/team\/yoav\/file\?as=accountant$/,
  );
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", { name: hf.page.backTeam, exact: true }),
  ).toHaveAttribute("href", "/design/shell/team?file=accountant");
  await main.getByRole("button", { name: hf.duties.confirm }).click();
  await page.getByLabel(hf.code.label).fill("123456");
  await expect(page).toHaveURL(
    /\/design\/shell\/team\/yoav\/file\?state=open&as=accountant$/,
  );
  await expect(
    main.getByText(hf.rows.missing, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    main.getByText(heT("app.team.file.rows.missingHint", { first: "יואב" })),
  ).toHaveCount(0);
});

test("Yoav's twin shares a link to /me/file that names no detail", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/team/yoav?file=holder");
  await page
    .getByRole("button", { name: hf.card.share })
    .filter({ visible: true })
    .click();
  const sheet = page.getByRole("dialog", { name: hf.card.shareTitle });
  await expect(sheet).toBeVisible();
  const message = (await sheet.textContent()) ?? "";
  expect(message).toContain("/me/file");
  for (const group of Object.values(hf.groups)) {
    expect(message).not.toContain(group);
  }
});

// The worker's own file on Noa's twin (profile H5a). An account number the
// check doubts is said in words, kept with "המספר נכון, לשמור", and saved
// past the twin's code; the twin keeps nothing.
test("the file demo warns about an account number in words and saves past it", async ({
  page,
}) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=bank&state=warning");
  const bank = page.getByRole("region", { name: f.steps.name.bank });
  await expect(bank.getByText(f.bank.warning.checkDigit)).toBeVisible();
  // The step's own: the dock's on a phone and a tablet, the section's on a
  // desktop (whose summary offers the same press).
  const confirm = bank
    .getByRole("button", { name: f.bank.confirm, exact: true })
    .filter({ visible: true });
  // Only the warning is in the way: said above the action, which can be
  // pressed and takes the person to the number.
  const checkFirst = page
    .getByText(heT("app.file.bank.checkFirst", { keep: f.bank.keep }))
    .filter({ visible: true });
  await expect(checkFirst).toBeVisible();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(bank.getByLabel(f.bank.account)).toBeFocused();
  await expect(page.getByLabel(f.bank.code.label)).toHaveCount(0);
  await bank.getByRole("button", { name: f.bank.keep }).click();
  await expect(
    bank.getByText(heT("app.file.bank.kept", { business: "מסעדת הדגמה" })),
  ).toBeVisible();
  await expect(checkFirst).toHaveCount(0);
  await confirm.click();
  const code = page.getByLabel(f.bank.code.label);
  await expect(code).toBeVisible();
  await code.fill("123456");
  await expect(
    bank.getByText(
      heT("app.file.bank.savedWarned", { business: "מסעדת הדגמה" }),
    ),
  ).toBeVisible();
  await expect(bank.getByText("•••0002")).toBeVisible();
  await expectCleanPage(page);
});

test("the file demo's own ID shows for a minute", async ({ page }) => {
  const f = he.app.file;
  await page.clock.install();
  await openFileDemo(page, "/design/shell/me/file?step=identity");
  const identity = page.getByRole("region", { name: f.steps.name.identity });
  await expect(identity.getByText("•••0018")).toBeVisible();
  await identity.getByRole("button", { name: f.masked.show }).click();
  await expect(identity.getByText("000000018")).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(identity.getByText("•••0018")).toBeVisible();
  await expect(identity.getByText("000000018")).toHaveCount(0);
});

// One step at a time under the steps bar on a phone, the steps beside the
// one on screen on a tablet, and every step with the summary's one main
// action on a desktop: the same file, the same words.
test("the file demo reads the same in each device's shape", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  const project = testInfo.project.name;
  await openFileDemo(page, "/design/shell/me/file");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: heT("app.file.title", { business: "מסעדת הדגמה" }),
    }),
  ).toBeVisible();
  // The steps' own sections, by their titles.
  const sections = page
    .getByRole("region", {
      name: new RegExp(`^(${Object.values(f.steps.name).join("|")})$`),
    })
    .filter({ visible: true });
  const steps = page
    .getByRole("complementary", { name: f.steps.title })
    .filter({ visible: true });
  // Stopped at the account, the step on screen: the summary's one main
  // action is the account's own, never a way to where the person is.
  const main = steps.getByRole("button", { name: f.bank.confirm });
  const toBank = page
    .getByRole("button", { name: f.actions.finish.bank })
    .filter({ visible: true });
  if (project === "phone") {
    await expect(
      page.getByText(heT("app.file.steps.count", { current: 4, count: 6 })),
    ).toBeVisible();
    await expect(sections).toHaveCount(1);
    await expect(steps).toHaveCount(0);
  } else if (project === "tablet") {
    await expect(steps).toHaveCount(1);
    await expect(sections).toHaveCount(1);
    await expect(
      steps.getByRole("link", {
        name: `${f.steps.name.bank} · ${f.steps.state.open}`,
      }),
    ).toHaveAttribute("aria-current", "step");
  } else {
    await expect(steps).toHaveCount(1);
    await expect(sections).toHaveCount(6);
    await expect(main).toBeVisible();
    await expect(toBank).toHaveCount(0);
  }
  await expect(
    page.getByRole("region", { name: f.steps.name.bank }),
  ).toBeVisible();
});

// On a desktop the step that keeps the file back is on screen already: the
// summary's accent action does what that step's own does, so a press always
// shows something (H5a's check of the second review): it says what is
// missing and goes there, sends the code, offers nothing while the code's
// boxes are up (as the dock doesn't: the code confirms itself), and goes on
// once the account is in (H5a's last check).
test("the file demo's summary does the open step's own action on a desktop", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The summary is a desktop's.");
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file");
  const bank = page.getByRole("region", { name: f.steps.name.bank });
  const summary = page.getByRole("complementary", { name: f.steps.title });
  const own = summary.getByRole("button", { name: f.bank.confirm });
  await expect(own).toBeEnabled();

  await own.click();
  await expect(bank.locator('[aria-invalid="true"]').first()).toBeFocused();
  await expect(
    bank
      .getByText(heT("app.file.missingRequired", { count: 5 }))
      .filter({ visible: true }),
  ).toBeVisible();

  await bank.getByLabel(f.bank.paste).fill("12-600-100001");
  await bank.getByRole("radio", { name: f.bank.self, exact: true }).check();
  await bank
    .getByRole("checkbox", {
      name: heT("app.file.bank.instruction", {
        form: "f",
        business: "מסעדת הדגמה",
      }),
    })
    .check();
  await own.click();
  const code = page.getByLabel(f.bank.code.label);
  await expect(code).toBeVisible();
  // With the boxes up, no press named for a confirmation that only moves
  // the focus: why the file waits is said, and the digits stay.
  await code.pressSequentially("12");
  await expect(own).toHaveCount(0);
  await expect(summary.getByText(f.actions.sendWaits)).toBeVisible();
  await expect(bank.locator('input[name="code"]')).toHaveValue("12");

  await code.pressSequentially("3456");
  await expect(
    bank.getByText(heT("app.file.bank.saved", { business: "מסעדת הדגמה" })),
  ).toBeVisible();
  await summary.getByRole("button", { name: f.actions.continue }).click();
  await expect(page).toHaveURL(/step=pension/);
});

// Pension, the step on screen with nothing chosen: the summary's action says
// so and goes to the first answer.
test("the file demo's summary marks the pension's answer on a desktop", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The summary is a desktop's.");
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?state=saved&step=pension");
  const pension = page.getByRole("region", { name: f.steps.name.pension });
  await page
    .getByRole("complementary", { name: f.steps.title })
    .getByRole("button", { name: f.actions.savePension })
    .click();
  await expect(
    pension.getByRole("radio", { name: f.pension.yes }),
  ).toBeFocused();
  await expect(page).toHaveURL(/step=pension/);
});

/** A step's main action: the dock's on a phone and a tablet, its own save on a desktop. */
const fileStepAction = (
  page: Page,
  region: Locator,
  project: string,
  desktopLabel: string,
) =>
  project === "desktop"
    ? region.getByRole("button", { name: desktopLabel })
    : page
        .getByRole("button", { name: he.app.file.actions.next, exact: true })
        .filter({ visible: true });

// Every refusal of a filled step has words, and its main action can be
// pressed to show them: an old five-digit zip, an apartment past its ten
// characters, a birth year of two digits.
test("the file demo says under each field what keeps a step from saving", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  const project = testInfo.project.name;
  await openFileDemo(page, "/design/shell/me/file?step=address");
  const address = page.getByRole("region", { name: f.steps.name.address });
  const apartment = address.getByLabel(
    heT("app.file.optionalField", { field: f.address.apartment }),
  );
  await apartment.fill("12345678901");
  await expect(
    address.getByText(
      f.tooLong.replace(/<\/?ltr>/g, "").replace("{max}", "10"),
    ),
  ).toBeVisible();
  await apartment.fill("3");
  await address
    .getByLabel(heT("app.file.optionalField", { field: f.address.zip }))
    .fill("61000");
  const saveAddress = fileStepAction(
    page,
    address,
    project,
    f.actions.saveAddress,
  );
  await expect(saveAddress).toBeEnabled();
  await saveAddress.click();
  await expect(address.getByText(f.address.zipInvalid)).toBeVisible();
  await expect(page).toHaveURL(/step=address/);

  await openFileDemo(page, "/design/shell/me/file?step=identity");
  const identity = page.getByRole("region", { name: f.steps.name.identity });
  const year = identity
    .getByRole("group", { name: f.identity.birthDate })
    .getByLabel(f.date.year);
  await year.fill("95");
  await year.blur();
  await expect(identity.getByText(f.date.yearShort)).toBeVisible();
  // Every box shows a value: nothing is said to be missing.
  await expect(
    page.getByText(heT("app.file.missingRequired", { count: 1 })),
  ).toHaveCount(0);
  await expect(
    fileStepAction(page, identity, project, f.actions.saveIdentity),
  ).toBeEnabled();
});

// A town typed and left: the one it names is chosen; a choice made stays
// until another is; and words that choose nothing say so.
test("the file demo never takes a town typed for one chosen", async ({
  page,
}) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=address");
  const address = page.getByRole("region", { name: f.steps.name.address });
  const town = address.getByRole("combobox", { name: f.address.city });
  await expect(town).toHaveValue("תל אביב - יפו");

  await town.fill("חיפה");
  await expect(
    page.getByRole("option", { name: "חיפה", exact: true }),
  ).toBeVisible();
  await town.blur();
  await expect(town).toHaveValue("חיפה");

  // Several towns: the one chosen before stays.
  await town.fill("מודיעין");
  await expect(page.getByRole("option").first()).toBeVisible();
  await town.blur();
  await expect(town).toHaveValue("חיפה");
  await expect(address.getByText(f.address.cityUnpicked)).toHaveCount(0);

  // Emptied, then words that choose nothing: said under the field.
  await town.fill("");
  await town.blur();
  await town.fill("מודיעין");
  await expect(page.getByRole("option").first()).toBeVisible();
  await town.blur();
  await expect(town).toHaveValue("מודיעין");
  await expect(address.getByText(f.address.cityUnpicked)).toBeVisible();
  await expect(town).toHaveAttribute("aria-invalid", "true");
});

// The English file draws its dock in a left-to-right frame inside the
// Hebrew shell: shrunk on a phone, the tab bar keeps its corner and the
// dock stays beside it, never over it.
test("the file demo in English keeps its dock beside the shrunk tab bar", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Only a phone's bar shrinks.");
  await page.setViewportSize({ width: 390, height: 600 });
  await openFileDemo(page, "/design/shell/me/file?lang=en&step=address");
  const next = page
    .getByRole("button", { name: en.app.file.actions.next, exact: true })
    .filter({ visible: true });
  await expect(next).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect(page.locator("nav[data-tab-compact]")).toHaveCount(1);
  const bar = page.locator("nav[data-tab-compact] ul");
  await expect
    .poll(async () => {
      const [button, tabs] = await Promise.all([
        next.boundingBox(),
        bar.boundingBox(),
      ]);
      if (!button || !tabs) return "unseen";
      const apart =
        button.x + button.width <= tabs.x + 1 ||
        tabs.x + tabs.width <= button.x + 1;
      return apart ? "beside" : "over";
    })
    .toBe("beside");
});

/** A step's floating dock on the file demo: its notice and its buttons. */
const stepDock = (page: Page, step: FileStep) =>
  page.locator(`#file-${step} [data-step-dock] > :last-child`);

/**
 * How far above the top of a step's dock the bottom of its last controls
 * sits, in px ("אמשיך אחר כך", then "למה מבקשים את זה"): below 0, under it.
 * Null while one of them is not on screen.
 */
async function lastControlsOverDock(page: Page, step: FileStep) {
  const f = he.app.file;
  const section = page.locator(`#file-${step}`);
  const [later, why, dock] = await Promise.all([
    section
      .getByRole("link", { name: f.actions.later, exact: true })
      .last()
      .boundingBox(),
    section
      .getByRole("button", { name: f.why, exact: true })
      .last()
      .boundingBox(),
    stepDock(page, step).boundingBox(),
  ]);
  if (!later || !why || !dock) return null;
  return Math.round(
    dock.y - Math.max(later.y + later.height, why.y + why.height),
  );
}

// At the end of each step on a phone and a tablet, its last controls sit
// above its dock, with the tab bar shrunk by the scroll down and with it
// full: the room the dock keeps comes after them (CI at 390 px, before:
// "למה מבקשים את זה" under the dock's notice while the bar was full). The
// bar's mark alone moves the dock (`FloatingDock`), so taking it off puts
// the dock where the full bar does, as a climb of 140px opens the bar, at
// the same end of the page.
test("the file demo keeps each step's last controls above its dock", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === "desktop",
    "A desktop's dock is in its corner, beside the steps.",
  );
  const width = page.viewportSize()?.width ?? 390;
  await page.setViewportSize({ width, height: 600 });
  const shrunk = page.locator("nav[data-tab-compact]");
  for (const step of FILE_STEPS) {
    await openFileDemo(page, `/design/shell/me/file?step=${step}`);
    await expect(stepDock(page, step)).toBeVisible();
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    const scrolled = await page.evaluate(() => window.scrollY);
    // Past its first 40px the bar shrinks; short of them it stays full.
    await expect(shrunk).toHaveCount(scrolled > 40 ? 1 : 0);
    await expect
      .poll(() => lastControlsOverDock(page, step), {
        message: `${step}: the bar as the scroll left it`,
      })
      .toBeGreaterThanOrEqual(0);
    await page.evaluate(() =>
      document
        .querySelector("nav[data-tab-compact]")
        ?.removeAttribute("data-tab-compact"),
    );
    await expect(shrunk).toHaveCount(0);
    await expect
      .poll(() => lastControlsOverDock(page, step), {
        message: `${step}: the bar full`,
      })
      .toBeGreaterThanOrEqual(0);
  }
});

/**
 * What holds the focus on a step of the file demo, and how far above the
 * top of the step's dock its bottom sits, in px (below 0, under it). Null
 * once the focus is past the step's own controls: in its dock, or out of
 * the step.
 */
async function focusOverDock(page: Page, step: FileStep) {
  return await page.evaluate((id) => {
    const section = document.getElementById(id);
    const active = document.activeElement;
    if (
      !section ||
      !(active instanceof HTMLElement) ||
      !section.contains(active) ||
      active.closest("[data-step-dock]")
    ) {
      return null;
    }
    const dock = section.querySelector("[data-step-dock] > :last-child");
    if (!dock) return null;
    const words = active.getAttribute("aria-label") ?? active.textContent;
    return {
      what: `${active.tagName.toLowerCase()}#${active.id} ${words?.trim() ?? ""}`,
      over: Math.round(
        dock.getBoundingClientRect().top -
          active.getBoundingClientRect().bottom,
      ),
    };
  }, `file-${step}`);
}

// Tab through each step on a phone and a tablet, from its title: every
// control it reaches comes into view clear of the dock and the tab bar,
// the page scrolling up to it while it would sit under them (WCAG 2.4.11).
// The browser counts nothing fixed over the page, so before, a control
// already on screen under the dock stayed there, at 820 px the why button
// and "אמשיך אחר כך" wholly.
test("the file demo brings each control Tab reaches clear of its dock", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === "desktop",
    "A desktop's dock is in its corner, beside the steps.",
  );
  const width = page.viewportSize()?.width ?? 390;
  await page.setViewportSize({ width, height: 600 });
  for (const step of FILE_STEPS) {
    await openFileDemo(page, `/design/shell/me/file?step=${step}`);
    await expect(stepDock(page, step)).toBeVisible();
    await page.locator(`#file-${step} h2`).first().focus();
    let reached = 0;
    for (let press = 0; press < 80; press += 1) {
      await page.keyboard.press("Tab");
      const focus = await focusOverDock(page, step);
      if (!focus) break;
      reached += 1;
      await expect
        .poll(async () => (await focusOverDock(page, step))?.over, {
          message: `${step}: ${focus.what}`,
        })
        .toBeGreaterThanOrEqual(0);
    }
    expect(reached, `${step}: no control of its own reached`).toBeGreaterThan(
      0,
    );
  }
});

// A laptop leaves less than the screen's 900px: the summary's action stays
// in view beside the steps, a new file's six included. A new file has
// nothing to send yet: the welcome's way in is the page's main action, and
// the summary's leads, quiet, to the first detail.
test("the file demo keeps its main action in view on a laptop", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The summary is a desktop's.");
  await page.setViewportSize({ width: 1440, height: 780 });
  await openFileDemo(page, "/design/shell/me/file?state=new");
  const f = he.app.file;
  await expect(
    page
      .getByRole("button", { name: f.welcome.start })
      .filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", {
      name: heT("app.file.actions.send", { business: "מסעדת הדגמה" }),
    }),
  ).toHaveCount(0);
  const finish = page
    .getByRole("button", { name: f.actions.finish.identity })
    .filter({ visible: true });
  await expect(finish).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(finish).toBeInViewport({ ratio: 1 });
});

// The welcome's card over the hero grows down as its words do (a narrow
// phone, larger text), never up over the title.
test("the file demo's welcome keeps its card under the title", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "A narrow phone's.");
  await page.setViewportSize({ width: 320, height: 700 });
  await openFileDemo(page, "/design/shell/me/file?state=new");
  const title = page.getByText(
    heT("app.file.welcome.title", { business: "מסעדת הדגמה" }),
  );
  const card = page
    .getByText(heT("app.file.welcome.body", { count: 6 }))
    .locator("..");
  await expect(title).toBeVisible();
  await expect(card).toBeVisible();
  const [titleBox, cardBox] = await Promise.all([
    title.boundingBox(),
    card.boundingBox(),
  ]);
  expect(titleBox && cardBox).toBeTruthy();
  if (!titleBox || !cardBox) return;
  expect(cardBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
});

// The twin keeps nothing, so its language is its address: the button above
// and step 0 switch it there, and step 0 shows the file's language until
// one is picked on it (H5a's second review).
test("the file demo switches language with the button, and step 0 follows", async ({
  page,
}) => {
  const f = he.app.file;
  const e = en.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=start");
  await page.getByRole("button", { name: f.language.switch }).click();
  await expect(page).toHaveURL(/[?&]lang=en/);
  const english = page.locator('[dir="ltr"][lang="en"]');
  const first = english.getByRole("region", { name: e.steps.name.start });
  await expect(first.getByRole("radio", { name: e.start.en })).toBeChecked();
  await expect(
    first.getByRole("radio", { name: e.start.he }),
  ).not.toBeChecked();
  await english.getByRole("button", { name: e.language.switch }).click();
  await expect(page).not.toHaveURL(/lang=en/);
  await expect(
    page
      .getByRole("region", { name: f.steps.name.start })
      .getByRole("radio", { name: f.start.he }),
  ).toBeChecked();
});

// A step opened from another takes the focus at its title: a keyboard and a
// screen reader go on from there, not from the top of the page.
test("the file demo puts the focus on the step it opens", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === "desktop",
    "The dock is a phone's and a tablet's.",
  );
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=start");
  await page
    .getByRole("button", { name: f.actions.next, exact: true })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/step=identity/);
  await expect(
    page.getByRole("heading", { level: 2, name: f.steps.name.identity }),
  ).toBeFocused();
});

// A desktop's account says what is missing beside its own action, which can
// always be pressed, and goes to the first field it is about.
test("the file demo's account on a desktop says what is missing", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "A desktop's own save.");
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=bank");
  const bank = page.getByRole("region", { name: f.steps.name.bank });
  const confirm = bank.getByRole("button", { name: f.bank.confirm });
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(
    bank
      .getByText(heT("app.file.missingRequired", { count: 5 }))
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(bank.locator('[aria-invalid="true"]').first()).toBeFocused();
});

// The steps' lifted shadow is never cut into a box: a tablet's list has no
// scroll box at all, and a desktop's leaves the shadow its room.
test("the file demo's steps keep their shadow whole", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone has no list beside.");
  await openFileDemo(page, "/design/shell/me/file");
  const box = page
    .getByRole("complementary", { name: he.app.file.steps.title })
    .getByRole("list")
    .first()
    .locator("..");
  const style = await box.evaluate((element) => {
    const css = getComputedStyle(element);
    return {
      overflow: css.overflowY,
      start: Number.parseFloat(css.paddingInlineStart),
      end: Number.parseFloat(css.paddingInlineEnd),
    };
  });
  if (testInfo.project.name === "tablet") {
    expect(style.overflow).toBe("visible");
  } else {
    // The float shadow reaches about 30px beside the list.
    expect(style.start).toBeGreaterThanOrEqual(30);
    expect(style.end).toBeGreaterThanOrEqual(30);
  }
});

// A desktop shows every step at once: one way back to the profile (above
// them) and one way to the notice (beside them), never one per step.
test("the file demo says 'later' and a step's 'why' only below a desktop", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=address");
  const later = page
    .getByRole("link", { name: f.actions.later })
    .filter({ visible: true });
  const why = page
    .getByRole("button", { name: f.why, exact: true })
    .filter({ visible: true });
  const expected = testInfo.project.name === "desktop" ? 0 : 1;
  await expect(later).toHaveCount(expected);
  await expect(why).toHaveCount(expected);
});

// The file goes only once its details are in: until then its action leads
// to the first one open. Done says "סיימת" only with nothing open, and its
// main action is the way back to the profile.
test("the file demo sends only a file with its details in", async ({
  page,
}) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=form101");
  await expect(
    page.getByRole("button", {
      name: heT("app.file.actions.send", { business: "מסעדת הדגמה" }),
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: f.actions.finish.bank })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/step=bank/);

  await openFileDemo(page, "/design/shell/me/file?step=done");
  await expect(
    page.getByRole("heading", {
      name: heT("app.file.done.titleLeft", { count: 3 }),
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: f.done.title, exact: true }),
  ).toHaveCount(0);

  await openFileDemo(page, "/design/shell/me/file?state=done");
  await expect(
    page.getByRole("heading", { name: f.done.title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: f.done.profile })
    .filter({ visible: true })
    .click();
  // Back to the profile's twin that tells this same file: everything in.
  await expect(page).toHaveURL(/\/design\/shell\/me\?file=done$/);
});

// A number shown and the screen left: Next keeps the screen to show again,
// and it comes back with the dots, never the number.
test("the file demo's own ID is hidden again after leaving the screen", async ({
  page,
}) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=identity");
  const identity = page.getByRole("region", { name: f.steps.name.identity });
  await identity.getByRole("button", { name: f.masked.show }).click();
  await expect(identity.getByText("000000018")).toBeVisible();
  await page.getByRole("link", { name: f.back, exact: true }).click();
  await expect(page).toHaveURL(/\/design\/shell\/me\?file=missing$/);
  await page.goBack();
  await expect(page).toHaveURL(/step=identity/);
  await expect(identity.getByText("•••0018")).toBeVisible();
  await expect(page.getByText("000000018")).toHaveCount(0);
});

// "החלפת החשבון" by mistake: "השארת החשבון הנוכחי" goes back to the saved one.
test("the file demo goes back to the saved account", async ({ page }) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=bank&state=saved");
  const bank = page.getByRole("region", { name: f.steps.name.bank });
  await bank.getByRole("button", { name: f.bank.change }).click();
  await expect(bank.getByLabel(f.bank.paste)).toBeFocused();
  await bank.getByRole("button", { name: f.bank.keepCurrent }).click();
  await expect(bank.getByText("•••0001")).toBeVisible();
  await expect(bank.getByLabel(f.bank.paste)).toHaveCount(0);
});

// The week after a phone change: the day it opens, and no code until then.
test("the file demo holds the account's code after a phone change", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=bank&state=hold");
  const words = heT("app.file.bank.phoneHold", { date: "27 בנובמבר 2026" });
  const bank = page.getByRole("region", { name: f.steps.name.bank });
  await expect(bank.getByText(words).filter({ visible: true })).toBeVisible();
  await expect(
    bank
      .getByRole("button", { name: f.bank.confirm, exact: true })
      .filter({ visible: true }),
  ).toBeDisabled();
  if (testInfo.project.name !== "desktop") return;
  // The summary's action is the account's own: held too, and says why.
  const summary = page.getByRole("complementary", { name: f.steps.title });
  await expect(
    summary.getByRole("button", { name: f.bank.confirm }),
  ).toBeDisabled();
  await expect(summary.getByText(words)).toBeVisible();
});

// A move with this year's 101 handed in: an updated one is due within a
// week, said on the address step, which stays; the same press again goes
// on. The address saved as it was is no move, and goes on at once, as in
// the app.
test("the file demo says an updated 101 is due after a move", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  const project = testInfo.project.name;
  await openFileDemo(page, "/design/shell/me/file?state=done&step=address");
  const address = page.getByRole("region", { name: f.steps.name.address });
  const save = fileStepAction(page, address, project, f.actions.saveAddress);
  const due = address.getByText(
    heT("app.file.changeDue", { date: "1 בדצמבר 2026" }),
  );
  await address.getByLabel(f.address.number, { exact: true }).fill("14");
  await save.click();
  await expect(due).toBeVisible();
  await expect(page).toHaveURL(/step=address/);
  await save.click();
  await expect(page).toHaveURL(/step=bank/);

  await openFileDemo(page, "/design/shell/me/file?state=done&step=address");
  await save.click();
  await expect(page).toHaveURL(/step=bank/);
  await expect(due).toHaveCount(0);
});

// A document's number too short says how many characters it needs.
test("the file demo says how long a document's number needs to be", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=identity");
  const identity = page.getByRole("region", { name: f.steps.name.identity });
  await identity
    .getByRole("radio", { name: f.identity.other, exact: true })
    .check();
  await identity.getByLabel(f.identity.otherName).fill("תעודת עובד");
  await identity.getByLabel(f.identity.otherNumber).fill("AB1");
  await fileStepAction(
    page,
    identity,
    testInfo.project.name,
    f.actions.saveIdentity,
  ).click();
  await expect(
    identity.getByText(
      heT.markup("app.file.identity.documentShort", {
        min: 4,
        ltr: (chunks: string) => chunks,
      }),
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/step=identity/);
});

// What each business asks of the hiring file (profile H5b), on Noa's twin:
// steps left out, Form 101's link, the send on the done screen, Today's bank
// change, and the owner's settings typed left to right. Nothing is kept.
test("the file demo leaves out what the business doesn't ask", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?ask=lean");
  await expect(
    page.getByRole("region", { name: f.steps.name.bank, exact: true }),
  ).toHaveCount(0);
  if (testInfo.project.name === "phone") {
    await expect(
      page.getByText(heT("app.file.steps.count", { current: 3, count: 4 })),
    ).toBeVisible();
  } else {
    await expect(
      page
        .getByRole("complementary", { name: f.steps.title })
        .getByRole("list")
        .first()
        .getByRole("listitem"),
    ).toHaveCount(4);
  }
  if (testInfo.project.name === "desktop") {
    const sections = page
      .getByRole("region", {
        name: new RegExp(`^(${Object.values(f.steps.name).join("|")})$`),
      })
      .filter({ visible: true });
    await expect(sections).toHaveCount(4);
    // The summary's main action is the open step's own: the pension's.
    await expect(
      page
        .getByRole("complementary", { name: f.steps.title })
        .getByRole("button", { name: f.actions.savePension }),
    ).toBeVisible();
  }
  // The way back is to the profile as this business asks the file.
  await expect(
    page.getByRole("link", { name: f.back, exact: true }),
  ).toHaveAttribute("href", "/design/shell/me?file=lean");
  await openFileDemo(page, "/design/shell/me/file?ask=contact&step=address");
  await expect(
    page.getByRole("link", { name: f.back, exact: true }),
  ).toHaveAttribute("href", "/design/shell/me?file=contact");
  await expectCleanPage(page);
});

// Step 2 asked only for the ways to reach her is optional: a new worker has
// done nothing yet, and the progress says so, as the welcome counts it.
test("the file demo counts an optional step only once something of it is in", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/me/file?ask=contact&state=new");
  await expect(
    page.getByText(heT("app.file.progress", { done: 0, count: 5 })),
  ).toBeVisible();
  await expect(
    page.getByText(heT("app.file.welcome.body", { count: 5 })),
  ).toBeVisible();
});

test("the file demo's 101 link opens the provider and shows its domain", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?form101=link&step=form101");
  const form = page.getByRole("region", {
    name: f.steps.name.form101,
    exact: true,
  });
  const open = form.getByRole("link", {
    name: heT("app.file.form101.open", { provider: "משרד השכר" }),
  });
  await expect(open).toHaveAttribute("href", "https://101.example/noa");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  await expect(
    form.getByText("נפתח באתר 101.example, בחלון חדש"),
  ).toBeVisible();
  await expect(form.getByText(f.form101.handOver)).toHaveCount(0);
  // On a phone its two actions are as wide as each other: the card's width.
  if (testInfo.project.name === "phone") {
    const handedIn = form.getByRole("button", { name: f.form101.handedIn });
    const [link, button] = await Promise.all([
      open.boundingBox(),
      handedIn.boundingBox(),
    ]);
    expect(Math.round(button?.width ?? 0)).toBe(Math.round(link?.width ?? 1));
  }
  await expectCleanPage(page);
});

// A fund chosen "later" all that is left: the done screen, Today's card and
// the profile's lead to the pension's step, not to "סיימת"; the cards to the
// very file they told, whose way back is to the profile that tells it.
test("the file demo leads to the pension when a fund chosen later is all that is left", async ({
  page,
}, testInfo) => {
  const f = he.app.file;
  const onPension = async () => {
    await expect(page).toHaveURL(
      /\/design\/shell\/me\/file\?step=pension&state=later$/,
    );
    await page.waitForLoadState("networkidle");
    const pension = page.getByRole("region", {
      name: f.steps.name.pension,
      exact: true,
    });
    await expect(
      pension.getByRole("radio", { name: f.pension.choose, exact: true }),
    ).toBeChecked();
    await expect(
      pension.getByRole("button", {
        name: `${f.pension.which} ${f.pension.later}`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(heT("app.file.progress", { done: 6, count: 6 })),
    ).toBeVisible();
    if (testInfo.project.name !== "phone") {
      const steps = page.getByRole("complementary", { name: f.steps.title });
      await expect(
        steps.getByRole("link", {
          name: `${f.steps.name.bank} · ${f.steps.state.done}`,
        }),
      ).toBeVisible();
      await expect(
        steps.getByRole("link", {
          name: `${f.steps.name.pension} · ${f.steps.state.done}`,
        }),
      ).toContainText(
        heT("app.file.done.leftPension", { date: "24 בדצמבר 2026" }),
      );
    }
    const back = page.getByRole("link", { name: f.back, exact: true });
    await expect(back).toHaveAttribute("href", "/design/shell/me?file=later");
    await back.click();
    await expect(page).toHaveURL(/\/design\/shell\/me\?file=later$/);
    await page.waitForLoadState("networkidle");
  };

  await openFileDemo(page, "/design/shell/me/file?state=later");
  await expect(
    page.getByRole("heading", { name: f.done.titlePension }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: f.done.title, exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: f.actions.choosePension })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(/step=pension/);

  await page.goto("/design/shell/today/worker?file=pension");
  await page.waitForLoadState("networkidle");
  const today = page.getByRole("main");
  await expect(
    today.getByText(heT("app.me.file.pensionLeft", { date: "24 בדצמבר" })),
  ).toBeVisible();
  const fromToday = today.getByRole("link", { name: f.actions.choosePension });
  await expect(fromToday).toHaveAttribute(
    "href",
    "/design/shell/me/file?step=pension&state=later",
  );
  await expectCleanPage(page);
  await fromToday.click();
  await onPension();

  // Landed on the profile that tells the same file: its card goes there too.
  const fromProfile = page
    .getByRole("main")
    .getByRole("link", { name: f.actions.choosePension });
  await expect(fromProfile).toHaveAttribute(
    "href",
    "/design/shell/me/file?step=pension&state=later",
  );
  await fromProfile.click();
  await onPension();
});

// The account's change in the bank step, while Today tells it: "לא שיניתי"
// stays reachable there once Today's card is hidden.
test("the file demo's bank step keeps 'לא שיניתי' while the change is told", async ({
  page,
}) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?step=bank&state=saved");
  const bank = page.getByRole("region", { name: f.steps.name.bank });
  await expect(
    bank.getByText(heT("app.file.bank.changed", { date: "24 בנובמבר 2026" })),
  ).toBeVisible();
  await bank.getByRole("button", { name: f.bank.dispute }).click();
  const words = bank.getByText(
    heT("app.file.bank.disputed", { business: "מסעדת הדגמה" }),
  );
  await expect(words).toBeVisible();
  // The button it was on went: its words have the focus.
  await expect(words).toBeFocused();
  await expect(bank.getByRole("button", { name: f.bank.dispute })).toHaveCount(
    0,
  );
  await expectCleanPage(page);
});

test("the file demo sends from the done screen when Form 101 is off", async ({
  page,
}) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/shell/me/file?form101=off&state=ready");
  await expect(
    page.getByText(heT("app.file.done.ready", { business: "מסעדת הדגמה" })),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: f.steps.name.form101, exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", {
      name: heT("app.file.actions.send", { business: "מסעדת הדגמה" }),
    })
    .filter({ visible: true })
    .first()
    .click();
  // The twin's stand-in answers, and the done screen stays: the send is
  // said, and its title has the focus, as the button pressed doesn't stay.
  await expect(page).toHaveURL(/step=done/);
  await expect(
    page.getByRole("status").filter({
      hasText: heT("app.file.done.sent", { business: "מסעדת הדגמה" }),
    }),
  ).toBeVisible();
  await expect(page.locator("#file-done-title")).toBeFocused();
  await expectCleanPage(page);
});

// "אני שיניתי" and "הבנתי" hide the card as the first steps hide: at once,
// with "ביטול" in its place and the focus on it; "ביטול" brings it back
// with the focus on the button pressed. The twin keeps nothing, and its
// Today stays as the app's does, the file's quiet row too.
test("the Today demo tells of a bank change, hides it with a way back, and 'לא שיניתי' marks it", async ({
  page,
}) => {
  const b = he.app.home.file.bank;
  await page.goto("/design/shell/today/worker?file=bank");
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
  const card = main.getByRole("region", { name: b.title });
  await expect(card).toBeVisible();
  const undo = page
    .getByRole("status")
    .filter({ hasText: b.hidden })
    .getByRole("button", { name: he.app.manage.undo });
  const mine = card.getByRole("button", { name: b.mine });
  await mine.click();
  await expect(card).toHaveCount(0);
  await expect(undo).toBeFocused();
  await expectCleanPage(page);
  await undo.click();
  await expect(card).toBeVisible();
  await expect(mine).toBeFocused();
  await expect(main.getByText(he.app.home.file.complete)).toBeVisible();

  await card.getByRole("button", { name: b.dispute }).click();
  await expect(page).toHaveURL(/file=disputed/);
  const disputed = main.getByRole("region", { name: b.disputedTitle });
  await expect(
    disputed.getByText(
      heT("app.home.file.bank.disputed", { business: "מסעדת הדגמה" }),
    ),
  ).toBeVisible();
  // The button pressed went: the card's title has the focus.
  await expect(
    disputed.getByRole("heading", { name: b.disputedTitle }),
  ).toBeFocused();
  const seen = disputed.getByRole("button", { name: b.seen });
  await seen.click();
  await expect(disputed).toHaveCount(0);
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(seen).toBeFocused();
  await expectCleanPage(page);

  // Nothing left to tell: the file's quiet row says it is complete, and
  // leads to the file's twin with everything in.
  await page.goto("/design/shell/today/worker?file=complete");
  await page.waitForLoadState("networkidle");
  await expect(main.getByRole("region", { name: b.title })).toHaveCount(0);
  await expect(main.getByText(he.app.home.file.complete)).toBeVisible();
  await expect(
    main.getByRole("link").filter({ hasText: he.app.home.file.complete }),
  ).toHaveAttribute("href", "/design/shell/me/file?state=done");
});

test("the settings demo types the link and the phone left to right", async ({
  page,
}) => {
  const s = he.modules.employee_files.settings;
  await page.goto("/design/shell/manage/employee_files");
  await page.waitForLoadState("networkidle");
  for (const [label, mode] of [
    [s.form101Link.label, "url"],
    [s.employerPhone.label, "tel"],
    [s.deductionsFile.label, "numeric"],
  ] as const) {
    const field = page.getByLabel(new RegExp(label));
    await expect(field).toHaveAttribute("dir", "ltr");
    await expect(field).toHaveAttribute("inputmode", mode);
  }
  // The stored phone reads as people write it.
  await expect(page.getByLabel(new RegExp(s.employerPhone.label))).toHaveValue(
    "03-123-4567",
  );
  await expectCleanPage(page);

  // The management page, drawn as the owner, leads here: every one of the
  // file's settings is an owner's.
  await page.goto("/design/shell/manage");
  await page.waitForLoadState("networkidle");
  await expect(
    page
      .getByRole("link", { name: new RegExp(he.modules.employee_files.name) })
      .filter({ visible: true })
      .first(),
  ).toHaveAttribute("href", "/design/shell/manage/employee_files");
  // A manager's has no such row.
  await page.goto("/design/shell/manage?state=noTeam");
  await page.waitForLoadState("networkidle");
  await expect(
    page
      .getByRole("link", { name: new RegExp(he.modules.employee_files.name) })
      .filter({ visible: true }),
  ).toHaveCount(0);
});

test("the activity demo says the file's settings, the phone left to right", async ({
  page,
}) => {
  const a = he.app.manage.activity;
  await page.goto("/design/shell/manage/activity");
  await page.waitForLoadState("networkidle");
  const what = heT("app.manage.activity.actions.module.settings", {
    module: he.modules.employee_files.name,
  });
  // The owner's log leads to the file's settings.
  await expect(
    page.getByRole("link", { name: what }).filter({ visible: true }).first(),
  ).toHaveAttribute("href", "/design/shell/manage/employee_files");
  await expect(
    page
      .locator('span[dir="ltr"]')
      .filter({ hasText: /^03-123-4567$/ })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByText("משרד רואי החשבון").filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText(a.notSet).filter({ visible: true }).first(),
  ).toBeVisible();
  // Never the E.164 the database keeps.
  await expect(
    page.getByText("+97231234567").filter({ visible: true }),
  ).toHaveCount(0);
});

// A former worker's old file on its twin (profile H5c): read-only, outside
// the app's frame, a number shown on its press and hidden again.
test("the old file's twin shows a number and hides it", async ({ page }) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/screens/past-file");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: heT("app.file.title", { business: "בית הקפה של נועה" }),
    }),
  ).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByText("•••0018")).toBeVisible();
  await expect(main.getByText("000000018")).toHaveCount(0);
  // The ID's comes first, on every width.
  await main
    .getByRole("button", { name: f.masked.show, exact: true })
    .first()
    .click();
  await expect(main.getByText("000000018")).toBeVisible();
  await main.getByRole("button", { name: f.masked.hide, exact: true }).click();
  await expect(main.getByText("•••0018")).toBeVisible();
  await expect(main.getByText("000000018")).toHaveCount(0);
});

// With a passport, the twin's "הצגה" shows the passport its last digits are
// from, which are not the account's.
test("the old file's twin shows a passport by its own number", async ({
  page,
}) => {
  const f = he.app.file;
  await openFileDemo(page, "/design/screens/past-file?state=passport");
  const main = page.getByRole("main");
  await expect(main.getByText("•••2468")).toBeVisible();
  await expect(main.getByText("•••0001")).toBeVisible();
  await main
    .getByRole("button", { name: f.masked.show, exact: true })
    .first()
    .click();
  await expect(main.getByText("P0002468")).toBeVisible();
  await expect(main.getByText("000000018")).toHaveCount(0);
});

test("the profile's previous job leads to the old file", async ({ page }) => {
  const business = "בית הקפה של נועה";
  await openFileDemo(page, "/design/shell/me?past=1");
  await expect(
    page.getByRole("heading", { level: 2, name: he.app.past.section }),
  ).toBeVisible();
  await page
    .getByRole("link", {
      name: new RegExp(`^${heT("app.me.file.title", { business })}`),
    })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/design\/screens\/past-file$/);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: heT("app.file.title", { business }),
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: he.app.file.back, exact: true }).click();
  await expect(page).toHaveURL(/\/design\/shell\/me\?past=1$/);
});

// What a holder does in the file, on its twins (profile H6b-1): an account
// changed again meanwhile is said, then confirmed; a missing part marked
// handed directly, with "ביטול" focused and its undo; the owner's Today
// listing the accounts to look at, each leading to its file's twin. And
// (H6b-2) the team twin's filter. The twins keep nothing.
test("the file twin's account changed meanwhile is said, then confirmed", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/team/noa/file?state=moved");
  const bank = page.getByRole("region", { name: hf.sections.bank });
  const confirm = bank.getByRole("button", { name: hf.review.confirmNew });
  await confirm.click();
  await expect(bank.getByRole("alert")).toHaveText(hf.review.moved);
  await expect(page).toHaveURL(
    /\/design\/shell\/team\/noa\/file\?state=review-new$/,
  );
  await expect(bank.getByRole("alert")).toBeFocused();
  await page.waitForLoadState("networkidle");
  await confirm.click();
  await expect(page).toHaveURL(/\/design\/shell\/team\/noa\/file\?state=open$/);
  await expect(
    page.getByText(heT("app.team.file.review.confirmed", { first: "נועה" })),
  ).toBeVisible();
  await expect(confirm).toHaveCount(0);
});

test("the file twin marks a missing part handed directly, with its undo", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/team/yoav/file?state=open");
  const bank = page.getByRole("region", { name: hf.sections.bank });
  await bank.getByRole("button", { name: hf.direct.mark }).click();
  await expect(page).toHaveURL(
    /\/design\/shell\/team\/yoav\/file\?state=open&direct=bank$/,
  );
  const undo = page.getByRole("button", { name: hf.direct.undo });
  await expect(undo).toBeFocused();
  await expect(bank.getByText(hf.rows.direct, { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    /\/design\/shell\/team\/yoav\/file\?state=open&direct=$/,
  );
  await expect(bank.getByText(hf.rows.missing, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: hf.sections.bank }),
  ).toBeFocused();
});

test("the owner's Today twin lists the accounts to look at", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/today/owner?files=reviews");
  const reviews = page.getByRole("region", {
    name: heT("app.home.fileReviews.title", { count: 2 }),
  });
  const rows = reviews.getByRole("link");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("איתי מזרחי");
  await expect(rows.first()).toContainText(
    heT("app.home.fileReviews.disputed", { form: "m" }),
  );
  await expect(rows.first()).toHaveAttribute(
    "href",
    "/design/shell/team/itay/file",
  );
  await expect(rows.nth(1)).toHaveAttribute(
    "href",
    "/design/shell/team/maya/file",
  );
  await expect(rows.nth(1)).toContainText(he.app.home.fileReviews.new);
});

test("the team twin filters to missing details", async ({ page }) => {
  await openFileDemo(page, "/design/shell/team?file=holder");
  const yoav = page
    .getByRole("link", { name: /יואב לוי/ })
    .filter({ visible: true });
  const noa = page
    .getByRole("link", { name: /נועה כהן/ })
    .filter({ visible: true });
  await expect(noa.first()).toBeVisible();
  await page
    .getByRole("button", { name: hf.filter.missing, exact: true })
    .click();
  await expect(yoav.first()).toBeVisible();
  await expect(noa).toHaveCount(0);
  await page.getByRole("button", { name: hf.filter.all, exact: true }).click();
  await expect(noa.first()).toBeVisible();
});

// The review: a choice that shows nobody says so, and its button leads back
// to everyone. Every file is complete with its 101 accepted (?complete=1).
// After the second review: the announcer says that line as the choice is
// made (its press says only that it is pressed), and "הצגת את כולם",
// pressed by the keyboard, goes with its card and leaves the focus on
// "כולם", never the page's body. The lines are read in `main`: the
// announcer's copy is outside it.
test("the team twin says a choice shows nobody, and shows everyone again", async ({
  page,
}) => {
  await openFileDemo(page, "/design/shell/team?file=holder&complete=1");
  const main = page.getByRole("main");
  const said = announcer(page, "polite");
  const noa = page
    .getByRole("link", { name: /נועה כהן/ })
    .filter({ visible: true });
  const choice = (label: string) =>
    page.getByRole("button", { name: label, exact: true });
  const emptyForm101 = heT("app.team.file.filter.emptyForm101", {
    year: 2026,
  });
  const noForm101 = main.getByText(emptyForm101, { exact: true });
  await expect(noa.first()).toBeVisible();
  await choice(hf.filter.missing).click();
  await expect(
    main.getByText(hf.filter.emptyMissing, { exact: true }),
  ).toBeVisible();
  await expect(said).toContainText(hf.filter.emptyMissing);
  await expect(noa).toHaveCount(0);
  await expectCleanPage(page);
  await choice(hf.filter.form101).click();
  await expect(noForm101).toBeVisible();
  await expect(said).toContainText(emptyForm101);
  await choice(hf.filter.showAll).focus();
  await page.keyboard.press("Enter");
  await expect(noa.first()).toBeVisible();
  await expect(noForm101).toHaveCount(0);
  await expect(choice(hf.filter.all)).toHaveAttribute("aria-pressed", "true");
  await expect(choice(hf.filter.all)).toBeFocused();
});

// A list opened past its first 40 stays open under a choice that shows
// nobody (the heavy pages, step 4, after review): the lists and the table
// are hidden then, not taken away, so "הצגת את כולם" shows all 48 again,
// with no press. The crowd of `?state=many` has no file, so with every
// other file complete (`&complete=1`) "חסרים פרטים" shows nobody.
test("the team twin keeps a list opened past 40 under a choice that shows nobody", async ({
  page,
}, testInfo) => {
  const tt = he.app.team;
  const main = page.getByRole("main");
  const desktop = testInfo.project.name === "desktop";
  // The shape this width shows: the table's members lead to their pages,
  // and its invites to none.
  const press = main.locator(
    desktop
      ? 'table [data-team-more="members"]'
      : 'section > [data-team-more="members"]',
  );
  const members = desktop
    ? main
        .getByRole("table", { name: tt.everyone })
        .locator("tbody th[data-team-row] a")
    : main
        .getByRole("list", { name: tt.members.title })
        .locator("li[data-team-row]");
  const choice = (label: string) =>
    page.getByRole("button", { name: label, exact: true });
  await openFileDemo(
    page,
    "/design/shell/team?state=many&file=holder&complete=1",
  );
  await expect(members).toHaveCount(40);
  await press.click();
  await expect(press).toHaveCount(0);
  await expect(members).toHaveCount(48);
  await choice(hf.filter.missing).click();
  // In `main`: the announcer says the same line outside it.
  await expect(
    main.getByText(hf.filter.emptyMissing, { exact: true }),
  ).toBeVisible();
  await expect(members).toHaveCount(0);
  await choice(hf.filter.showAll).click();
  await expect(members).toHaveCount(48);
  await expect(press).toHaveCount(0);
});

test("the person's demo records days away, removes them and brings them back", async ({
  page,
}) => {
  const ta = he.app.clock.absences;
  const shown = (text: string) =>
    page.getByRole("main").getByText(text).filter({ visible: true }).first();
  await page.goto("/design/shell/clock/team/noa?absences=1");
  await expect(page.getByRole("heading", { name: ta.title })).toBeVisible();
  await expect(shown(ta.kinds.vacation)).toBeVisible();
  await expect(shown(ta.kinds.reserve)).toBeVisible();
  await expect(shown("אושר מראש")).toBeVisible();
  await expect(
    shown(heT("app.clock.absences.shiftsOn", { count: 2 })),
  ).toBeVisible();
  // The same words at every size: the days in the month, who recorded each,
  // and the way to the builder's week of the first shift on them.
  await expect(
    shown(heT("app.clock.absences.inMonth", { count: 5 })),
  ).toBeVisible();
  await expect(
    shown(
      heT.markup("app.clock.absences.recorded", {
        ltr: (chunks: string) => chunks,
        name: "שירן הדגמה",
        date: "5.11",
      }),
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: ta.toBuilder }).filter({ visible: true }),
  ).toHaveAttribute("href", "/design/shell/schedule/build?week=2026-11-22");

  // Recording: the four kinds, and the stand-in's answer in the toast.
  await page
    .getByRole("button", { name: ta.add })
    .filter({ visible: true })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: ta.sheet.addTitle });
  for (const kind of Object.values(ta.kinds)) {
    await expect(sheet.getByRole("radio", { name: kind })).toBeVisible();
  }
  await sheet.getByRole("radio", { name: ta.kinds.sick }).check();
  await sheet.getByRole("button", { name: ta.sheet.submit }).click();
  await expect(page.getByText(ta.done.add).first()).toBeVisible();

  // Removing the vacation offers "ביטול", which brings it back.
  await page
    .getByRole("button", { name: ta.kinds.vacation })
    .filter({ visible: true })
    .first()
    .click();
  const edit = page.getByRole("dialog", { name: ta.sheet.editTitle });
  await edit.getByRole("button", { name: ta.sheet.remove }).click();
  await expect(page.getByText(ta.done.remove).first()).toBeVisible();
  await page.getByRole("button", { name: ta.done.undo }).click();
  await expect(page.getByText(ta.done.restore).first()).toBeVisible();
});

test("the person's demo says days away in English too, left to right, its sheet inside", async ({
  page,
}) => {
  const ta = en.app.clock.absences;
  const shown = (text: string) =>
    page.getByRole("main").getByText(text).filter({ visible: true }).first();
  await page.goto("/design/shell/clock/team/noa?absences=1&lang=en");
  await expect(
    page.getByRole("heading", { name: ta.title, exact: true }),
  ).toBeVisible();
  await expect(shown(ta.kinds.vacation)).toBeVisible();
  await expect(shown(ta.kinds.reserve)).toBeVisible();
  await expect(
    shown(enT("app.clock.absences.shiftsOn", { count: 2 })),
  ).toBeVisible();
  await expect(
    shown(enT("app.clock.absences.inMonth", { count: 5 })),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: ta.toBuilder }).filter({ visible: true }),
  ).toHaveAttribute("href", "/design/shell/schedule/build?week=2026-11-22");

  await page
    .getByRole("button", { name: ta.add })
    .filter({ visible: true })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: ta.sheet.addTitle });
  for (const kind of Object.values(ta.kinds)) {
    await expect(sheet.getByRole("radio", { name: kind })).toBeVisible();
  }
  await expect
    .poll(() =>
      sheet.evaluate((element) => getComputedStyle(element).direction),
    )
    .toBe("ltr");
  await sheet.getByRole("radio", { name: ta.kinds.sick }).check();
  await sheet.getByRole("button", { name: ta.sheet.submit }).click();
  await expect(page.getByText(ta.done.add).first()).toBeVisible();
});

test("the manager's own demo page says who records her days away", async ({
  page,
}) => {
  const ta = he.app.clock.absences;
  await page.goto("/design/shell/clock/team/shiran");
  await expect(
    page.getByRole("heading", { name: ta.title, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: ta.add })).toHaveCount(0);
  await expect(
    page.getByRole("main").getByText(ta.ownHint).filter({ visible: true }),
  ).toBeVisible();
  // Noa's page, where she records them, says nothing of the kind.
  await page.goto("/design/shell/clock/team/noa?absences=1");
  await expect(page.getByText(ta.ownHint)).toHaveCount(0);
});

test("the person's demo says an overlap and a closed month as the app does", async ({
  page,
}) => {
  const ta = he.app.clock.absences;
  await page.goto(
    "/design/shell/clock/team/noa?absences=1&state=absenceOverlap",
  );
  const sheet = page.getByRole("dialog", { name: ta.sheet.addTitle });
  await expect(sheet.getByText(ta.failure.overlap)).toBeVisible();
  await page.goto(
    "/design/shell/clock/team/noa?absences=1&state=absenceClosed",
  );
  await expect(
    page.getByRole("dialog", { name: ta.sheet.addTitle }).getByText(
      heT("app.clock.absences.failure.monthClosed", {
        month: "אוקטובר 2026",
      }),
    ),
  ).toBeVisible();
});

// A kind or days left out is said beside its field, drawn before the focus
// goes there (25 November 2026): read with that field, as its description,
// once. No alert says it a second time.
test("the person's demo says a missing kind or days with the field that takes the focus, once", async ({
  page,
}) => {
  const ta = he.app.clock.absences;
  await page.goto("/design/shell/clock/team/noa?absences=1&state=absenceAdd");
  const sheet = page.getByRole("dialog", { name: ta.sheet.addTitle });
  const submit = sheet.getByRole("button", { name: ta.sheet.submit });
  await submit.click();
  const vacation = sheet.getByRole("radio", { name: ta.kinds.vacation });
  await expect(vacation).toBeFocused();
  await expect(vacation).toHaveAccessibleDescription(ta.failure.kind);
  await expect(sheet.getByRole("alert")).toHaveCount(0);

  await vacation.check();
  const from = sheet.getByLabel(ta.sheet.from, { exact: true });
  await from.fill("");
  await submit.click();
  await expect(from).toBeFocused();
  await expect(from).toHaveAttribute("aria-invalid", "true");
  await expect(from).toHaveAccessibleDescription(ta.failure.dates);
  await expect(sheet.getByRole("alert")).toHaveCount(0);
});

test("next week's demo says who is away on each day, on a shift and in the copy", async ({
  page,
}, testInfo) => {
  const tb = he.app.build;
  await page.goto(
    "/design/shell/schedule/build/running?week=next&state=draft&away=1",
  );
  await expect(
    page
      .getByText(heT("app.build.awayDay", { names: "איתי מזרחי" }))
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(heT("app.build.awayOnShift", { names: "איתי" }))
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  if (testInfo.project.name === "desktop") {
    // The week's columns start their shifts in line, whatever a day's
    // header holds: who is away, Shabbat's times, today's mark.
    const tops = await page.evaluate(() =>
      [...document.querySelectorAll("main section")]
        .filter((day) => {
          const week = day.parentElement;
          return (
            week !== null &&
            day.getClientRects().length > 0 &&
            getComputedStyle(week).gridTemplateColumns.split(" ").length === 7
          );
        })
        .map((day) =>
          Math.round(day.children[1]?.getBoundingClientRect().top ?? -1),
        ),
    );
    expect(tops).toHaveLength(7);
    expect(new Set(tops).size).toBe(1);
  }
  await page.getByRole("button", { name: tb.copy.action }).click();
  const sheet = page.getByRole("dialog", { name: tb.copy.title });
  await expect(
    sheet.getByRole("heading", { name: tb.groups.away }),
  ).toBeVisible();
  await expect(sheet).toContainText("איתי מזרחי");
});

// Inviting from a list, part 1: the twin of the people import, on the
// device only. The paste is read as it is typed, lines to fix hold the
// import, and the way back after an import keeps "ביטול" for its hold.
const importTwin = "/design/shell/team/import";
/** Any of the import's sentences, its `<ltr>` held as plain text. */
const importWords = (
  key: Parameters<typeof heT.markup>[0],
  values: Record<string, string | number> = {},
) => heT.markup(key, { ...values, ltr: (chunks) => chunks });

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test("the people import's twin after an import, and taken back, is clean", async ({
      page,
    }) => {
      await page.goto(`${importTwin}?state=done`);
      await expect(
        page.getByRole("heading", {
          level: 2,
          name: heT("app.team.import.done.title", { count: 7 }),
        }),
      ).toBeVisible();
      await expectCleanPage(page);

      await page.goto(`${importTwin}?state=removed`);
      await expect(
        page.getByRole("status").filter({
          hasText: heT("app.team.import.done.removed", { count: 7 }),
        }),
      ).toBeVisible();
      await expectCleanPage(page);
    });
  });
}

test("the people import's twin holds the lines to fix, and fixes and removes them", async ({
  page,
}, testInfo) => {
  const i = he.app.team.import;
  await page.goto(`${importTwin}?state=problems`);
  const blocked = (count: number) =>
    page.getByText(heT("app.team.import.status.blocked", { count }), {
      exact: true,
    });
  await expect(blocked(8)).toBeVisible();
  const submit = page.getByRole("button", {
    name: heT("app.team.import.submit", { count: 2 }),
    exact: true,
  });
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAccessibleDescription(
    heT("app.team.import.status.blocked", { count: 8 }),
  );
  // The owner's own line is already on the team: left out, never to fix.
  await expect(
    page.getByRole("button", {
      name: heT("app.team.import.fixLineFor", { line: "2" }),
      exact: true,
    }),
  ).toHaveCount(0);
  // And said so plainly: the team knows him by the name his line has.
  if (testInfo.project.name !== "desktop") {
    await page
      .getByRole("button", { name: new RegExp(asIs(i.groups.show)) })
      .click();
  }
  await expect(
    page
      .getByText(i.outcome.member, { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByText(
      heT("app.team.import.outcome.memberAs", { name: "אורי בן דוד" }),
    ),
  ).toHaveCount(0);
  await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);

  const field = page.getByRole("textbox", { name: i.paste.label, exact: true });
  await page
    .getByRole("button", {
      name: heT("app.team.import.fixLineFor", { line: "5" }),
      exact: true,
    })
    .click();
  await expect(field).toBeFocused();
  // The caret at line 5's end, nothing selected: a key typed adds to it.
  expect(
    await field.evaluate((area: HTMLTextAreaElement) =>
      area.selectionStart === area.selectionEnd
        ? area.value.slice(0, area.selectionEnd).split("\n").at(-1)
        : null,
    ),
  ).toBe("יוסף אלמו 03-6100000");
  expect(
    await field.evaluate(
      (area: HTMLTextAreaElement) =>
        area.value.slice(area.selectionEnd).split("\n")[0],
    ),
  ).toBe("");

  // Both headings at once, and back with the toast's "ביטול".
  await page
    .getByRole("button", {
      name: heT("app.team.import.removeNoPhone", { count: 2 }),
      exact: true,
    })
    .click();
  await expect(field).not.toHaveValue(/משמרת ערב/);
  await expect(blocked(6)).toBeVisible();
  const gone = heT("app.team.import.removedNoPhone", { count: 2 });
  const undo = page
    .getByRole("status")
    .filter({ hasText: gone })
    .getByRole("button", { name: i.undoRemove, exact: true });
  await expect(undo).toBeFocused();
  await expect(undo).toHaveAccessibleDescription(gone);
  await undo.click();
  await expect(field).toHaveValue(/משמרת ערב/);
  await expect(blocked(8)).toBeVisible();
  // Where the person was: the button that took them out, never the field.
  await expect(
    page.getByRole("button", {
      name: heT("app.team.import.removeNoPhone", { count: 2 }),
      exact: true,
    }),
  ).toBeFocused();

  const removeFive = page.getByRole("button", {
    name: heT("app.team.import.removeLineFor", { line: "5" }),
    exact: true,
  });
  await removeFive.click();
  await expect(field).not.toHaveValue(/יוסף אלמו/);
  await expect(blocked(7)).toBeVisible();
  const undoFive = page
    .getByRole("status")
    .filter({ hasText: /הוסרה מהרשימה/ })
    .getByRole("button", { name: i.undoRemove, exact: true });
  await expect(undoFive).toBeFocused();
  // Taken back, the line's own button has the focus again, in view, and
  // the field far above it (a phone's keyboard with it) is left alone.
  await undoFive.click();
  await expect(field).toHaveValue(/יוסף אלמו/);
  await expect(removeFive).toBeFocused();
  await expect(removeFive).toBeInViewport();

  // Enter held down on "ביטול" takes the line back and no more: its
  // "הסרת השורה", back with the focus, takes no key repeating.
  await removeFive.click();
  await expect(field).not.toHaveValue(/יוסף אלמו/);
  await expect(undoFive).toBeFocused();
  await page.keyboard.down("Enter");
  await expect(removeFive).toBeFocused();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.waitForTimeout(500);
  await expect(field).toHaveValue(/יוסף אלמו/);
  await expect(removeFive).toBeFocused();

  // A keystroke since takes its "ביטול" away, so it never undoes what was typed.
  await removeFive.click();
  await expect(field).not.toHaveValue(/יוסף אלמו/);
  await expect(undoFive).toBeFocused();
  await field.focus();
  await expect(field).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type(" ");
  await expect(undoFive).toHaveCount(0);
  await expect(field).not.toHaveValue(/יוסף אלמו/);
});

test("the people import's twin invites a WhatsApp list, and takes it back with its way back", async ({
  page,
}) => {
  const i = he.app.team.import;
  // Nothing pasted leaves the browser: no request the page makes, from
  // its opening through the import and its taking back, carries a number
  // of the list (054-710-22xx, written in every way the paste has).
  const sent: string[] = [];
  page.on("request", (request) => {
    sent.push(`${request.url()} ${request.postData() ?? ""}`);
  });
  await page.goto(`${importTwin}?state=whatsapp`);
  const submit = page.getByRole("button", {
    name: heT("app.team.import.submit", { count: 7 }),
    exact: true,
  });
  await expect(submit).toBeEnabled();
  // Each name as it will be saved, and what of a line wasn't read.
  await expect(
    page
      .getByText("ד״ר מיכל רוזן", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .getByText(
        heT("app.team.import.outcome.dropped", { text: "000000018" }),
        {
          exact: true,
        },
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(page.getByText(i.status.notSent, { exact: true })).toBeVisible();
  await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);

  await submit.click();
  const title = page.getByRole("heading", {
    level: 2,
    name: heT("app.team.import.done.title", { count: 7 }),
  });
  await expect(title).toBeFocused();
  await expect(page.getByText(i.done.team, { exact: true })).toBeVisible();

  const remove = page.getByRole("button", { name: i.done.remove, exact: true });
  await remove.click();
  const removed = heT("app.team.import.done.removed", { count: 7 });
  const undo = page.getByRole("button", { name: undoNamed(removed) });
  await expect(undo).toBeFocused();
  await expect(
    page.getByText(i.done.removedBack, { exact: true }),
  ).toBeVisible();
  await undo.click();
  await expect(title).toBeVisible();
  await expect(remove).toBeFocused();

  // Taken back and invited again at once, while "ביטול" is still up: the
  // way back is sent first and waited for. Sent after, the stand-in would
  // find the 7 still waiting and update them, as the database would, and
  // the late undo cancel them all. So the import makes the 7 anew, and its
  // done card offers its own way back.
  await remove.click();
  await expect(undo).toBeFocused();
  await submit.click();
  await expect(title).toBeFocused();
  await expect(
    page.getByRole("status").filter({ hasText: removed }),
  ).toHaveCount(0);
  await expect(remove).toBeVisible();

  // Its time up, the list is back in the field, to fix and invite again.
  await remove.click();
  await expect(
    page.getByRole("status").filter({ hasText: removed }),
  ).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(
    page.getByText(i.done.removedBack, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: i.paste.label, exact: true }),
  ).toHaveValue(/יעל ברק/);
  await expect(submit).toBeEnabled();
  expect(sent.length).toBeGreaterThan(0);
  const decoded = (line: string) => {
    try {
      return decodeURIComponent(line);
    } catch {
      return line;
    }
  };
  expect(
    sent.filter((line) => /54\D{0,3}710\D{0,3}22\d\d/.test(decoded(line))),
  ).toEqual([]);
});

test("the people import's twin says its counts once, and a removal's way back goes with the import", async ({
  page,
}) => {
  const i = he.app.team.import;
  const said = announcer(page, "polite");
  const ready = heT("app.team.import.summary.ready", { count: 7 });
  await page.goto(`${importTwin}?state=whatsapp`);
  const field = page.getByRole("textbox", { name: i.paste.label, exact: true });
  const submit = page.getByRole("button", {
    name: heT("app.team.import.submit", { count: 7 }),
    exact: true,
  });
  await expect(submit).toBeEnabled();
  // Typed in, the counts are said once typing pauses.
  await field.focus();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" ");
  await expect(said).toContainText(ready);
  await submit.click();
  const title = page.getByRole("heading", {
    level: 2,
    name: heT("app.team.import.done.title", { count: 7 }),
  });
  await expect(title).toBeFocused();
  // Taken back, the same counts are not said again over "ביטול"'s words.
  await heardSoFar(said);
  await page.getByRole("button", { name: i.done.remove, exact: true }).click();
  const removed = heT("app.team.import.done.removed", { count: 7 });
  const keep = page.getByRole("button", { name: undoNamed(removed) });
  await expect(keep).toBeFocused();
  await page.waitForTimeout(1_500);
  await expect(saidSince(said, ready)).toHaveCount(0);
  await keep.click();
  await expect(title).toBeVisible();

  // A line removed, then the list invited at once: its "ביטול" goes with
  // the import, never to bring the old list back behind the done card.
  await page.getByRole("button", { name: i.done.another, exact: true }).click();
  await expect(field).toHaveValue("");
  await field.fill(["דנה כהן 054-710-5501", "יוסי לוי"].join("\n"));
  await page
    .getByRole("button", {
      name: heT("app.team.import.removeLineFor", { line: "2" }),
      exact: true,
    })
    .click();
  const undoTwo = page
    .getByRole("status")
    .filter({ hasText: /הוסרה מהרשימה/ })
    .getByRole("button", { name: i.undoRemove, exact: true });
  await expect(undoTwo).toBeFocused();
  await page
    .getByRole("button", {
      name: heT("app.team.import.submit", { count: 1 }),
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: heT("app.team.import.done.title", { count: 1 }),
    }),
  ).toBeFocused();
  await expect(undoTwo).toHaveCount(0);
});

test("the people import's twin says a refusal beside its press, and a failed taking back", async ({
  page,
}) => {
  const i = he.app.team.import;
  await page.goto(`${importTwin}?state=whatsapp&fail=import`);
  const submit = page.getByRole("button", {
    name: heT("app.team.import.submit", { count: 7 }),
    exact: true,
  });
  await submit.click();
  const refusal = page.getByRole("alert").filter({ hasText: i.errors.failed });
  await expect(refusal).toBeVisible();
  await expect(refusal).toBeInViewport();
  await expect(submit).toBeFocused();
  // Drawn after the lines, beside the press it answers, not under the title.
  expect(
    await refusal.evaluate((alert, title) => {
      const preview = [...document.querySelectorAll("h2")].find(
        (heading) => heading.textContent === title,
      );
      return Boolean(
        preview &&
          alert.compareDocumentPosition(preview) &
            Node.DOCUMENT_POSITION_PRECEDING,
      );
    }, i.preview.title),
  ).toBe(true);
  // The same refusal again is a new alert, and the press has the focus back.
  await refusal.evaluate((alert) => alert.setAttribute("data-first", ""));
  await submit.click();
  await expect(page.locator('[role="alert"][data-first]')).toHaveCount(0);
  await expect(refusal).toHaveCount(1);
  await expect(refusal).toBeInViewport();
  await expect(submit).toBeFocused();

  // Taken back and invited again while "ביטול" is up: the taking back goes
  // first, and failing, its done card is back, and nothing more is invited.
  await page.goto(`${importTwin}?state=whatsapp&fail=undo`);
  await submit.click();
  const title = page.getByRole("heading", {
    level: 2,
    name: heT("app.team.import.done.title", { count: 7 }),
  });
  await expect(title).toBeFocused();
  const remove = page.getByRole("button", { name: i.done.remove, exact: true });
  await remove.click();
  await expect(
    page.getByRole("button", {
      name: undoNamed(heT("app.team.import.done.removed", { count: 7 })),
    }),
  ).toBeFocused();
  await submit.click();
  const removeFailed = page
    .getByRole("alert")
    .filter({ hasText: i.errors.removeFailed });
  await expect(removeFailed).toBeVisible();
  await expect(title).toBeVisible();
  await expect(remove).toBeFocused();
  // Said beside the press that has the focus back, after the send list:
  // both in view in every shape, never the alert left above the card.
  await expect(remove).toBeInViewport();
  await expect(removeFailed).toBeInViewport();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: heT("app.team.import.done.title", { count: 0 }),
    }),
  ).toHaveCount(0);
});

test("the people import's twin reads a sheet by its header, and a second paste of it", async ({
  page,
}, testInfo) => {
  const i = he.app.team.import;
  await page.goto(`${importTwin}?state=sheet`);
  // The header is line 3, under the sheet's title and an empty line.
  await expect(
    page.getByText(importWords("app.team.import.summary.header", { line: 3 }), {
      exact: true,
    }),
  ).toBeVisible();
  // The ID column and the wage, named by their headers under the field.
  await expect(
    page.getByText(
      heT("app.team.import.paste.ignored", {
        count: 2,
        names: new Intl.ListFormat("he", { type: "conjunction" }).format([
          "ת.ז.",
          "שכר לשעה",
        ]),
      }),
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: heT("app.team.import.submit", { count: 6 }),
      exact: true,
    }),
  ).toBeEnabled();
  // Excel's dropped zero, read in the phone's column.
  await expect(
    page.getByText("054-710-3301", { exact: true }).filter({ visible: true }),
  ).toBeVisible();

  await page.goto(`${importTwin}?state=again`);
  const update = page.getByRole("button", {
    name: heT("app.team.import.submitUpdate", { count: 2 }),
    exact: true,
  });
  await expect(update).toBeEnabled();
  // Nobody new: the summary says the same as the button.
  await expect(
    page.getByText(heT("app.team.import.summary.update", { count: 2 }), {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(heT("app.team.import.summary.ready", { count: 2 }), {
      exact: true,
    }),
  ).toHaveCount(0);
  const shown = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true }).first();
  await expect(
    shown(heT("app.team.import.outcome.updateName", { role: "צוות" })),
  ).toBeVisible();
  await expect(
    shown(heT("app.team.import.outcome.updateRole", { role: "צוות" })),
  ).toBeVisible();
  if (testInfo.project.name !== "desktop") {
    // A phone and a tablet fold what is left out into one row. Its words
    // change with it ("הצגת השורות", then "הסתרת השורות"), so it is found
    // by either.
    const fold = page.getByRole("button", {
      name: new RegExp(`${asIs(i.groups.show)}|${asIs(i.groups.hide)}`),
    });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(fold).toHaveAccessibleName(new RegExp(asIs(i.groups.show)));
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await expect(fold).toHaveAccessibleName(new RegExp(asIs(i.groups.hide)));
  }
  for (const outcome of [
    i.outcome.same,
    i.outcome.invited,
    i.outcome.expired,
    i.outcome.member,
  ]) {
    await expect(shown(outcome)).toBeVisible();
  }
});

test("the people import's twin stops at too many people and at two phone columns", async ({
  page,
}) => {
  const i = he.app.team.import;
  await page.goto(`${importTwin}?state=tooMany`);
  await expect(
    page.getByText(
      importWords("app.team.import.status.tooMany", { max: 300, count: 320 }),
      { exact: true },
    ),
  ).toBeVisible();

  await page.goto(importTwin);
  // Waiting: Dana's open invite, and Ido's and Lior's with no link yet,
  // Lior's past its date too; Ron's ran out.
  await expect(
    page.getByText(
      heT("app.team.import.existing", { members: 8, invites: 3 }),
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(i.preview.empty, { exact: true })).toBeVisible();
  const field = page.getByRole("textbox", { name: i.paste.label, exact: true });
  await field.fill(
    [
      "דנה כהן\t054-710-5501\t054-710-5502",
      "יוסי לוי\t054-710-5503\t054-710-5504",
    ].join("\n"),
  );
  await expect(
    page.getByText(i.status.phoneColumns, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: heT("app.team.import.submit", { count: 0 }),
      exact: true,
    }),
  ).toBeDisabled();
  // Under headers that name both, the words name them, and a header is no fix.
  await field.fill(
    [
      "שם\tנייד\tטלפון הורה",
      "דנה כהן\t054-710-5501\t054-710-5502",
      "יוסי לוי\t054-710-5503\t054-710-5504",
    ].join("\n"),
  );
  await expect(
    page.getByText(
      heT("app.team.import.status.phoneColumnsHeaded", {
        names: new Intl.ListFormat("he", { type: "conjunction" }).format([
          "נייד",
          "טלפון הורה",
        ]),
      }),
      { exact: true },
    ),
  ).toBeVisible();
});

// Inviting from a list, part 5: the Team twin's import sends each one's
// link from its done screen, as /team/import does, with the Team twin's
// stand-in; WhatsApp there asks whom to send to, never a number's chat, as
// a list pasted on the twin may be real. The Team twin and its invite form
// lead to it by a quiet row.
test("the people import's twin sends each one's link from its done screen, to no number's chat", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const tp = he.app.team.pending;
  const td = he.app.team.import.done;
  const removed = (count: number) =>
    heT("app.team.import.done.removed", { count });
  const removedKept = (count: number) =>
    heT("app.team.import.done.removedKept", { count });
  // What the focus goes on to is kept clear of the tab bar floating over a
  // phone's and a tablet's bottom (its band); a computer has none.
  const clearOfTabBar = async (what: Locator) =>
    (await what.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).scrollMarginBottom),
    )) > 0;
  const tabBar = testInfo.project.name !== "desktop";
  // Nothing pasted leaves the browser, links made included.
  const sent: string[] = [];
  page.on("request", (request) => {
    sent.push(`${request.url()} ${request.postData() ?? ""}`);
  });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${importTwin}?state=done`);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: heT("app.team.import.done.title", { count: 7 }),
    }),
  ).toBeVisible();
  const main = page.getByRole("main");
  const left = (count: number) =>
    main
      .getByText(heT("app.team.pending.count", { count }), { exact: true })
      .filter({ visible: true });
  await expect(left(7)).toHaveCount(1);
  await expect(main.getByText(tp.hint).filter({ visible: true })).toHaveCount(
    1,
  );
  const list = page.locator("[data-pending-links]").filter({ visible: true });
  const creates = list.locator("[data-pending-create]");
  await expect(creates).toHaveCount(7);
  // Each "יצירת קישור" says whose link it makes.
  await expect(creates.first()).toHaveAccessibleName(
    new RegExp(`^${asIs(heT("app.team.pending.createFor", { name: "" }))}`),
  );
  expect(await clearOfTabBar(creates.first())).toBe(tabBar);
  await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);

  await creates.first().click();
  // A real link, opened by the press itself: read here, never opened.
  const whatsapp = list.locator('a[href*="wa.me"]');
  await expect(whatsapp).toHaveCount(1);
  await expect(whatsapp).toBeFocused();
  expect(await clearOfTabBar(whatsapp)).toBe(tabBar);
  const href = new URL((await whatsapp.getAttribute("href")) ?? "");
  // To nobody: WhatsApp asks whom to send it to.
  expect(`${href.origin}${href.pathname}`).toBe("https://wa.me/");
  expect(href.searchParams.get("text")).toContain("/join/");
  expect(href.searchParams.get("text")).toContain(
    heT("app.team.pending.message", { business: isolateName("מסעדת הדגמה") }),
  );
  await expect(left(6)).toHaveCount(1);

  // Copied, and on to the next person, whose "יצירת קישור" has the focus.
  await list.getByRole("button", { name: he.app.team.link.copy }).click();
  await expect(
    list.getByRole("button", { name: he.app.team.link.copied }),
  ).toBeVisible();
  await expect(creates).toHaveCount(6);
  await expect(creates.first()).toBeFocused();
  await expectCleanPage(page);

  // Taken back, the one whose link was made stays, and "ביטול" says so at
  // once; kept, the done screen still shows that link.
  const remove = page.getByRole("button", { name: td.remove, exact: true });
  await remove.click();
  /** The taken-back list's "ביטול", by what it says goes and stays. */
  const takenBack = (cancelled: number, kept: number) =>
    page.getByRole("status").filter({
      hasText: [removed(cancelled), removedKept(kept)].join(". "),
    });
  const keptBack = takenBack(6, 1);
  await expect(keptBack).toBeVisible();
  await keptBack.getByRole("button").click();
  await expect(remove).toBeFocused();
  await expect(whatsapp).toHaveCount(1);
  await expect(creates).toHaveCount(6);
  // No chat to any number, anywhere on the twin.
  for (const link of await page.locator('a[href*="wa.me"]').all()) {
    expect(await link.getAttribute("href")).toMatch(
      /^https:\/\/wa\.me\/\?text=/,
    );
  }

  // A press still on its way as the list is taken back: its link is kept
  // as it arrives, though its row is gone (`keptAsMade`), so "ביטול"'s
  // words change to say it stays too, and the card it brings back shows
  // that link, never "יצירת קישור" again.
  const twinPage = (url: URL) => url.pathname === importTwin;
  const heldPresses: Route[] = [];
  await page.route(twinPage, async (route) => {
    if (route.request().method() === "POST") heldPresses.push(route);
    else await route.fallback();
  });
  const pressed = await creates.first().getAttribute("data-pending-create");
  try {
    await creates.first().click();
    await expect.poll(() => heldPresses.length).toBe(1);
    await remove.click();
    await expect(takenBack(6, 1)).toBeVisible();
    for (const press of heldPresses.splice(0)) await press.continue();
    const linkedMeanwhile = takenBack(5, 2);
    await expect(linkedMeanwhile).toBeVisible();
    await linkedMeanwhile.getByRole("button").click();
  } finally {
    for (const press of heldPresses.splice(0)) await press.continue();
    await page.unroute(twinPage);
  }
  await expect(remove).toBeFocused();
  await expect(whatsapp).toHaveCount(2);
  await expect(creates).toHaveCount(5);
  await expect(
    list.locator(`[data-pending-create="${pressed ?? ""}"]`),
  ).toHaveCount(0);

  // Taken back again, its "ביטול" left to run out: the five with no link
  // go, the two with theirs stay, as the line under the field says. That
  // count was said by "ביטול" as it took the focus: never again after.
  const polite = announcer(page, "polite");
  await remove.click();
  await expect(takenBack(5, 2)).toBeVisible();
  await heardSoFar(polite);
  await expect(takenBack(5, 2)).toHaveCount(0, { timeout: HOLD_MS + 5_000 });
  await expect(
    page.getByText(`${td.removedBack} ${removedKept(2)}`, { exact: true }),
  ).toBeVisible();
  await pastDrawing(page);
  await expect(saidSince(polite, removedKept(2))).toHaveCount(0);

  const decoded = (line: string) => {
    try {
      return decodeURIComponent(line);
    } catch {
      return line;
    }
  };
  expect(
    sent.filter((line) => /54\D{0,3}710\D{0,3}22\d\d/.test(decoded(line))),
  ).toEqual([]);
});

// Once every one of the list's invites has its link, the done card offers
// no delete (its undo would cancel none); a second list's people are its
// own, each invite with an id of its own, their links still to make, never
// the first list's links shown for them.
test("the people import's twin offers no delete once each link is made, and a second list's links are its own", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const i = he.app.team.import;
  await page.goto(`${importTwin}?state=done`);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: heT("app.team.import.done.title", { count: 7 }),
    }),
  ).toBeVisible();
  const list = page.locator("[data-pending-links]").filter({ visible: true });
  const creates = list.locator("[data-pending-create]");
  const whatsapp = list.locator('a[href*="wa.me"]');
  await expect(creates).toHaveCount(7);
  const firstList = await creates.evaluateAll((all) =>
    all.map((create) => create.getAttribute("data-pending-create")),
  );
  const remove = page.getByRole("button", { name: i.done.remove, exact: true });
  await expect(remove).toHaveCount(1);
  for (let left = 7; left > 0; left -= 1) {
    await creates.first().click();
    await expect(creates).toHaveCount(left - 1);
  }
  await expect(whatsapp).toHaveCount(7);
  const another = page.getByRole("button", {
    name: i.done.another,
    exact: true,
  });
  await expect(another).toBeVisible();
  const waysOn = another.locator("..");
  await expect(
    waysOn.getByRole("link", { name: i.done.toTeam, exact: true }),
  ).toBeVisible();
  await expect(remove).toHaveCount(0);

  await another.click();
  const field = page.getByRole("textbox", { name: i.paste.label, exact: true });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await field.fill("שירה טל 054-710-2310");
  await page
    .getByRole("button", {
      name: heT("app.team.import.submit", { count: 1 }),
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: heT("app.team.import.done.title", { count: 1 }),
    }),
  ).toBeFocused();
  await expect(creates).toHaveCount(1);
  await expect(creates).toHaveAccessibleName(
    heT("app.team.pending.createFor", { name: "שירה טל" }),
  );
  expect(firstList).not.toContain(
    await creates.getAttribute("data-pending-create"),
  );
  await expect(whatsapp).toHaveCount(0);
  await expect(remove).toHaveCount(1);
});

test("the Team twin and its invite form lead to the import by a quiet row, for whoever may invite from a list", async ({
  page,
}) => {
  const i = he.app.team.import;
  const entry = page
    .getByRole("link", { name: new RegExp(`^${asIs(i.entry)}`) })
    .filter({ visible: true });
  await page.goto("/design/shell/team");
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.team.title }),
  ).toBeVisible();
  await expect(entry).toHaveCount(1);
  await expect(entry).toHaveAttribute("href", importTwin);
  await expect(entry).toContainText(i.entryHint);
  // Not in a demo business, which takes no invites, nor for a reader.
  for (const state of ["demo", "view"]) {
    await page.goto(`/design/shell/team?state=${state}`);
    await expect(
      page.getByRole("heading", { level: 1, name: he.app.team.title }),
    ).toBeVisible();
    await expect(entry).toHaveCount(0);
  }
  // The invite form: above it, for an owner and for a worker who edits the
  // team; none where no role is left to give.
  for (const as of ["", "?as=editor"]) {
    await page.goto(`/design/shell/team/invite${as}`);
    await expect(
      page.getByRole("heading", { level: 1, name: he.app.team.invite.title }),
    ).toBeVisible();
    await expect(entry).toHaveAttribute("href", importTwin);
  }
  await page.goto("/design/shell/team/invite?as=paid");
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.team.invite.title }),
  ).toBeVisible();
  await expect(entry).toHaveCount(0);
  await page.goto("/design/shell/team/invite");
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page).toHaveURL(new RegExp(`${asIs(importTwin)}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: i.title }),
  ).toBeVisible();
});

// Inviting from a list, part 4: the console's twin, the same screen in the
// console's words, on the console twin's restaurant. Its done card lists the
// invites saved and makes no link; a number on another of the twin's
// businesses' staff refuses the list, and its line waits to be removed.
const consoleImportTwin =
  "/design/console/businesses/demo-restaurant/people/import";

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test("the console's import twin after an import, and taken back, is clean", async ({
      page,
    }, testInfo) => {
      const a = he.admin.peopleImport;
      await page.goto(`${consoleImportTwin}?state=done`);
      const doneTitle = page.getByRole("heading", {
        level: 2,
        name: heT("app.team.import.done.title", { count: 7 }),
      });
      await expect(doneTitle).toBeVisible();
      await expect(
        page.getByText(a.done.console, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(he.app.team.import.done.team, { exact: true }),
      ).toHaveCount(0);
      // The list goes all at once only from here, and the press says so.
      await expect(
        page.getByText(a.done.removeHere, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: he.app.team.import.done.remove,
          exact: true,
        }),
      ).toHaveAccessibleDescription(a.done.removeHere);
      const peopleTitle = page.getByRole("heading", {
        level: 2,
        name: a.done.people,
      });
      await expect(peopleTitle).toBeVisible();
      // A phone's people under the card; a tablet's and a computer's beside
      // it, at the end of the row (on the left, in Hebrew).
      const card = await doneTitle.boundingBox();
      const people = await peopleTitle.boundingBox();
      if (!card || !people) throw new Error("the done card and its people");
      if (testInfo.project.name === "phone") {
        expect(people.y).toBeGreaterThan(card.y + card.height);
      } else {
        expect(people.x + people.width).toBeLessThanOrEqual(card.x);
        expect(people.y).toBeLessThan(card.y + card.height);
      }
      await expect(
        page
          .getByText("ד״ר מיכל רוזן", { exact: true })
          .filter({ visible: true }),
      ).toHaveCount(1);
      // No link is made here: the owners send them from the Team screen.
      await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: he.app.team.pending.create }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("link", {
          name: heT("admin.peopleImport.done.toBusiness", {
            name: "מסעדת הדגמה",
          }),
        }),
      ).toHaveAttribute("href", "/design/console/businesses/demo-restaurant");
      await expectCleanPage(page);

      await page.goto(`${consoleImportTwin}?state=removed`);
      await expect(
        page.getByRole("status").filter({
          hasText: heT("app.team.import.done.removed", { count: 7 }),
        }),
      ).toBeVisible();
      await expectCleanPage(page);
    });
  });
}

test("the console's import twin says owners and accountants are added one at a time, from its own form", async ({
  page,
}) => {
  await page.goto(`${consoleImportTwin}?state=problems`);
  await expect(
    page.getByText(
      heT("admin.peopleImport.role.oneByOne", {
        owner: "בעלים",
        accountant: "הנהלת חשבונות",
      }),
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page
      .getByText(
        heT("admin.peopleImport.problem.oneByOne", { role: "הנהלת חשבונות" }),
        { exact: true },
      )
      .filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    page.getByText(
      heT("app.team.import.problem.oneByOne", { role: "הנהלת חשבונות" }),
      { exact: true },
    ),
  ).toHaveCount(0);
  // The restaurant's owner is on its team: his own line is left out.
  await expect(
    page.getByRole("button", {
      name: heT("app.team.import.fixLineFor", { line: "2" }),
      exact: true,
    }),
  ).toHaveCount(0);
});

/**
 * Notes, from now on, what the page brings into view with `scrollIntoView`,
 * by its role (else its tag): a refusal (`alert`), or not. Returns what was
 * so far.
 */
async function noteScrolledIntoView(
  page: Page,
): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { scrolledIntoView?: string[] }).scrolledIntoView =
      seen;
    const own = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (
      this: Element,
      options?: boolean | ScrollIntoViewOptions,
    ) {
      seen.push(this.getAttribute("role") ?? this.localName);
      own.call(this, options);
    };
  });
  return () =>
    page.evaluate(
      () =>
        (window as unknown as { scrolledIntoView?: string[] })
          .scrolledIntoView ?? [],
    );
}

test("the console's import twin refuses a number on another business's staff, and invites the rest once its line goes", async ({
  page,
}) => {
  const i = he.app.team.import;
  await page.goto(`${consoleImportTwin}?state=elsewhere`);
  const submit = (count: number) =>
    page.getByRole("button", {
      name: heT("app.team.import.submit", { count }),
      exact: true,
    });
  // The screen can't know another business's staff: all four read as new.
  await expect(submit(4)).toBeEnabled();
  const scrolled = await noteScrolledIntoView(page);
  await submit(4).click();
  await expect(
    page.getByRole("alert").filter({
      hasText: heT("admin.peopleImport.errors.elsewhere", {
        count: 1,
        accountant: "הנהלת חשבונות",
      }),
    }),
  ).toBeVisible();
  // Its line is to fix now, and its removal has the focus.
  await expect(
    page
      .getByText(he.admin.peopleImport.problem.elsewhere, { exact: true })
      .filter({ visible: true }),
  ).toHaveCount(1);
  const remove = page
    .getByRole("button", {
      name: heT("app.team.import.removeLineFor", { line: "3" }),
      exact: true,
    })
    .filter({ visible: true });
  await expect(remove).toBeFocused();
  // The page moved once, to that line: never to the refusal, under every
  // line, which would take the line out of view on a phone.
  expect(await scrolled()).not.toContain("alert");
  await expect(submit(3)).toBeDisabled();
  await expect(submit(3)).toHaveAccessibleDescription(
    heT("app.team.import.status.blocked", { count: 1 }),
  );
  await expectCleanPage(page);

  await remove.click();
  await expect(submit(3)).toBeEnabled();
  await submit(3).click();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: heT("app.team.import.done.title", { count: 3 }),
    }),
  ).toBeFocused();
  await expect(
    page.getByText("אלון מור", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    page.getByText("מאיה פרץ", { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);
  await expect(page.getByText(i.done.another, { exact: true })).toBeVisible();
});

test("the console's import twin on a computer shows the refused line whatever the table's filter, its removal focused", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "a computer's table");
  const i = he.app.team.import;
  await page.goto(`${consoleImportTwin}?state=elsewhere`);
  const filter = page.getByRole("group", { name: i.filter.label });
  // Only those to invite, then the press: the line refused is one to fix.
  await filter
    .getByRole("button", {
      name: heT("app.team.import.filter.invite", { count: 4 }),
      exact: true,
    })
    .click();
  await page
    .getByRole("button", {
      name: heT("app.team.import.submit", { count: 4 }),
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("alert").filter({
      hasText: heT("admin.peopleImport.errors.elsewhere", {
        count: 1,
        accountant: "הנהלת חשבונות",
      }),
    }),
  ).toBeVisible();
  // The table shows every line again, the marked one among them.
  await expect(
    filter.getByRole("button", { name: i.filter.all, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .getByText(he.admin.peopleImport.problem.elsewhere, { exact: true })
      .filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    page
      .getByRole("button", {
        name: heT("app.team.import.removeLineFor", { line: "3" }),
        exact: true,
      })
      .filter({ visible: true }),
  ).toBeFocused();
});

test("the console's import twin says, in its own words, that the owners delete old invites", async ({
  page,
}) => {
  await page.goto(`${consoleImportTwin}?state=elsewhere&fail=open`);
  const submit = page.getByRole("button", {
    name: heT("app.team.import.submit", { count: 4 }),
    exact: true,
  });
  const scrolled = await noteScrolledIntoView(page);
  await submit.click();
  await expect(
    page.getByRole("alert").filter({
      hasText: importWords("admin.peopleImport.errors.tooManyOpen", {
        open: 500,
        max: 500,
      }),
    }),
  ).toBeVisible();
  // No line marked: the press takes the focus back, and the refusal above
  // it is brought into view.
  await expect(submit).toBeFocused();
  expect(await scrolled()).toContain("alert");
  await expect(
    page.getByText(
      importWords("app.team.import.errors.tooManyOpen", {
        open: 500,
        max: 500,
      }),
    ),
  ).toHaveCount(0);
});

test("the console's import twin for a demo business says it takes no invites, with no form", async ({
  page,
}) => {
  await page.goto(`${consoleImportTwin}?state=closed`);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: he.admin.peopleImport.closed.title,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(he.admin.setup.invite.errors.demo, { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(
    page.getByRole("link", {
      name: heT("admin.peopleImport.done.toBusiness", { name: "מסעדת הדגמה" }),
    }),
  ).toHaveAttribute("href", "/design/console/businesses/demo-restaurant");
});

test("the console twin's business page leads its staff to the list import", async ({
  page,
}) => {
  // A business just opened: the checklist's staff item and the people's link.
  await page.goto("/design/console/businesses/cafe-noa");
  const href = "/design/console/businesses/cafe-noa/people/import";
  await expect(
    page.getByRole("link", { name: he.admin.setup.people.import }),
  ).toHaveAttribute("href", href);
  await expect(
    page.getByRole("link", {
      name: new RegExp(asIs(he.admin.setup.checklist.items.staff.title)),
    }),
  ).toHaveAttribute("href", href);
  // The owner still from "הוספת אדם", as an owner.
  await expect(
    page.getByRole("link", {
      name: new RegExp(asIs(he.admin.setup.checklist.items.owner.title)),
    }),
  ).toHaveAttribute(
    "href",
    "/design/console/businesses/cafe-noa/people/new?role=owner",
  );
});

test("the analytics demo says when the floor was busiest, and what was ordered most", async ({
  page,
}) => {
  // The twin's restaurant takes orders at the tables (A4b): a week of
  // rounds, Friday 20:00 the busiest, and its dishes, most first.
  const t = he.app.insights;
  const plainLtr = { ltr: (chunks: string) => chunks };
  await page.goto("/design/shell/insights");
  const busy = page.getByRole("region", { name: t.busy.title, exact: true });
  await expect(busy.getByRole("img", { name: t.busy.chartName })).toBeVisible();
  await expect(busy).toContainText(
    heT("app.insights.busy.total", { count: 219 }),
  );
  await expect(busy).toContainText(
    heT.markup("app.insights.busy.busiest", {
      day: heT("app.insights.dayName", { day: "יום שישי" }),
      from: "20:00",
      to: "21:00",
      ...plainLtr,
    }),
  );
  // Its table waits behind its button at every size.
  await busy.getByRole("button", { name: t.orders.table }).click();
  const table = busy.getByRole("table", { name: t.busy.tableCaption });
  await expect(table).toBeVisible();
  await expect(
    table.getByRole("columnheader", { name: "20:00", exact: true }),
  ).toBeVisible();
  await expect(
    table
      .getByRole("row", { name: /יום שישי/ })
      .getByRole("cell")
      .first(),
  ).toBeVisible();

  const dishes = page.getByRole("region", {
    name: t.dishes.title,
    exact: true,
  });
  await expect(dishes.getByRole("listitem").first()).toContainText(
    "חומוס עם פול",
  );
  await expect(dishes.getByRole("listitem")).toHaveCount(8);

  // Nothing sent yet: one card, saying what will show.
  await page.goto("/design/shell/insights?state=empty");
  const waiting = page.getByRole("region", {
    name: t.busy.title,
    exact: true,
  });
  await expect(waiting).toContainText(t.busy.empty);
  await expect(
    waiting.getByRole("link", { name: t.openOrders }),
  ).toHaveAttribute("href", "/design/order-taking");
  await expect(waiting.getByRole("img")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: t.dishes.title, exact: true }),
  ).toHaveCount(0);
});

test("the analytics demo without order taking says when the most people are at work", async ({
  page,
}) => {
  // The twin's restaurant as if it took no orders at the tables (A4c): its
  // people on the clock by weekday and hour, Friday 19:00 the fullest, a
  // night past midnight on the evening it began.
  const t = he.app.insights;
  await page.goto("/design/shell/insights?state=clock");
  const staffed = page.getByRole("region", {
    name: t.staffed.title,
    exact: true,
  });
  await expect(
    staffed.getByRole("img", { name: t.staffed.chartName }),
  ).toBeVisible();
  await expect(staffed).toContainText(
    heT.markup("app.insights.staffed.busiest", {
      day: heT("app.insights.dayName", { day: "יום שישי" }),
      from: "19:00",
      to: "20:00",
      people: 10,
      ltr: (chunks: string) => chunks,
    }),
  );
  await staffed.getByRole("button", { name: t.orders.table }).click();
  const table = staffed.getByRole("table", { name: t.staffed.tableCaption });
  await expect(table).toBeVisible();
  // The night after Friday ends its row, at 01:00.
  await expect(
    table.getByRole("columnheader", { name: "01:00", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: t.busy.title, exact: true }),
  ).toHaveCount(0);
  // Fixed shifts, every hour the same: how many were at work at the fullest.
  await page.goto("/design/shell/insights?state=clockEven");
  await expect(
    page.getByRole("region", { name: t.staffed.title, exact: true }),
  ).toContainText(heT("app.insights.staffed.peak", { people: 3 }));
});

// The register's sample: a table paid in cash says the change and leaves the
// waiting orders, a sale is built, discounted and paid by a card that is
// refused first, and the day counts both and closes. A phone is told to open
// it on a larger screen.
test("the register sample's bill is typed and undone by keyboard", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "For a tablet and a computer");
  const r = he.design.register;
  await page.goto("/design/register?state=sale");
  const bill = page.getByRole("region", { name: r.bill.title, exact: true });
  const quantity = bill.getByRole("spinbutton").first();
  await quantity.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(quantity).toHaveValue("");
  await page.keyboard.type("5");
  await expect(quantity).toHaveValue("5");
  const count = await bill.getByRole("spinbutton").count();
  await bill
    .getByRole("button", { name: /^הורדת / })
    .first()
    .press("Enter");
  const undo = page.getByRole("button", { name: r.undo, exact: true });
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(bill.getByRole("spinbutton")).toHaveCount(count);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  // What sticks under the header stays under it, however tall it is.
  await page.evaluate(() => window.scrollTo(0, 600));
  const groups = page.getByRole("group", { name: r.sale.groups });
  await expect
    .poll(async () => {
      const header = await page.locator("header").last().boundingBox();
      const box = await groups.boundingBox();
      return (box?.y ?? 0) - (header?.y ?? 0) - (header?.height ?? 0);
    })
    .toBeGreaterThanOrEqual(0);
});

test("the register sample takes cash and a card, and closes the day", async ({
  page,
}, testInfo) => {
  const r = he.design.register;
  await page.goto("/design/register");
  if (testInfo.project.name === "phone") {
    await expect(page.getByText(r.small.title)).toBeVisible();
    await expect(page.getByText(r.home.newSale, { exact: true })).toBeHidden();
    return;
  }
  const sheet = page.getByRole("dialog");
  const dock = page.getByRole("navigation", { name: r.dock.label });
  await dock.getByRole("button", { name: r.orders.title }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  const table = page.getByRole("button", { name: "שולחן 2", exact: true });
  await table.click();
  await sheet.getByRole("button", { name: r.bill.pay }).click();
  // The bill asks who it is for, and doesn't go on without a name.
  const named = sheet.getByRole("button", { name: r.name.pay });
  await expect(sheet.getByLabel(r.name.label)).toBeFocused();
  await expect(named).toBeDisabled();
  await page.keyboard.type("דנה");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^דנה/ })).toBeVisible();
  // Two lemonades, a hummus and a salad: 100.00, half of it by card first,
  // one press on the way they pay.
  const card = page.getByRole("button", {
    name: new RegExp(`^${r.tiles.card}`),
  });
  const share = (name: string) =>
    page.getByRole("button", { name: new RegExp(`^${name}`) });
  await share(r.split.shares[2]).click();
  await card.click();
  await expect(page.getByText(/^נשאר לתשלום.*50\.00/).first()).toBeVisible();
  await page
    .getByRole("button", { name: new RegExp(`^${r.tiles.cash}`) })
    .click();
  // The other 50.00 in cash: a 20 is short, a 100 gives 70.00 back.
  const took = page.getByRole("button", { name: /^קיבלתי(?! סכום)/ });
  const add = (piece: string) =>
    page.getByRole("button", { name: new RegExp(`^הוספת שטר של.*${piece}`) });
  await add("20\\.00").first().click();
  await expect(took).toBeDisabled();
  await add("100\\.00").click();
  await expect(took).toHaveText(/70\.00/);
  await took.click();
  await expect(page.getByText(/להחזיר עודף.*70\.00/)).toBeVisible();
  await page.getByRole("button", { name: r.pay.finish }).click();
  await page.getByRole("button", { name: r.orders.filters.unpaid }).click();
  await expect(table).toHaveCount(0);

  await page.getByRole("button", { name: r.home.back }).click();
  await page.getByRole("button", { name: r.kinds.pickup, exact: true }).click();
  await page.getByRole("button", { name: /^חומוס/ }).click();
  // Leaving drops the sale, and its undo brings it back.
  await page.getByRole("button", { name: r.home.back }).click();
  await page.getByRole("button", { name: r.undo, exact: true }).click();
  await page.getByRole("button", { name: r.discount.open }).click();
  await sheet.getByText("הנחה 10%", { exact: true }).click();
  await sheet.getByRole("button", { name: r.discount.save }).click();
  await page.getByRole("button", { name: r.bill.pay }).click();
  await sheet.getByLabel(r.name.label).fill("נועם");
  await named.click();
  await card.click();
  await page.getByRole("button", { name: r.pay.refuse }).click();
  await expect(page.getByText(r.pay.declinedHint)).toBeVisible();
  await page.getByRole("button", { name: r.pay.again }).click();
  await expect(page.getByText(r.pay.done)).toBeVisible();
  await page.getByRole("button", { name: r.pay.finish }).click();

  // A business that doesn't want the name asked goes straight to payment.
  await dock.getByRole("button", { name: r.reports.title }).click();
  await page.getByRole("button", { name: r.settings.title }).click();
  await sheet.getByText(r.settings.never, { exact: true }).click();
  await sheet.getByRole("button", { name: r.settings.save }).click();
  await dock.getByRole("button", { name: r.orders.title }).click();
  await page.getByRole("button", { name: "שולחן 7", exact: true }).click();
  await sheet.getByRole("button", { name: r.bill.pay }).click();
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: r.pay.back }).click();

  await dock.getByRole("button", { name: r.reports.title }).click();
  await page.getByRole("button", { name: r.reports.presets.lastWeek }).click();
  await page.getByRole("button", { name: r.reports.make }).click();
  await expect(sheet.getByText(/עד/).first()).toBeVisible();
  await sheet.getByRole("button", { name: r.close }).click();
  await page.getByRole("button", { name: r.actions.closeText }).click();
  // Opened with 300.00, 220.00 in cash earlier and 50.00 now.
  await expect(sheet.getByText(/אמורים להיות.*570\.00/)).toBeVisible();
  await sheet.getByLabel(r.day.counted).fill("570");
  await sheet.getByRole("button", { name: r.day.close, exact: true }).click();
  await expect(page.getByText(r.day.closedSaid)).toBeVisible();
  await page.getByRole("button", { name: r.actions.close }).click();
  await expect(sheet.getByText(r.day.even)).toBeVisible();
  await sheet.getByRole("button", { name: r.day.reopen }).click();
  await expect(page.getByText(r.actions.closeText)).toBeVisible();
});

test("the app in the register's look dresses its screens, and switches back", async ({
  page,
}) => {
  const words = he.design.appSample;
  const dressed = page.locator(".liquid-app");
  await page.goto("/design/app");
  await page.waitForURL("**/design/shell");
  await expect(dressed).toBeVisible();
  for (const path of [
    "/design/shell",
    "/design/shell/schedule",
    "/design/shell/clock/team",
    "/design/shell/manage",
    "/design/chat",
    "/design/order-taking/floor",
  ]) {
    await page.goto(path);
    await expect(dressed).toBeVisible();
    await expectCleanPage(page, path);
  }
  await page.getByText(words.now, { exact: true }).click();
  await expect(dressed).toHaveCount(0);
  await page.getByText(words.new, { exact: true }).click();
  await expect(dressed).toBeVisible();
});
