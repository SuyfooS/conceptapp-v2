"use server";

import { showFirstSteps } from "@db/first-steps";
import { type ProfileWritten, setOwnProfile } from "@db/profile";
import {
  type PhotoResult,
  removeProfilePhoto,
  setProfilePhoto,
} from "@db/profile-photos";
import { firstStepsHideRefusal } from "@domain/first-steps";
import { checkProfileChange, type ProfileSaveResult } from "@domain/profile";
import { type PhotoSaveResult, profilePhotoSrc } from "@domain/profile-photos";
import { canWrite } from "@domain/view-as";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { forgetFirstStepsHidden } from "../business-cookie";
import type { ShowFirstStepsResult } from "../home/first-steps-show";
import { currentMember } from "../member";

/**
 * The signed-in person, or why they may change nothing: the ConceptApp team
 * viewing as a role reads the screens only.
 */
async function self(): Promise<
  { userId: string } | { failure: "failed" | "viewOnly" }
> {
  const member = await currentMember();
  if (!member) return { failure: "failed" };
  if (!canWrite(member.viewing)) return { failure: "viewOnly" };
  return { userId: member.userId };
}

/** A photo's answer for the screen; never the file, in a log or anywhere. */
async function answer(
  run: () => Promise<PhotoResult>,
): Promise<PhotoSaveResult> {
  let result: PhotoResult;
  try {
    result = await run();
  } catch (error) {
    console.error(
      "profile photo failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { ok: false, failure: "failed" };
  }
  if (!result.ok) return result;
  refresh();
  return { ok: true, photo: profilePhotoSrc(result.path) };
}

/** The signed-in person sets their photo, as the picker re-encoded it. */
export async function setMyPhotoAction(
  form: FormData,
): Promise<PhotoSaveResult> {
  const who = await self();
  if ("failure" in who) return { ok: false, failure: who.failure };
  const photo = form.get("photo");
  if (!(photo instanceof Blob)) return { ok: false, failure: "empty" };
  return await answer(() => setProfilePhoto(who.userId, photo));
}

/** The signed-in person removes their photo; their initials show again. */
export async function removeMyPhotoAction(): Promise<PhotoSaveResult> {
  const who = await self();
  if ("failure" in who) return { ok: false, failure: who.failure };
  return await answer(() => removeProfilePhoto(who.userId));
}

/**
 * The signed-in person changes their own name, their line, their cover or
 * how the app addresses them. The change is checked here and again by the
 * database, which also keeps demo people's names and lets them write no line.
 * Never logged, the name included. Every screen reads names afresh, so the
 * refresh shows a new one wherever it shows.
 */
export async function saveMyProfileAction(
  change: unknown,
): Promise<ProfileSaveResult> {
  const who = await self();
  if ("failure" in who) return { ok: false, failure: who.failure };
  const checked = checkProfileChange(change);
  if (!checked.ok) return { ok: false, failure: checked.problem };
  let result: ProfileWritten;
  try {
    result = await setOwnProfile(who.userId, checked.patch);
  } catch (error) {
    console.error(
      "profile change failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { ok: false, failure: "failed" };
  }
  if (!result.ok) return result;
  refresh();
  return { ok: true };
}

/**
 * "החזרת הצעדים הראשונים" on the profile: the owner, as themselves, brings
 * back the first steps they hid in the business open now, on this device
 * (the cookie) and on all their others (`showFirstSteps`), then goes to
 * Today, where the card is. Refused for whoever `firstStepsHideRefusal`
 * refuses, who never see the row. When the database couldn't, nothing is
 * changed here either, so the row stays true and says it failed; before the
 * migration reaches a project, the device's cookie alone goes.
 */
export async function showFirstStepsAction(): Promise<ShowFirstStepsResult> {
  const member = await currentMember();
  const business = member?.membership?.business;
  if (firstStepsHideRefusal(member) !== null || !business) {
    return { failed: true };
  }
  // Before the migration only the device kept them hidden.
  if ((await showFirstSteps(business.id)) === "failed") {
    return { failed: true };
  }
  await forgetFirstStepsHidden(business.id);
  redirect("/home");
}
