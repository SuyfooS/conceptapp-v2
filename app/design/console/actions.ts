"use server";

import { randomBytes, randomUUID } from "node:crypto";
import {
  NEW_BUSINESS_FIELDS,
  parseNewBusiness,
  roleWordsOf,
} from "@domain/business";
import { inviteLink } from "@domain/invites";
import { type ModuleManifest, moduleKeyOf } from "@domain/modules";
import { MENU_CAPS } from "@domain/order-taking";
import { parsePhoneChange } from "@domain/phone-change";
import { checkSettingsChange } from "@domain/settings-form";
import { checkSentence, type MessageTree, sentenceFits } from "@domain/wording";
import { manifestFor } from "@modules/registry";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { requestOrigin } from "@/app/origin";
import he from "@/messages/he.json";
import type { InviteLinkState } from "../../(admin)/admin/businesses/[slug]/actions";
import type { PhoneChangeState } from "../../(admin)/admin/businesses/[slug]/people/[person]/phone-change-types";
import { formatsCleanly } from "../../(admin)/admin/businesses/[slug]/wording/formats";
import type { WordingSaveResult } from "../../(admin)/admin/businesses/[slug]/wording/wording-types";
import type { NewBusinessState } from "../../(admin)/admin/new/actions";
import type { SettingsResult } from "../../(app)/manage/settings-types";
import type { MenuActionResult } from "../../(app)/orders/menu/menu-types";
import { demoWording } from "./data";

// Stand-ins for the console's actions on the design demo: the same checks, a
// link that leads nowhere, and nothing stored.

/** Nothing is signed in on the demo: nowhere to go. */
export async function demoSignOut(): Promise<null> {
  return null;
}

export async function demoViewAs(_form: FormData): Promise<void> {}

export async function demoSaveBusinessSettings(
  module: string,
  change: unknown,
): Promise<SettingsResult> {
  const key = moduleKeyOf(module);
  if (!key) return { ok: false, failure: "noAccess" };
  const manifest: ModuleManifest = manifestFor(key);
  const checked = checkSettingsChange(manifest, {}, change, "team");
  return checked.ok ? { ok: true } : { ok: false, failure: checked.problem };
}

export async function demoSetBusinessModule(
  _module: string,
  _enabled: boolean,
): Promise<SettingsResult> {
  return { ok: true };
}

export async function demoIssueLink(
  _inviteId: string,
  _prev: InviteLinkState,
  _form: FormData,
): Promise<InviteLinkState> {
  return {
    link: inviteLink(
      await requestOrigin(),
      randomBytes(32).toString("base64url"),
    ),
  };
}

/** An invite link the demo refuses each time (`?issue=refused`): none is made. */
export async function demoRefusedIssueLink(
  _inviteId: string,
  _prev: InviteLinkState,
  _form: FormData,
): Promise<InviteLinkState> {
  return { failure: "failed" };
}

export async function demoCreateBusiness(
  _prev: NewBusinessState,
  form: FormData,
): Promise<NewBusinessState> {
  // The staff list read as the real action reads it, with nothing asked of
  // other staffs.
  const roles = await getTranslations("app.roles");
  const parsed = parseNewBusiness(
    Object.fromEntries(NEW_BUSINESS_FIELDS.map((f) => [f, form.get(f)])),
    NEW_BUSINESS_FIELDS,
    { labels: roleWordsOf((role) => roles(role)) },
  );
  if (!parsed.ok) return { errors: parsed.errors };
  // Taken in the demo too, so the way back to the slug can be seen.
  if (parsed.value.slug === "demo-restaurant") {
    return { errors: { slug: "taken" } };
  }
  redirect("/design/console/businesses/cafe-noa");
}

/**
 * The wording editor's stand-in save: the same checks, and nothing stored.
 * The sentence is shown as saved until the page is opened again.
 */
export async function demoSaveWording(
  key: string,
  sentence: string | null,
): Promise<WordingSaveResult> {
  // What the demo business starts with: right for the first change to a
  // sentence, which is what the demo shows.
  const previous =
    (demoWording.business as Record<string, string>)[key] ?? null;
  if (sentence === null) return { ok: true, sentence: null, previous };
  const checked = checkSentence(he as MessageTree, key, sentence);
  if (!checked.ok) return { ok: false, problem: checked.problem };
  if (!formatsCleanly(checked.sentence)) {
    return { ok: false, problem: "syntax" };
  }
  const template =
    (demoWording.template as Record<string, string>)[key] ?? null;
  const below =
    template !== null && sentenceFits(checked.base, template)
      ? template
      : checked.base;
  return {
    ok: true,
    sentence: checked.sentence === below ? null : checked.sentence,
    previous,
  };
}

/**
 * The menu's import on the console's demo: what it would add, nothing
 * stored. The twin's departments are named, not ids, so only the rows'
 * kinds are read.
 */
export async function demoImportMenu(
  rows: unknown,
): Promise<MenuActionResult<{ categories: number; items: number }>> {
  const parsed = demoRows.safeParse(rows);
  if (!parsed.success) return { ok: false, failure: "invalid" };
  return {
    ok: true,
    value: {
      categories: parsed.data.filter((row) => "category" in row).length,
      items: parsed.data.filter((row) => "item" in row).length,
    },
  };
}

const demoRows = z.array(
  z.union([
    z.object({ category: z.object({ name: z.string() }) }),
    z.object({ item: z.object({ name: z.string() }) }),
  ]),
);

/** The places on the console's demo: saved as sent, nothing stored. */
export async function demoSavePlaces(
  places: unknown,
): Promise<MenuActionResult<string[]>> {
  // The twin's tables are named "table-1", not by an id the database gives.
  const parsed = z
    .array(z.object({ id: z.string().optional(), name: z.string().min(1) }))
    .max(MENU_CAPS.places)
    .safeParse(places);
  if (!parsed.success) return { ok: false, failure: "invalid" };
  return {
    ok: true,
    value: parsed.data.map((place) => place.id ?? randomUUID()),
  };
}

/**
 * A new sign-in number on the console's demo (closing the pilot, PR 23),
 * bound to the number the mock person has: the form's own checks, the
 * number they have already refused as the database refuses it, and nothing
 * stored, so the way back offers the mock number again.
 */
export async function demoChangeNumber(
  current: string | null,
  _prev: PhoneChangeState,
  form: FormData,
): Promise<PhoneChangeState> {
  const parsed = parsePhoneChange({
    phone: form.get("phone"),
    again: form.get("again"),
  });
  if (!parsed.ok) return { errors: parsed.errors };
  if (parsed.phone === current) return { failure: "same" };
  return { done: { phone: parsed.phone, previous: current } };
}
