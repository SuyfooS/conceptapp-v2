import { createClient } from "@supabase/supabase-js";
import { isLoopbackHost } from "./outbound";
import { DIRECT_SUPABASE_URL } from "./run-env";

/**
 * The local stack's Storage, with its own secret key (from `supabase status
 * -o env`, made per stack, never a repo secret): part 3a puts last month's
 * payslip files up for the ZIP (./writes.measure.ts), and the clean takes
 * every file Storage itself wrote away through the API, so their bytes go
 * too (./scale/clean.ts). Refused for any address but the local stack's
 * API on this machine.
 */

/** An object of a bucket, as storage.objects names it. */
export type StoredObject = { bucket: string; name: string };

/** Why `url` is not the local stack's API on this machine, or null. */
export function storageRefusal(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "Not an address";
  }
  if (parsed.protocol !== "http:") return "Only the local stack's http";
  if (!isLoopbackHost(parsed.hostname)) return "Only this machine";
  if (parsed.port !== "54321") return "Only the local stack's API (54321)";
  return null;
}

/** Objects removed in one call: Storage takes a list of names a bucket. */
export const REMOVE_AT_ONCE = 500;

/** Each bucket's names, in calls of at most `REMOVE_AT_ONCE`, in order. */
export function removalsOf(
  objects: readonly StoredObject[],
): { bucket: string; names: string[] }[] {
  const byBucket = new Map<string, string[]>();
  for (const one of objects) {
    byBucket.set(one.bucket, [...(byBucket.get(one.bucket) ?? []), one.name]);
  }
  const calls: { bucket: string; names: string[] }[] = [];
  for (const [bucket, names] of byBucket) {
    for (let at = 0; at < names.length; at += REMOVE_AT_ONCE) {
      calls.push({ bucket, names: names.slice(at, at + REMOVE_AT_ONCE) });
    }
  }
  return calls;
}

export type StackStorage = {
  upload(
    bucket: string,
    name: string,
    bytes: Buffer,
    type: string,
  ): Promise<void>;
  remove(objects: readonly StoredObject[]): Promise<void>;
};

/**
 * The stack's Storage, or null without its secret key (a database job, a
 * clean run by hand without `supabase status -o env`): then the clean
 * deletes the rows by SQL and says the bytes stay.
 */
export function stackStorage(
  env: Readonly<Record<string, string | undefined>>,
  url = DIRECT_SUPABASE_URL,
): StackStorage | null {
  const key = env.SUPABASE_SECRET_KEY;
  if (!key?.startsWith("sb_secret_")) return null;
  const refused = storageRefusal(url);
  if (refused) throw new Error(`Storage refused: ${refused}`);
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return {
    async upload(bucket, name, bytes, type) {
      const { error } = await client.storage
        .from(bucket)
        .upload(name, bytes, { contentType: type, upsert: true });
      if (error) throw new Error(`Uploading ${name}: ${error.message}`);
    },
    async remove(objects) {
      for (const call of removalsOf(objects)) {
        const { error } = await client.storage
          .from(call.bucket)
          .remove(call.names);
        if (error) {
          throw new Error(
            `Removing ${call.names.length} files from ${call.bucket}: ${error.message}`,
          );
        }
      }
    },
  };
}
