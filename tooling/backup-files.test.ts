import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  askHidden,
  BackupError,
  BUCKETS,
  backup,
  CANCELLED,
  Cancelled,
  CI_REFUSAL,
  cleanUpOnStop,
  cli,
  defaultStaging,
  FAILED_IN_A_ROW,
  folderRefusal,
  goodPath,
  HEADER_BYTES,
  isEntry,
  KDF,
  keyKind,
  leftoverLine,
  listObjects,
  MANIFEST_FORMAT,
  MAX_OBJECT_BYTES,
  main,
  NO_TERMINAL,
  NotATerminal,
  openBackup,
  physicalPath,
  plainLeftLine,
  progressLine,
  projectOf,
  REPO_ROOT,
  Refusal,
  SEALING,
  STOPPED,
  StorageError,
  stampOf,
  storageClient,
  storageWords,
  sweptLine,
  TRIES,
  within,
  writeBackup,
} from "./backup-files.mjs";
import {
  answers,
  fakeStorage,
  lines,
  NEWER_THAN_NODE_20_11,
} from "./fake-storage";

// tooling/backup-files.mjs, the files' half of Orel's backup (closing the
// pilot, PR 20; docs/production.md, B8). Never against a real project here:
// Storage is the in-memory stand-in of ./fake-storage, and the folders are
// fresh ones under the system's temp folder, outside any checkout. What it
// keeps: no plain file ever inside this repo or another checkout, whichever
// way a path is read (its words, its links, `..`), and the plain files
// staged apart from the folder named; a manifest with each file's bucket,
// path, size, content type and SHA-256; one encrypted file that opens with
// its passphrase alone, and fails when it is the wrong one or the file
// changed; the plain folder gone whatever happened (a failure before or
// after the encrypted file exists, a signal, an earlier run's leftover), or
// its path said when it can't go; and counts and the project's ref on the
// screen, never a file's name or the key. Plain Node 20, too. The commands
// themselves are run once each, refused by CI or with no terminal, never
// reaching a project.
//
// Some of what Orel's own computer does runs only on Windows: the letters'
// case of a path (also on macOS), real junctions (Linux makes a symlink of
// one), `\` between folders and the command typed in another case. CI runs
// on Linux, so these are checked when a session runs `pnpm check` on
// Windows; docs/agent/LOG.md says when they last ran there.

// The computer's own time, as on Orel's: not UTC, where CI runs and where
// local time and UTC can't be told apart (Node reads TZ again when it is set).
process.env.TZ = "Asia/Jerusalem";

/** Fast scrypt for the tests; KDF itself is checked once. */
const FAST = { N: 2 ** 14, r: 8, p: 1 };
const PASSPHRASE = "correct horse battery staple";
const SECRET = "sb_secret_TEST_ONLY_not_a_real_key";
const REF = "abcdefghijklmnopqrst";
const NOW = new Date(2026, 10, 28, 9, 5);

const made: string[] = [];
const links: string[] = [];
afterEach(() => {
  // Links first, on their own: never a recursive delete through one.
  for (const link of links.splice(0)) unlinkSync(link);
  for (const folder of made.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A new empty folder under the system's temp folder. */
function scratch(): string {
  const folder = mkdtempSync(join(tmpdir(), "backup-files-test-"));
  made.push(folder);
  return folder;
}

/** A directory link (a junction on Windows, which needs no rights). */
function link(target: string, at: string): string {
  symlinkSync(target, at, "junction");
  links.push(at);
  return at;
}

/** Every path under `folder`, from it, with forward slashes. */
function tree(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .map((path) => path.split(sep).join("/"))
    .sort();
}

/** Files in each of the four buckets, folders inside folders. */
const SEED = {
  avatars: {
    "11111111-aaaa/photo-one.jpg": "avatar one",
    "22222222-bbbb/photo-two.webp": "avatar two",
  },
  "list-photos": {
    "biz-1/list-1/item-1.jpg": "list photo",
  },
  "chat-files": {
    "biz-1/chat-1/msg-1/full.webp": "chat full",
    "biz-1/chat-1/msg-1/thumb.webp": "chat thumb",
    "biz-1/chat-2/msg-9/file.pdf": "%PDF-1.7 chat",
  },
  documents: {
    "biz-1/person-1/sick-note.pdf": "%PDF-1.7 a document",
  },
};
const SEED_PATHS = Object.values(SEED).flatMap((files) => Object.keys(files));
const SEED_TEXTS = Object.values(SEED).flatMap((files) => Object.values(files));

type BackupOptions = Parameters<typeof backup>[0];

/**
 * A backup of `seed` into a new folder, the plain files staged in that same
 * folder (so `tree(parent)` sees anything left behind) unless `extra` says.
 */
async function backedUp(
  seed: Record<string, Record<string, string>> = SEED,
  options: Parameters<typeof fakeStorage>[1] = {},
  extra: Partial<BackupOptions> = {},
) {
  const parent = extra.parent ?? scratch();
  const storage = fakeStorage(seed, options);
  const printed = lines();
  const result = await backup({
    client: storage,
    source: REF,
    parent,
    passphrase: PASSPHRASE,
    now: NOW,
    out: printed.out,
    kdf: FAST,
    sleep: async () => {},
    staging: parent,
    // Never ten seconds: no line of progress unless a test says.
    clock: () => 0,
    ...extra,
  });
  return { parent, storage, printed, result };
}

/** What fs.rm throws while Windows holds a file in the folder. */
const busy = () =>
  Object.assign(new Error("resource busy or locked"), {
    code: "EBUSY",
    syscall: "rmdir",
  });

type RemoveOptions = {
  recursive: boolean;
  force: boolean;
  maxRetries: number;
  retryDelay: number;
};

/** fs.rm, but the folder whose name ends with `stuck` never goes, as when Windows holds a file in it. */
function stuckOn(stuck: string) {
  return async (path: string, options: RemoveOptions) => {
    if (path.endsWith(stuck)) throw busy();
    await rm(path, options);
  };
}

/**
 * fs.rm as it goes while Windows holds a file only for a moment: busy at the
 * first try, gone when rm tries again, which it does only when asked to.
 */
async function heldForAMoment(path: string, options: RemoveOptions) {
  if (!(options.maxRetries > 0)) throw busy();
  await rm(path, options);
}

/** What a backup says to delete if it is stopped: nothing yet. */
const nothingYet = () => ({
  plain: null as string | null,
  partial: null as string | null,
});

/**
 * The buckets a migration's SQL creates, comments left out: one id for every
 * `insert into storage.buckets` and every `create_bucket(` call. Each must
 * read as `(id, …) values ('<id>', …)`, one tuple, maybe `on conflict`; any
 * other shape (no column list, `id` not first, a second tuple, a select,
 * quoted names, create_bucket) goes to `unread`, and the test fails on it.
 * At run time a bucket missing from BUCKETS is only an [i] line and the
 * backup still ends "הכול תקין", so this test is the guard.
 */
function bucketsCreatedBy(sql: string) {
  const code = sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
  const ids: string[] = [];
  const unread: string[] = [];
  for (const write of code.matchAll(
    /\binsert\s+into\s+"?storage"?\s*\.\s*"?buckets|\bcreate_bucket\s*\(/gi,
  )) {
    const from = write.index ?? 0;
    const end = code.indexOf(";", from);
    const statement = code.slice(from, end < 0 ? undefined : end).trim();
    const id = statement.match(
      /^insert\s+into\s+storage\.buckets\s*\(\s*id\s*,[^)]*\)\s*values\s*\(\s*'([^']+)'[^()]*\)\s*(?:on\s+conflict\b[\s\S]*)?$/i,
    )?.[1];
    if (id === undefined) unread.push(statement.replace(/\s+/g, " "));
    else ids.push(id);
  }
  return { ids, unread };
}

describe("the buckets", () => {
  it("are the ones the migrations create, every one", () => {
    const folder = join(REPO_ROOT, "supabase/migrations");
    const read = readdirSync(folder)
      .sort()
      .map((file) => ({
        file,
        ...bucketsCreatedBy(readFileSync(join(folder, file), "utf8")),
      }));
    // A write to storage.buckets this can't read fails here, rather than
    // leave a bucket out of every backup.
    expect(
      read.flatMap(({ file, unread }) =>
        unread.map((statement) => `${file}: ${statement}`),
      ),
    ).toEqual([]);
    expect(read.flatMap(({ ids }) => ids)).toEqual(BUCKETS);
    expect(BUCKETS).toEqual([
      "avatars",
      "list-photos",
      "chat-files",
      "documents",
    ]);
  });

  it("are read from every write to storage.buckets, or the test fails", () => {
    expect(
      bucketsCreatedBy(
        "insert into storage.buckets (id, name, public, allowed_mime_types)\nvalues (\n  'a', 'a', false, array['image/jpeg']\n)\non conflict (id) do update set public = false;",
      ),
    ).toEqual({ ids: ["a"], unread: [] });
    for (const sql of [
      "insert into storage.buckets values ('b', 'b', false);",
      "insert into storage.buckets (id, name) values ('a', 'a'), ('b', 'b');",
      "insert into storage.buckets (id, name) select 'b', 'b';",
      "insert into storage.buckets (name, id) values ('b', 'b');",
      "INSERT INTO \"storage\".\"buckets\" (id, name) VALUES ('b', 'b');",
      "select storage.create_bucket('b');",
      "do $$ begin insert into storage.buckets select * from x; end $$;",
    ]) {
      expect(bucketsCreatedBy(sql).unread, sql).toHaveLength(1);
    }
    // A comment creates nothing, and a read is no write.
    expect(
      bucketsCreatedBy(
        "-- insert into storage.buckets values ('b');\n/* select storage.create_bucket('b'); */\nselect id from storage.buckets;",
      ),
    ).toEqual({ ids: [], unread: [] });
  });
});

describe("where the plain files may go", () => {
  it("is never this repo or anything inside it", () => {
    expect(folderRefusal(REPO_ROOT)).toBe("repo");
    expect(folderRefusal(join(REPO_ROOT, "backups"))).toBe("repo");
    expect(folderRefusal(join(REPO_ROOT, "tooling", "new", "deeper"))).toBe(
      "repo",
    );
    expect(folderRefusal("backups", { cwd: REPO_ROOT })).toBe("repo");
    expect(folderRefusal(".", { cwd: join(REPO_ROOT, "docs") })).toBe("repo");
  });

  it("is never inside it by way of ..", () => {
    // Out of the repo and back in, and down and up again.
    const back = [REPO_ROOT, "..", basename(REPO_ROOT), "backups"].join(sep);
    expect(folderRefusal(back)).toBe("repo");
    const up = [REPO_ROOT, "tooling", "..", "backups"].join(sep);
    expect(folderRefusal(up)).toBe("repo");
    const relative = ["..", "..", basename(REPO_ROOT), "x"].join(sep);
    expect(folderRefusal(relative, { cwd: join(REPO_ROOT, "docs") })).toBe(
      "repo",
    );
  });

  it("is never inside it through a link, or a link and then ..", () => {
    const outside = scratch();
    const toRepo = link(REPO_ROOT, join(outside, "to-repo"));
    expect(folderRefusal(toRepo)).toBe("repo");
    expect(folderRefusal(join(toRepo, "backups", "2026"))).toBe("repo");
    // The words say outside (outside/x); the link says inside (the repo's
    // own x): either is enough.
    const toTooling = link(join(REPO_ROOT, "tooling"), join(outside, "t"));
    expect(folderRefusal([toTooling, "..", "x"].join(sep))).toBe("repo");
  });

  it("is never inside another git checkout, nor through a link that leads nowhere", () => {
    const other = scratch();
    mkdirSync(join(other, ".git"));
    expect(folderRefusal(join(other, "some", "folder"))).toBe("checkout");
    const outside = scratch();
    const nowhere = link(join(outside, "gone"), join(outside, "dangling"));
    expect(folderRefusal(join(nowhere, "x"))).toBe("link");
  });

  it.runIf(process.platform === "win32" || process.platform === "darwin")(
    "is the repo whatever the letters' case, where the disk ignores it",
    () => {
      expect(folderRefusal(REPO_ROOT.toUpperCase())).toBe("repo");
      expect(folderRefusal(join(REPO_ROOT.toLowerCase(), "x"))).toBe("repo");
    },
  );

  it("may be a folder outside, even one reached through a link", () => {
    const outside = scratch();
    expect(folderRefusal(outside)).toBeNull();
    expect(folderRefusal(join(outside, "not", "yet", "made"))).toBeNull();
    const elsewhere = scratch();
    expect(folderRefusal(join(link(elsewhere, join(outside, "l")), "x"))).toBe(
      null,
    );
  });

  it("is refused by the backup before anything is made or downloaded", async () => {
    const storage = fakeStorage(SEED);
    await expect(
      backup({
        client: storage,
        source: REF,
        parent: join(REPO_ROOT, "never-made"),
        passphrase: PASSPHRASE,
        now: NOW,
        out: lines().out,
        kdf: FAST,
        staging: scratch(),
      }),
    ).rejects.toEqual(new Refusal("repo"));
    expect(storage.calls).toEqual([]);
    expect(readdirSync(REPO_ROOT)).not.toContain("never-made");
  });

  it("is never inside it when only the words lead there: a link out, then ..", async () => {
    // fakeRepo/out leads elsewhere. Where the link leads, out/../x is
    // elsewhere's neighbour, outside; Windows and Node's mkdir read `..`
    // from the words and make fakeRepo/x. Only the words' reading sees it.
    const fakeRepo = scratch();
    link(scratch(), join(fakeRepo, "out"));
    const input = [fakeRepo, "out", "..", "x"].join(sep);
    expect(within(physicalPath(input), fakeRepo)).toBe(false);
    expect(folderRefusal(input, { repo: fakeRepo })).toBe("repo");
    const storage = fakeStorage(SEED);
    await expect(
      backup({
        client: storage,
        source: REF,
        parent: input,
        passphrase: PASSPHRASE,
        now: NOW,
        out: lines().out,
        kdf: FAST,
        repo: fakeRepo,
        staging: scratch(),
      }),
    ).rejects.toEqual(new Refusal("repo"));
    expect(storage.calls).toEqual([]);
    expect(readdirSync(fakeRepo)).toEqual(["out"]);
  });

  it("is asked again once the folder is made, where its links lead by then", async () => {
    // The link is moved into the repo after the first check: the folder is
    // made there, and the second check stops it before any plain file.
    const fakeRepo = scratch();
    const at = link(scratch(), join(scratch(), "l"));
    const storage = fakeStorage(SEED);
    const moving = {
      ...storage,
      listBuckets: async () => {
        unlinkSync(at);
        symlinkSync(fakeRepo, at, "junction");
        return storage.listBuckets();
      },
    };
    await expect(
      backup({
        client: moving,
        source: REF,
        parent: join(at, "x"),
        passphrase: PASSPHRASE,
        now: NOW,
        out: lines().out,
        kdf: FAST,
        repo: fakeRepo,
        staging: scratch(),
      }),
    ).rejects.toEqual(new Refusal("repo"));
    expect(tree(fakeRepo)).toEqual(["x"]);
    expect(storage.calls.map((call) => call.kind)).toEqual(["buckets"]);
  });

  it("is never the staging folder in the repo or a checkout either, asked before and after it is made", async () => {
    // The named folder is fine; the staging folder is where the plain files
    // would go.
    const fakeRepo = scratch();
    const other = scratch();
    mkdirSync(join(other, ".git"));
    for (const [staging, kind] of [
      [join(fakeRepo, "work"), "repo"],
      [join(other, "work"), "checkout"],
    ] as const) {
      const storage = fakeStorage(SEED);
      const parent = scratch();
      await expect(
        backup({
          client: storage,
          source: REF,
          parent,
          passphrase: PASSPHRASE,
          now: NOW,
          out: lines().out,
          kdf: FAST,
          repo: fakeRepo,
          staging,
        }),
        kind,
      ).rejects.toEqual(new Refusal(kind));
      expect(storage.calls, kind).toEqual([]);
      expect(tree(parent), kind).toEqual([]);
    }
    expect(tree(fakeRepo)).toEqual([]);
    expect(tree(other)).toEqual([".git"]);
    // A link moved into the repo after the first check: the second stops it
    // before any plain file.
    const at = link(scratch(), join(scratch(), "l"));
    const storage = fakeStorage(SEED);
    const moving = {
      ...storage,
      listBuckets: async () => {
        unlinkSync(at);
        symlinkSync(fakeRepo, at, "junction");
        return storage.listBuckets();
      },
    };
    await expect(
      backup({
        client: moving,
        source: REF,
        parent: scratch(),
        passphrase: PASSPHRASE,
        now: NOW,
        out: lines().out,
        kdf: FAST,
        repo: fakeRepo,
        staging: join(at, "x"),
      }),
    ).rejects.toEqual(new Refusal("repo"));
    expect(tree(fakeRepo)).toEqual(["x"]);
    expect(storage.calls.map((call) => call.kind)).toEqual(["buckets"]);
  });
});

describe("the project and its key", () => {
  it("is a hosted project by its ref, or the local stack", () => {
    expect(projectOf(`https://${REF}.supabase.co`)).toEqual({
      origin: `https://${REF}.supabase.co`,
      ref: REF,
    });
    expect(projectOf(` https://${REF}.supabase.co/ `)?.ref).toBe(REF);
    expect(projectOf("http://127.0.0.1:54321")).toEqual({
      origin: "http://127.0.0.1:54321",
      ref: "local",
    });
    expect(projectOf("http://localhost:54321")?.ref).toBe("local");
  });

  it("is nothing else", () => {
    for (const address of [
      `http://${REF}.supabase.co`,
      `https://${REF}.supabase.co:8443`,
      `https://${REF}.supabase.co/rest/v1`,
      `https://${REF}.supabase.co/?key=x`,
      `https://user:pass@${REF}.supabase.co`,
      `https://${REF}.supabase.co.example.com`,
      "https://short.supabase.co",
      "https://www.conceptapp.co.il",
      `${REF}.supabase.co`,
      "",
      "not an address",
    ]) {
      expect(projectOf(address), address).toBeNull();
    }
    expect(projectOf(undefined)).toBeNull();
  });

  it("takes a secret key, and says when it was the publishable one", () => {
    const jwt = (role: string) =>
      [
        Buffer.from('{"alg":"HS256"}').toString("base64url"),
        Buffer.from(JSON.stringify({ role })).toString("base64url"),
        "signature",
      ].join(".");
    expect(keyKind(SECRET)).toBe("secret");
    expect(keyKind(jwt("service_role"))).toBe("secret");
    expect(keyKind("sb_publishable_abcdefghijkl")).toBe("publishable");
    expect(keyKind(jwt("anon"))).toBe("publishable");
    expect(keyKind("hunter2")).toBe("other");
    expect(keyKind("")).toBe("other");
    expect(keyKind("sb_secret_abc")).toBe("other");
  });
});

describe("Storage's REST API", () => {
  type Seen = { url: string; init: RequestInit };
  function fetchOf(answer: (url: string) => Response) {
    const seen: Seen[] = [];
    const fetchImpl = (async (input: string | URL | Request, init = {}) => {
      seen.push({ url: String(input), init });
      return answer(String(input));
    }) as typeof fetch;
    return { seen, fetchImpl };
  }
  const headersOf = (init: RequestInit) =>
    Object.fromEntries(
      Object.entries((init.headers ?? {}) as Record<string, string>),
    );

  it("lists, downloads and uploads with the key in its two headers, never in an address", async () => {
    const { seen, fetchImpl } = fetchOf((url) =>
      url.endsWith("/bucket")
        ? Response.json([{ id: "avatars" }])
        : url.includes("/object/list/")
          ? Response.json([{ name: "a.jpg", id: "1", metadata: {} }])
          : new Response(new Uint8Array([1, 2, 3])),
    );
    const client = storageClient(
      `https://${REF}.supabase.co`,
      SECRET,
      fetchImpl,
    );
    expect(await client.listBuckets()).toEqual([{ id: "avatars" }]);
    await client.list("chat-files", "biz/chat", { limit: 100, offset: 200 });
    expect(await client.download("documents", "biz/a b/שלום.pdf")).toEqual(
      new Uint8Array([1, 2, 3]),
    );
    await client.upload("avatars", "u/x.jpg", new Uint8Array([9]), {
      contentType: "image/jpeg",
      cacheControl: "max-age=3600",
      upsert: false,
    });
    const root = `https://${REF}.supabase.co/storage/v1`;
    expect(seen.map(({ url, init }) => `${init.method} ${url}`)).toEqual([
      `GET ${root}/bucket`,
      `POST ${root}/object/list/chat-files`,
      `GET ${root}/object/documents/biz/a%20b/%D7%A9%D7%9C%D7%95%D7%9D.pdf`,
      `POST ${root}/object/avatars/u/x.jpg`,
    ]);
    expect(JSON.parse(String(seen[1]?.init.body))).toEqual({
      prefix: "biz/chat",
      limit: 100,
      offset: 200,
      sortBy: { column: "name", order: "asc" },
    });
    const upload = headersOf(seen[3]?.init ?? {});
    expect(upload).toMatchObject({
      "content-type": "image/jpeg",
      "cache-control": "max-age=3600",
      "x-upsert": "false",
    });
    for (const { url, init } of seen) {
      expect(url).not.toContain(SECRET);
      expect(headersOf(init)).toMatchObject({
        apikey: SECRET,
        authorization: `Bearer ${SECRET}`,
      });
    }
  });

  it("throws Storage's status alone, never its body", async () => {
    const { fetchImpl } = fetchOf(
      () =>
        new Response('{"message":"biz-1/person-1/sick-note.pdf exists"}', {
          status: 409,
        }),
    );
    const client = storageClient(
      `https://${REF}.supabase.co`,
      SECRET,
      fetchImpl,
    );
    const error = await client
      .upload("documents", "biz-1/person-1/sick-note.pdf", new Uint8Array(), {
        contentType: "application/pdf",
        cacheControl: "max-age=3600",
        upsert: false,
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as StorageError).status).toBe(409);
    expect(String((error as Error).message)).not.toMatch(/sick-note|sb_secret/);
  });

  it("takes a listing that isn't a list for an answer it can't read, never for an empty folder", async () => {
    const { fetchImpl } = fetchOf(() => Response.json({ message: "no" }));
    const client = storageClient(
      `https://${REF}.supabase.co`,
      SECRET,
      fetchImpl,
    );
    const error = await client
      .list("avatars", "", { limit: 100, offset: 0 })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as StorageError).status).toBe(0);
  });
});

describe("listing a bucket", () => {
  it("goes page by page, into every folder, in the order of the paths", async () => {
    const seed: Record<string, string> = { "top.jpg": "top" };
    for (let n = 0; n < 230; n += 1) {
      seed[`biz/list/${String(n).padStart(3, "0")}.jpg`] = `photo ${n}`;
    }
    seed["biz/other/deep/er/x.jpg"] = "deep";
    const storage = fakeStorage({ "list-photos": seed });
    const listed = await listObjects(storage, "list-photos", 100);
    expect(listed.map((item) => item.path)).toEqual(Object.keys(seed).sort());
    expect(listed[0]).toEqual({
      path: "biz/list/000.jpg",
      size: 7,
      contentType: "image/jpeg",
      cacheControl: "max-age=3600",
    });
    const pages = storage.calls.flatMap((call) =>
      call.kind === "list" && call.prefix === "biz/list"
        ? [[call.limit, call.offset]]
        : [],
    );
    expect(pages).toEqual([
      [100, 0],
      [100, 100],
      [100, 200],
    ]);
  });

  it("stops when a full page brings nothing new, rather than going round", async () => {
    const stuck = {
      ...fakeStorage(),
      list: async () =>
        Array.from({ length: 2 }, (_, n) => ({
          name: `same-${n}.jpg`,
          id: `id-${n}`,
          metadata: { size: 1, mimetype: "image/jpeg" },
        })),
    };
    await expect(listObjects(stuck, "avatars", 2)).rejects.toBeInstanceOf(
      StorageError,
    );
  });

  it("leaves out a name with a slash in it", async () => {
    const storage = fakeStorage({ avatars: { "u/a.jpg": "a" } });
    const odd = {
      ...storage,
      list: async (
        bucket: string,
        prefix: string,
        page: { limit: number; offset: number },
      ) => [
        ...(await storage.list(bucket, prefix, page)),
        ...(prefix === ""
          ? [{ name: "x/y.jpg", id: "odd", metadata: { size: 1 } }]
          : []),
      ],
    };
    expect(
      (await listObjects(odd, "avatars")).map((listed) => listed.path),
    ).toEqual(["u/a.jpg"]);
  });
});

describe("goodPath", () => {
  it("takes a path inside its bucket, and nothing that could lead out of it", () => {
    expect(goodPath("u/a.jpg")).toBe(true);
    expect(goodPath("biz-1/שלום.pdf")).toBe(true);
    for (const path of [
      "",
      ".",
      "..",
      "u/../a.jpg",
      "../documents/x.pdf",
      "u/./a.jpg",
      "u//a.jpg",
      "/u/a.jpg",
      "u/a.jpg/",
      "u/a\u0000.jpg",
      "u/a\u001b.jpg",
      "u/a\u007f.jpg",
      "x".repeat(1025),
      5,
      null,
    ]) {
      expect(goodPath(path), JSON.stringify(path)).toBe(false);
    }
  });
});

describe("a backup", () => {
  it("holds every file of every bucket, with its manifest, and nothing else is left", async () => {
    const { parent, result } = await backedUp();
    expect(result.file).toBe(join(parent, "files-2026-11-28-0905.backup"));
    expect(result.files).toBe(SEED_PATHS.length);
    expect(result.missing).toBe(0);
    // The plain folder is gone: one encrypted file is all there is.
    expect(tree(parent)).toEqual(["files-2026-11-28-0905.backup"]);
    const raw = readFileSync(result.file);
    for (const text of SEED_TEXTS) {
      expect(raw.includes(Buffer.from(text)), text).toBe(false);
    }
    for (const path of SEED_PATHS) {
      expect(raw.includes(Buffer.from(path)), path).toBe(false);
    }
  });

  it("writes a manifest with each file's bucket, path, size, content type and SHA-256", async () => {
    const { result } = await backedUp();
    const got: Record<string, string> = {};
    const { manifest } = await openBackup(result.file, PASSPHRASE, {
      onObject: (item, bytes) => {
        got[`${item.bucket}/${item.path}`] = bytes.toString("utf8");
      },
    });
    expect(manifest).toMatchObject({
      format: MANIFEST_FORMAT,
      version: 1,
      createdAt: NOW.toISOString(),
      source: REF,
      missing: [],
    });
    expect(manifest.buckets.map((bucket) => bucket.id)).toEqual(BUCKETS);
    const sha = (text: string) =>
      createHash("sha256").update(text).digest("hex");
    expect(manifest.objects).toContainEqual({
      bucket: "documents",
      path: "biz-1/person-1/sick-note.pdf",
      size: 19,
      contentType: "application/pdf",
      cacheControl: "max-age=3600",
      sha256: sha("%PDF-1.7 a document"),
    });
    for (const item of manifest.objects) {
      const text = (SEED as Record<string, Record<string, string>>)[
        item.bucket
      ]?.[item.path];
      expect(text, item.path).toBeDefined();
      expect(item.sha256).toBe(sha(text ?? ""));
      expect(item.size).toBe(Buffer.byteLength(text ?? ""));
      expect(got[`${item.bucket}/${item.path}`]).toBe(text);
    }
    expect(Object.keys(got)).toHaveLength(SEED_PATHS.length);
  });

  it("says counts and sizes for each bucket, never a file's name or what is in it", async () => {
    const { printed } = await backedUp();
    expect(printed.written).toEqual([
      "[v] avatars: 2 קבצים (20 B)",
      "[v] list-photos: קובץ אחד (10 B)",
      "[v] chat-files: 3 קבצים (32 B)",
      "[v] documents: קובץ אחד (19 B)",
      `[i] ${SEALING}`,
    ]);
    for (const secret of [...SEED_PATHS, ...SEED_TEXTS, "biz-1", "sick"]) {
      expect(printed.text()).not.toContain(secret);
    }
  });

  it("keeps going past a file that won't download, and lists it inside the backup only", async () => {
    const { printed, result } = await backedUp(SEED, {
      downloadFails: {
        "documents/biz-1/person-1/sick-note.pdf": 404,
        "avatars/22222222-bbbb/photo-two.webp": 500,
      },
    });
    expect(result.files).toBe(SEED_PATHS.length - 2);
    expect(result.missing).toBe(2);
    expect(printed.written).toContain(
      "[x] avatars: קובץ אחד (10 B), וקובץ אחד לא ירד",
    );
    expect(printed.text()).not.toContain("photo-two");
    const { manifest } = await openBackup(result.file, PASSPHRASE);
    expect(manifest.missing).toEqual([
      { bucket: "avatars", path: "22222222-bbbb/photo-two.webp" },
      { bucket: "documents", path: "biz-1/person-1/sick-note.pdf" },
    ]);
  });

  it("tries a download three times before it counts the file as missing, and a gone one once", async () => {
    const { storage } = await backedUp(SEED, {
      downloadFails: {
        "documents/biz-1/person-1/sick-note.pdf": 404,
        "avatars/22222222-bbbb/photo-two.webp": 500,
      },
    });
    const tries = (path: string) =>
      storage.calls.filter(
        (call) => call.kind === "download" && call.path === path,
      ).length;
    expect(tries("22222222-bbbb/photo-two.webp")).toBe(3);
    expect(tries("biz-1/person-1/sick-note.pdf")).toBe(1);
    expect(tries("11111111-aaaa/photo-one.jpg")).toBe(1);
  });

  /** Throws `status` the first time `key` is asked, never again. */
  function onceEach() {
    const failed = new Set<string>();
    return (key: string, status: number) => {
      if (failed.has(key)) return;
      failed.add(key);
      throw new StorageError(status);
    };
  }

  it("tries the buckets and each listing again while Storage's error may pass, and never a refusal", async () => {
    // Each call fails once, as a 502 or a 503 late in a run would: tried
    // again a second later, and nothing downloaded is thrown away.
    const storage = fakeStorage(SEED);
    const once = onceEach();
    const flaky = {
      ...storage,
      listBuckets: async () => {
        once("buckets", 503);
        return storage.listBuckets();
      },
      list: async (
        bucket: string,
        prefix: string,
        page: { limit: number; offset: number },
      ) => {
        once(`${bucket}/${prefix}`, 502);
        return storage.list(bucket, prefix, page);
      },
    };
    const slept: number[] = [];
    const { result } = await backedUp(
      SEED,
      {},
      {
        client: flaky,
        sleep: async (ms) => {
          slept.push(ms);
        },
      },
    );
    expect(result.files).toBe(SEED_PATHS.length);
    expect(result.missing).toBe(0);
    expect(slept.length).toBeGreaterThan(1);
    expect(slept.every((ms) => ms === 1000)).toBe(true);
    // A refusal is said at once: tried once, and the run stops.
    let tries = 0;
    const refusing = {
      ...fakeStorage(SEED),
      list: async () => {
        tries += 1;
        throw new StorageError(401);
      },
    };
    await expect(backedUp(SEED, {}, { client: refusing })).rejects.toEqual(
      new StorageError(401),
    );
    expect(tries).toBe(1);
  });

  it("stops after five files in a row that never came, rather than try every file left", async () => {
    const seed: Record<string, string> = {};
    for (let n = 0; n < 20; n += 1) {
      seed[`biz/chat/${String(n).padStart(2, "0")}.webp`] = `file ${n}`;
    }
    // The connection goes after two files.
    const lost = new TypeError("fetch failed", {
      cause: Object.assign(new Error("read ECONNRESET"), {
        code: "ECONNRESET",
        syscall: "read",
      }),
    });
    const dropping = () => {
      const storage = fakeStorage({ "chat-files": seed });
      let downloads = 0;
      return {
        storage: {
          ...storage,
          download: async (bucket: string, path: string) => {
            downloads += 1;
            if (downloads > 2) throw lost;
            return storage.download(bucket, path);
          },
        },
        downloads: () => downloads,
      };
    };
    const one = dropping();
    const parent = scratch();
    const work = nothingYet();
    await expect(
      backedUp({}, {}, { parent, client: one.storage, work }),
    ).rejects.toBe(lost);
    // Two files down, then five tried three times each, and no other file.
    expect(one.downloads()).toBe(2 + FAILED_IN_A_ROW * TRIES);
    expect(tree(parent)).toEqual([]);
    expect(work).toEqual({ plain: null, partial: null });
    // Files that fail between ones that come never add up to a stop.
    const storage = fakeStorage({ "chat-files": seed });
    const everyOther = {
      ...storage,
      download: async (bucket: string, path: string) => {
        if (Number(path.slice(-7, -5)) % 2 === 1) throw lost;
        return storage.download(bucket, path);
      },
    };
    const { result } = await backedUp({}, {}, { client: everyOther });
    expect(result.files).toBe(10);
    expect(result.missing).toBe(10);
  });

  it("says how far a bucket got every ten seconds while it comes down, in counts only", async () => {
    // Each file takes six seconds: chat-files, with three, says it once.
    let now = 0;
    const storage = fakeStorage(SEED);
    const slow = {
      ...storage,
      download: async (bucket: string, path: string) => {
        now += 6_000;
        return storage.download(bucket, path);
      },
    };
    const { printed } = await backedUp(
      SEED,
      {},
      { client: slow, clock: () => now },
    );
    expect(printed.written).toEqual([
      "[v] avatars: 2 קבצים (20 B)",
      "[v] list-photos: קובץ אחד (10 B)",
      "[i] chat-files: עד עכשיו 2 קבצים (19 B). ההורדה ממשיכה.",
      "[v] chat-files: 3 קבצים (32 B)",
      "[v] documents: קובץ אחד (19 B)",
      `[i] ${SEALING}`,
    ]);
    expect(progressLine({ bucket: "avatars", files: 1, bytes: 2048 })).toBe(
      "avatars: עד עכשיו קובץ אחד (2.0 KB). ההורדה ממשיכה.",
    );
  });

  it("doesn't count a file deleted in the app during the run as missing", async () => {
    // A replaced picture: listed, then deleted before its turn came.
    const storage = fakeStorage(SEED);
    const deleting = {
      ...storage,
      download: async (bucket: string, path: string) => {
        if (path === "22222222-bbbb/photo-two.webp") {
          storage.store.get(bucket)?.delete(path);
        }
        return storage.download(bucket, path);
      },
    };
    const { result, printed } = await backedUp(SEED, {}, { client: deleting });
    expect(result.files).toBe(SEED_PATHS.length - 1);
    expect(result.missing).toBe(0);
    expect(printed.written).toContain("[v] avatars: קובץ אחד (10 B)");
    const { manifest } = await openBackup(result.file, PASSPHRASE);
    expect(manifest.missing).toEqual([]);
  });

  it("downloads no file whose name couldn't go back, and lists it as missing", async () => {
    const storage = fakeStorage(SEED);
    const odd = {
      ...storage,
      list: async (
        bucket: string,
        prefix: string,
        page: { limit: number; offset: number },
      ) => [
        ...(await storage.list(bucket, prefix, page)),
        ...(bucket === "avatars" && prefix === ""
          ? [{ name: "..", id: "odd", metadata: { size: 1 } }]
          : []),
      ],
    };
    const { result } = await backedUp(SEED, {}, { client: odd });
    expect(result.missing).toBe(1);
    expect(
      storage.calls.some(
        (call) => call.kind === "download" && call.path === "..",
      ),
    ).toBe(false);
    const { manifest } = await openBackup(result.file, PASSPHRASE);
    expect(manifest.missing).toEqual([{ bucket: "avatars", path: ".." }]);
  });

  it("keeps each file's own cache-control", async () => {
    const pdf = "biz-1/chat-2/msg-9/file.pdf";
    const { result } = await backedUp(SEED, {
      cacheControl: { [`chat-files/${pdf}`]: "no-cache" },
    });
    const { manifest } = await openBackup(result.file, PASSPHRASE);
    expect(
      manifest.objects.map((item) => [item.path, item.cacheControl]),
    ).toContainEqual([pdf, "no-cache"]);
    expect(
      manifest.objects.filter((item) => item.cacheControl === "max-age=3600"),
    ).toHaveLength(SEED_PATHS.length - 1);
  });

  it("refuses a project without the app's buckets, before anything is made", async () => {
    const parent = scratch();
    const storage = fakeStorage({}, { buckets: ["avatars", "documents"] });
    await expect(
      backup({
        client: storage,
        source: REF,
        parent,
        passphrase: PASSPHRASE,
        now: NOW,
        out: lines().out,
        kdf: FAST,
        staging: parent,
      }),
    ).rejects.toEqual(new Refusal("buckets"));
    expect(tree(parent)).toEqual([]);
  });

  it("deletes the plain folder when it stops half way", async () => {
    const parent = scratch();
    const storage = fakeStorage(SEED);
    const failing = {
      ...storage,
      list: async (
        bucket: string,
        prefix: string,
        page: { limit: number; offset: number },
      ) => {
        if (bucket === "documents") throw new Error("the network went");
        return storage.list(bucket, prefix, page);
      },
    };
    const work = nothingYet();
    await expect(
      backedUp(SEED, {}, { parent, client: failing, work }),
    ).rejects.toThrow("the network went");
    expect(tree(parent)).toEqual([]);
    expect(work).toEqual({ plain: null, partial: null });
  });

  it("stops, and leaves nothing, when a plain file changed before it was encrypted", async () => {
    // The first file is overwritten on the disk while the last downloads:
    // read back for the encryption, its SHA-256 isn't the downloaded one.
    const parent = scratch();
    const storage = fakeStorage(SEED);
    const first = join(
      parent,
      "files-2026-11-28-0905",
      "objects",
      "0000001.bin",
    );
    const changing = {
      ...storage,
      download: async (bucket: string, path: string) => {
        const bytes = await storage.download(bucket, path);
        if (bucket === "documents") writeFileSync(first, "not the avatar");
        return bytes;
      },
    };
    const created: string[] = [];
    const write: typeof writeBackup = (file, manifest, read, pass, options) =>
      writeBackup(file, manifest, read, pass, {
        ...options,
        onCreate: () => {
          created.push(basename(file));
          options?.onCreate?.();
        },
      });
    const work = nothingYet();
    await expect(
      backedUp(SEED, {}, { parent, client: changing, work, write }),
    ).rejects.toEqual(new BackupError("hash"));
    // The encrypted file was begun, and went with the plain folder.
    expect(created).toEqual(["files-2026-11-28-0905.backup.partial"]);
    expect(tree(parent)).toEqual([]);
    expect(work).toEqual({ plain: null, partial: null });
  });

  it("stops, and leaves nothing, when the encrypted file isn't what was written", async () => {
    const cases: [string, typeof writeBackup][] = [
      [
        "a byte changed on the disk",
        async (...args) => {
          const digest = await writeBackup(...args);
          const bytes = readFileSync(args[0]);
          bytes[HEADER_BYTES + 10] = (bytes[HEADER_BYTES + 10] ?? 0) ^ 0x01;
          writeFileSync(args[0], bytes);
          return digest;
        },
      ],
      [
        "another manifest read back",
        async (...args) => {
          await writeBackup(...args);
          return "0".repeat(64);
        },
      ],
    ];
    for (const [name, write] of cases) {
      const parent = scratch();
      const work = nothingYet();
      await expect(
        backedUp(SEED, {}, { parent, work, write }),
        name,
      ).rejects.toEqual(new BackupError("damaged"));
      expect(tree(parent), name).toEqual([]);
      expect(work, name).toEqual({ plain: null, partial: null });
    }
  });

  it("keeps a checked backup, and says where the plain folder is, when it can't be deleted", async () => {
    const work = nothingYet();
    const { parent, result } = await backedUp(
      SEED,
      {},
      { work, remove: stuckOn("files-2026-11-28-0905") },
    );
    expect(result.plainLeft).toBe(join(parent, "files-2026-11-28-0905"));
    expect(work).toEqual({ plain: result.plainLeft, partial: null });
    expect(tree(parent)).toContain("files-2026-11-28-0905.backup");
    expect(tree(parent)).toContain("files-2026-11-28-0905/objects/0000001.bin");
    const { manifest } = await openBackup(result.file, PASSPHRASE);
    expect(manifest.objects).toHaveLength(SEED_PATHS.length);
  });

  it("deletes the plain folder with retries, as when Windows holds a file only for a moment", async () => {
    const { parent, result } = await backedUp(
      SEED,
      {},
      { remove: heldForAMoment },
    );
    expect(result.plainLeft).toBeNull();
    expect(tree(parent)).toEqual(["files-2026-11-28-0905.backup"]);
  });

  it("writes the encrypted file as .partial, and gives it its name only once it was checked", async () => {
    const parent = scratch();
    // What an earlier run cut off left (a power cut), and what isn't its.
    writeFileSync(join(parent, "files-2026-11-27-2200.backup.partial"), "cut");
    writeFileSync(join(parent, "files-2026-11-27-2100.backup"), "a backup");
    writeFileSync(join(parent, "mine.backup.partial"), "mine");
    const seen: string[][] = [];
    const write: typeof writeBackup = async (...args) => {
      seen.push(tree(parent));
      const digest = await writeBackup(...args);
      seen.push(tree(parent));
      return digest;
    };
    const { result } = await backedUp(
      SEED,
      {},
      { parent, staging: scratch(), write },
    );
    expect(seen).toEqual([
      ["files-2026-11-27-2100.backup", "mine.backup.partial"],
      [
        "files-2026-11-27-2100.backup",
        "files-2026-11-28-0905.backup.partial",
        "mine.backup.partial",
      ],
    ]);
    expect(result.file).toBe(join(parent, "files-2026-11-28-0905.backup"));
    expect(tree(parent)).toEqual([
      "files-2026-11-27-2100.backup",
      "files-2026-11-28-0905.backup",
      "mine.backup.partial",
    ]);
  });

  it("deletes the plain folders an earlier run left, and nothing else", async () => {
    const parent = scratch();
    // A run stopped half way (a closed window, a power cut), and one stopped
    // as its folder was made.
    mkdirSync(join(parent, "files-2026-11-27-2200", "objects"), {
      recursive: true,
    });
    writeFileSync(
      join(parent, "files-2026-11-27-2200", "objects", "0000001.bin"),
      "a document",
    );
    mkdirSync(join(parent, "files-2026-11-27-2300"));
    // Not shaped like a plain folder, or not named like one: someone's own,
    // left alone.
    const kept: Record<string, string> = {
      "files-2026-11-27-2330/notes.txt": "something else beside objects",
      "files-2026-11-27-2210/objects/notes.txt": "not a numbered file",
      "files-2026-11-27-2220/objects/sub/0000001.bin": "a folder in objects",
      "files-mine/objects/0000001.bin": "another name",
    };
    for (const [path, text] of Object.entries(kept)) {
      mkdirSync(join(parent, ...path.split("/").slice(0, -1)), {
        recursive: true,
      });
      writeFileSync(join(parent, ...path.split("/")), text);
    }
    writeFileSync(join(parent, "files-2026-11-27-2100"), "a file");
    const { printed } = await backedUp(SEED, {}, { parent });
    expect(printed.written).toContain(`[i] ${sweptLine(2)}`);
    expect(tree(parent)).toEqual(
      [
        "files-2026-11-27-2100",
        "files-2026-11-27-2210",
        "files-2026-11-27-2210/objects",
        "files-2026-11-27-2210/objects/notes.txt",
        "files-2026-11-27-2220",
        "files-2026-11-27-2220/objects",
        "files-2026-11-27-2220/objects/sub",
        "files-2026-11-27-2220/objects/sub/0000001.bin",
        "files-2026-11-27-2330",
        "files-2026-11-27-2330/notes.txt",
        "files-2026-11-28-0905.backup",
        "files-mine",
        "files-mine/objects",
        "files-mine/objects/0000001.bin",
      ].sort(),
    );
    expect(sweptLine(1)).toBe("נמצאה תיקייה גלויה מגיבוי שנקטע, והיא נמחקה.");
  });

  it("downloads nothing while a plain folder an earlier run left won't go, and names it", async () => {
    const parent = scratch();
    const left = join(parent, "files-2026-11-27-2200");
    mkdirSync(join(left, "objects"), { recursive: true });
    writeFileSync(join(left, "objects", "0000001.bin"), "a document");
    const storage = fakeStorage(SEED);
    const refusal = await backedUp(
      SEED,
      {},
      { parent, client: storage, remove: stuckOn("files-2026-11-27-2200") },
    ).catch((caught: unknown) => caught);
    expect(refusal).toBeInstanceOf(Refusal);
    expect(refusal).toMatchObject({ kind: "leftover", path: left });
    expect(storage.calls.map((call) => call.kind)).toEqual(["buckets"]);
    expect(tree(parent)).toEqual([
      "files-2026-11-27-2200",
      "files-2026-11-27-2200/objects",
      "files-2026-11-27-2200/objects/0000001.bin",
    ]);
  });

  it("stages the plain files apart from the folder named, which may be a synced one", async () => {
    const parent = scratch();
    const staging = scratch();
    const storage = fakeStorage(SEED);
    const during: { named: string[]; staged: string[] }[] = [];
    const watched = {
      ...storage,
      download: async (bucket: string, path: string) => {
        const bytes = await storage.download(bucket, path);
        if (bucket === "documents") {
          during.push({ named: tree(parent), staged: tree(staging) });
        }
        return bytes;
      },
    };
    await backedUp(SEED, {}, { parent, staging, client: watched });
    // Six files down before the last, all in the staging folder.
    expect(during).toEqual([
      {
        named: [],
        staged: expect.arrayContaining([
          "files-2026-11-28-0905/objects/0000006.bin",
        ]),
      },
    ]);
    expect(tree(parent)).toEqual(["files-2026-11-28-0905.backup"]);
    expect(tree(staging)).toEqual([]);
    // By default the system's temp folder, outside any checkout.
    expect(within(defaultStaging(), tmpdir())).toBe(true);
    expect(folderRefusal(defaultStaging())).toBeNull();
  });

  it("finds a file that a deletion elsewhere moved past a page while it listed", async () => {
    // Storage pages by offset: with 000 deleted between the first page and
    // the second, 100 moves back to the first page's end, and neither
    // brings it. The second listing does.
    const seed: Record<string, string> = {};
    for (let n = 0; n < 150; n += 1) {
      seed[`biz/list/${String(n).padStart(3, "0")}.jpg`] = `photo ${n}`;
    }
    const storage = fakeStorage({ "list-photos": seed });
    let deleted = false;
    const shifting = {
      ...storage,
      list: async (
        bucket: string,
        prefix: string,
        page: { limit: number; offset: number },
      ) => {
        if (!deleted && prefix === "biz/list" && page.offset === 100) {
          storage.store.get("list-photos")?.delete("biz/list/000.jpg");
          deleted = true;
        }
        return storage.list(bucket, prefix, page);
      },
    };
    const { result } = await backedUp({}, {}, { client: shifting });
    const { manifest } = await openBackup(result.file, PASSPHRASE);
    const paths = manifest.objects.map((item) => item.path);
    expect(paths).toContain("biz/list/100.jpg");
    expect(paths).toHaveLength(149);
    // Listed, then deleted before it came down, and not listed again: it was
    // deleted, not missed.
    expect(manifest.missing).toEqual([]);
    expect(result.missing).toBe(0);
  });

  it("never writes over a backup already there", async () => {
    const parent = scratch();
    writeFileSync(join(parent, "files-2026-11-28-0905.backup"), "kept");
    await expect(
      backup({
        client: fakeStorage(SEED),
        source: REF,
        parent,
        passphrase: PASSPHRASE,
        now: NOW,
        out: lines().out,
        kdf: FAST,
        staging: parent,
      }),
    ).rejects.toEqual(new Refusal("exists"));
    expect(
      readFileSync(join(parent, "files-2026-11-28-0905.backup"), "utf8"),
    ).toBe("kept");
    expect(tree(parent)).toEqual(["files-2026-11-28-0905.backup"]);
  });

  it("holds an empty file and an empty project as well", async () => {
    const { result } = await backedUp({ avatars: { "u/empty.jpg": "" } });
    const sizes: number[] = [];
    const { manifest } = await openBackup(result.file, PASSPHRASE, {
      onObject: (_, bytes) => {
        sizes.push(bytes.length);
      },
    });
    expect(manifest.objects.map((item) => [item.path, item.size])).toEqual([
      ["u/empty.jpg", 0],
    ]);
    expect(sizes).toEqual([0]);
    const none = await backedUp({});
    expect(none.result.files).toBe(0);
    expect(
      (await openBackup(none.result.file, PASSPHRASE)).manifest.objects,
    ).toEqual([]);
  });

  it("is named by the computer's own date and time", () => {
    // Israel's time here, two hours from UTC in November.
    expect(NOW.getTimezoneOffset()).toBe(-120);
    expect(stampOf(new Date(2027, 0, 3, 14, 30))).toBe("2027-01-03-1430");
    // 23:30 UTC on the month's last day is already the next month here.
    expect(stampOf(new Date(Date.UTC(2026, 10, 30, 23, 30)))).toBe(
      "2026-12-01-0130",
    );
  });
});

describe("the encrypted file", () => {
  it("starts with a small header: the cipher, scrypt's parameters, the salt, the IV and the tag", async () => {
    const { result } = await backedUp();
    const raw = readFileSync(result.file);
    const head = raw.subarray(0, HEADER_BYTES).toString("utf8");
    expect(head.endsWith("\n")).toBe(true);
    const header = JSON.parse(head.trim());
    expect(Object.keys(header).sort()).toEqual(
      [
        "check",
        "cipher",
        "format",
        "iv",
        "kdf",
        "salt",
        "tag",
        "version",
      ].sort(),
    );
    expect(header).toMatchObject({
      format: "conceptapp-files-backup",
      version: 1,
      cipher: "aes-256-gcm",
      kdf: { name: "scrypt", ...FAST },
    });
    expect(Buffer.from(header.salt, "base64")).toHaveLength(16);
    expect(Buffer.from(header.iv, "base64")).toHaveLength(12);
    expect(Buffer.from(header.tag, "base64")).toHaveLength(16);
    // Nothing about the project or its files is in the clear.
    expect(head).not.toContain(REF);
  });

  it("uses scrypt at 2^17, 8, 1 by default, and opens with it", async () => {
    expect(KDF).toEqual({ N: 2 ** 17, r: 8, p: 1 });
    const folder = scratch();
    const file = join(folder, "default.backup");
    const manifest = {
      format: MANIFEST_FORMAT,
      version: 1,
      createdAt: NOW.toISOString(),
      source: "local",
      buckets: [],
      objects: [],
      missing: [],
    };
    await writeBackup(file, manifest, async () => new Uint8Array(), PASSPHRASE);
    const header = JSON.parse(
      readFileSync(file).subarray(0, HEADER_BYTES).toString("utf8"),
    );
    expect(header.kdf).toEqual({ name: "scrypt", N: 2 ** 17, r: 8, p: 1 });
    expect((await openBackup(file, PASSPHRASE)).manifest).toEqual(manifest);
  });

  it("gets a new salt and IV every time", async () => {
    const one = await backedUp();
    const two = await backedUp();
    const head = (file: string) =>
      JSON.parse(readFileSync(file).subarray(0, HEADER_BYTES).toString("utf8"));
    expect(head(one.result.file).salt).not.toBe(head(two.result.file).salt);
    expect(head(one.result.file).iv).not.toBe(head(two.result.file).iv);
  });

  it("doesn't open with the wrong passphrase", async () => {
    const { result } = await backedUp();
    const seen: string[] = [];
    await expect(
      openBackup(result.file, "correct horse battery stapler", {
        onObject: (item) => {
          seen.push(item.path);
        },
      }),
    ).rejects.toEqual(new BackupError("passphrase"));
    expect(seen).toEqual([]);
  });

  /** A copy of the backup with `change` applied to its bytes. */
  async function changed(change: (bytes: Buffer) => Buffer) {
    const { parent, result } = await backedUp();
    const bad = join(parent, "changed.backup");
    writeFileSync(bad, change(Buffer.from(readFileSync(result.file))));
    return bad;
  }

  it("fails when one byte of what it holds changed", async () => {
    for (const at of [HEADER_BYTES + 2, HEADER_BYTES + 200, -1]) {
      const bad = await changed((bytes) => {
        const index = at < 0 ? bytes.length + at : at;
        bytes[index] = (bytes[index] ?? 0) ^ 0x01;
        return bytes;
      });
      await expect(openBackup(bad, PASSPHRASE), String(at)).rejects.toEqual(
        new BackupError("damaged"),
      );
    }
  });

  it("fails when the tag in its header changed, or it was cut short or added to", async () => {
    const tag = await changed((bytes) => {
      const header = JSON.parse(
        bytes.subarray(0, HEADER_BYTES).toString("utf8"),
      );
      const flipped = Buffer.from(header.tag, "base64");
      flipped[0] = (flipped[0] ?? 0) ^ 0x01;
      const text = JSON.stringify({
        ...header,
        tag: flipped.toString("base64"),
      });
      const slot = Buffer.alloc(HEADER_BYTES, 0x20);
      slot.write(text);
      slot[HEADER_BYTES - 1] = 0x0a;
      slot.copy(bytes);
      return bytes;
    });
    await expect(openBackup(tag, PASSPHRASE)).rejects.toEqual(
      new BackupError("damaged"),
    );
    const short = await changed((bytes) =>
      bytes.subarray(0, bytes.length - 20),
    );
    await expect(openBackup(short, PASSPHRASE)).rejects.toEqual(
      new BackupError("damaged"),
    );
    const longer = await changed((bytes) =>
      Buffer.concat([bytes, Buffer.from("x")]),
    );
    await expect(openBackup(longer, PASSPHRASE)).rejects.toEqual(
      new BackupError("damaged"),
    );
  });

  it("fails when its header's parameters changed, or it is no backup at all", async () => {
    const salt = await changed((bytes) => {
      const header = JSON.parse(
        bytes.subarray(0, HEADER_BYTES).toString("utf8"),
      );
      const other = Buffer.from(header.salt, "base64");
      other[0] = (other[0] ?? 0) ^ 0x01;
      const slot = Buffer.alloc(HEADER_BYTES, 0x20);
      slot.write(JSON.stringify({ ...header, salt: other.toString("base64") }));
      slot.copy(bytes);
      return bytes;
    });
    await expect(openBackup(salt, PASSPHRASE)).rejects.toEqual(
      new BackupError("passphrase"),
    );
    // scrypt asked for too much, or too little, or not by its rules.
    for (const kdf of [
      { N: 2 ** 22 },
      { N: 2 ** 10 },
      { N: 3 * 2 ** 14 },
      { p: 5 },
      { r: 16 },
    ]) {
      const odd = await changed((bytes) => {
        const header = JSON.parse(
          bytes.subarray(0, HEADER_BYTES).toString("utf8"),
        );
        const slot = Buffer.alloc(HEADER_BYTES, 0x20);
        slot.write(
          JSON.stringify({ ...header, kdf: { ...header.kdf, ...kdf } }),
        );
        slot.copy(bytes);
        return bytes;
      });
      await expect(
        openBackup(odd, PASSPHRASE),
        JSON.stringify(kdf),
      ).rejects.toEqual(new BackupError("format"));
    }
    const folder = scratch();
    const text = join(folder, "notes.txt");
    writeFileSync(text, "just some notes ".repeat(100));
    await expect(openBackup(text, PASSPHRASE)).rejects.toEqual(
      new BackupError("format"),
    );
    const tiny = join(folder, "tiny.backup");
    writeFileSync(tiny, "{}");
    await expect(openBackup(tiny, PASSPHRASE)).rejects.toEqual(
      new BackupError("format"),
    );
  });

  it("says when a file inside doesn't match its SHA-256, and hands on none from there", async () => {
    const folder = scratch();
    const file = join(folder, "lying.backup");
    const bytes = [
      Buffer.from("first"),
      Buffer.from("second"),
      Buffer.from("third"),
    ];
    const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
    const objects = bytes.map((b, n) => ({
      bucket: "avatars",
      path: `p/${n}.jpg`,
      size: b.length,
      contentType: "image/jpeg",
      cacheControl: "max-age=3600",
      sha256: n === 1 ? sha(Buffer.from("other")) : sha(b),
    }));
    await writeBackup(
      file,
      {
        format: MANIFEST_FORMAT,
        version: 1,
        createdAt: NOW.toISOString(),
        source: REF,
        buckets: [],
        objects,
        missing: [],
      },
      async (index) => bytes[index] ?? new Uint8Array(),
      PASSPHRASE,
      { kdf: FAST },
    );
    const handed: string[] = [];
    await expect(
      openBackup(file, PASSPHRASE, {
        onObject: (item) => {
          handed.push(item.path);
        },
      }),
    ).rejects.toEqual(new BackupError("hash"));
    expect(handed).toEqual(["p/0.jpg"]);
  });

  it("refuses a manifest the backup never writes, even one its passphrase opens", async () => {
    // A restore writes each path into its bucket, and the address resolves
    // `..`: only the four buckets and clean paths go back.
    const folder = scratch();
    const good = {
      bucket: "avatars",
      path: "u/a.jpg",
      size: 1,
      contentType: "image/jpeg",
      cacheControl: "max-age=3600",
      sha256: createHash("sha256").update("a").digest("hex"),
    };
    const written = async (
      name: string,
      objects: (typeof good)[],
      source = REF,
    ) => {
      const file = join(folder, `${name}.backup`);
      await writeBackup(
        file,
        {
          format: MANIFEST_FORMAT,
          version: 1,
          createdAt: NOW.toISOString(),
          source,
          buckets: [],
          objects,
          missing: [],
        },
        async () => Buffer.from("a"),
        PASSPHRASE,
        { kdf: FAST },
      );
      return file;
    };
    // The same, well formed, opens.
    await expect(
      openBackup(await written("good", [good]), PASSPHRASE),
    ).resolves.toMatchObject({ manifest: { objects: [good] } });
    const bad: [string, (typeof good)[], string?][] = [
      ["bucket", [{ ...good, bucket: "secrets" }]],
      ["dot-dot", [{ ...good, path: "../documents/x.pdf" }]],
      ["empty-segment", [{ ...good, path: "u//a.jpg" }]],
      ["from-root", [{ ...good, path: "/u/a.jpg" }]],
      ["control", [{ ...good, path: "u/a\u0007.jpg" }]],
      ["twice", [good, good]],
      ["too-big", [{ ...good, size: MAX_OBJECT_BYTES + 1 }]],
      ["sha", [{ ...good, sha256: "not-a-sha-256" }]],
      ["source", [good], "Not-A-Ref"],
    ];
    for (const [name, objects, source] of bad) {
      const handed: string[] = [];
      await expect(
        openBackup(await written(name, objects, source), PASSPHRASE, {
          onObject: (item) => {
            handed.push(item.path);
          },
        }),
        name,
      ).rejects.toEqual(new BackupError("damaged"));
      expect(handed, name).toEqual([]);
    }
  });

  it("opens with its passphrase however its letters were composed", async () => {
    // The same é typed as one letter, or as e and its accent.
    const composed = "café crème brûlée";
    const decomposed = composed.normalize("NFD");
    expect(decomposed).not.toBe(composed);
    const file = join(scratch(), "composed.backup");
    const manifest = {
      format: MANIFEST_FORMAT,
      version: 1,
      createdAt: NOW.toISOString(),
      source: "local",
      buckets: [],
      objects: [],
      missing: [],
    };
    await writeBackup(file, manifest, async () => new Uint8Array(), composed, {
      kdf: FAST,
    });
    expect((await openBackup(file, decomposed)).manifest).toEqual(manifest);
  });
});

describe("the hidden question", () => {
  const SECRET_LIKE = "sb_secret_abcdefghijkl";

  /** A terminal's stand-in: what is typed comes as data, nothing is echoed. */
  function terminal(isTTY = true) {
    const listeners = new Set<(chunk: string) => void>();
    const written: string[] = [];
    const modes: boolean[] = [];
    return {
      written,
      modes,
      type: (text: string) => {
        for (const listener of listeners) listener(text);
      },
      io: {
        input: {
          isTTY,
          setRawMode: (on: boolean) => modes.push(on),
          setEncoding: () => {},
          resume: () => {},
          pause: () => {},
          on: (_: string, listener: (chunk: string) => void) =>
            listeners.add(listener),
          off: (_: string, listener: (chunk: string) => void) =>
            listeners.delete(listener),
        },
        output: { write: (text: string) => written.push(text) },
      },
    };
  }

  it("shows nothing of what is typed, and takes backspace", async () => {
    const term = terminal();
    const asked = askHidden("סיסמה: ", term.io);
    term.type("sb_secret_x");
    term.type("y\u007fz\bZ");
    term.type("\r");
    expect(await asked).toBe("sb_secret_xZ");
    expect(term.written).toEqual(["סיסמה: ", "\n"]);
    expect(term.modes).toEqual([true, false]);
  });

  it("adds nothing for an arrow, Home, End, Delete or Alt with a key, which show nothing either", async () => {
    // What a terminal sends for each key: Windows' too (Left ESC[D, Home
    // ESC[1~, End ESC[4~, Delete ESC[3~, Alt and x ESC x).
    const keys: [string[], string][] = [
      [["secretpass12", "\u001b[D", "\u001b[3~", "\r"], "secretpass12"],
      [["abc\u001b[H\u001b[Fdef\u001b[1~\u001b[4~\u001bOC\r"], "abcdef"],
      [["sb_secret_abcdefghijkl", "\u001b[4~", "\u001b[C", "\r"], SECRET_LIKE],
      [["ab\u001bxc\r"], "abc"],
      // The Esc key alone, then the paste.
      [["\u001b", "pasted-secret\r"], "pasted-secret"],
      // A key's sequence cut between two chunks.
      [["xy\u001b[", "4~", "z\r"], "xyz"],
    ];
    for (const [chunks, secret] of keys) {
      const term = terminal();
      const asked = askHidden("סיסמה: ", term.io);
      for (const chunk of chunks) term.type(chunk);
      expect(await asked, JSON.stringify(chunks)).toBe(secret);
      expect(term.written).toEqual(["סיסמה: ", "\n"]);
    }
    expect(keyKind(SECRET_LIKE)).toBe("secret");
  });

  it("stops on Ctrl+C, and needs a terminal", async () => {
    const term = terminal();
    const asked = askHidden("סיסמה: ", term.io);
    term.type("half\u0003");
    await expect(asked).rejects.toBeInstanceOf(Cancelled);
    expect(term.modes).toEqual([true, false]);
    await expect(
      askHidden("סיסמה: ", terminal(false).io),
    ).rejects.toBeInstanceOf(NotATerminal);
  });
});

describe("the command", () => {
  const ADDRESS = `https://${REF}.supabase.co`;

  async function run(
    args: string[],
    given: string[],
    {
      env = {},
      storage = fakeStorage(SEED),
      parent = scratch(),
      staging = parent,
      remove,
      work = nothingYet(),
    }: {
      env?: Record<string, string>;
      storage?: ReturnType<typeof fakeStorage>;
      parent?: string;
      staging?: string;
      remove?: ReturnType<typeof stuckOn>;
      work?: ReturnType<typeof nothingYet>;
    } = {},
  ) {
    const printed = lines();
    // One queue, in the order asked; `shown` records what was asked visibly.
    const typed = answers(...given);
    const shown: string[] = [];
    const made: { origin: string; key: string }[] = [];
    const code = await main(args, {
      env,
      out: printed.out,
      ask: (question: string) => {
        shown.push(question);
        return typed.ask(question);
      },
      askSecret: typed.ask,
      client: (origin: string, key: string) => {
        made.push({ origin, key });
        return storage;
      },
      now: () => NOW,
      kdf: FAST,
      sleep: async () => {},
      parent,
      staging,
      remove,
      work,
    });
    return { code, printed, typed, shown, made, parent, storage, work };
  }

  it("asks the address shown and the rest hidden, backs up, and prints counts and the ref but never the key", async () => {
    const { code, printed, typed, shown, made, parent } = await run(
      [],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
    );
    expect(code).toBe(0);
    expect(typed.asked).toHaveLength(4);
    // The address alone is shown as it is typed: it is no secret.
    expect(shown).toEqual([typed.asked[0]]);
    expect(made).toEqual([{ origin: ADDRESS, key: SECRET }]);
    expect(tree(parent)).toEqual(["files-2026-11-28-0905.backup"]);
    const text = printed.text();
    expect(text).toContain("[v] documents: קובץ אחד (19 B)");
    expect(text).toContain(
      `הגיבוי: ${join(parent, "files-2026-11-28-0905.backup")}`,
    );
    // The ref, before anything is downloaded and again in the summary, so a
    // backup of the wrong project is seen.
    const ref = `[i] הפרויקט: ${REF}`;
    expect(printed.written.filter((line) => line === ref)).toHaveLength(2);
    expect(printed.written.indexOf(ref)).toBeLessThan(
      printed.written.indexOf("[v] avatars: 2 קבצים (20 B)"),
    );
    expect(text).toContain("[v] התיקייה הגלויה נמחקה");
    expect(printed.written.at(-1)).toBe("הכול תקין.");
    for (const secret of [SECRET, ADDRESS, PASSPHRASE, ...SEED_PATHS]) {
      expect(text).not.toContain(secret);
    }
  });

  it("writes only the encrypted file to the folder named, the plain files in the system's temp folder", async () => {
    // A staging folder given: the plain files there, never in the folder
    // named, which may be a synced one.
    const parent = scratch();
    const staging = scratch();
    const named: string[][] = [];
    const storage = fakeStorage(SEED);
    const watched = {
      ...storage,
      download: async (bucket: string, path: string) => {
        named.push(tree(parent));
        return storage.download(bucket, path);
      },
    };
    const told = await run([], [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE], {
      storage: watched as ReturnType<typeof fakeStorage>,
      parent,
      staging,
    });
    expect(told.code).toBe(0);
    expect(named).toHaveLength(SEED_PATHS.length);
    expect(named.every((files) => files.length === 0)).toBe(true);
    expect(tree(parent)).toEqual(["files-2026-11-28-0905.backup"]);
    expect(tree(staging)).toEqual([]);

    // None given: conceptapp-backup-work in the system's temp folder, here a
    // scratch folder in its place (os.tmpdir reads these each time).
    const temp = scratch();
    const folder = scratch();
    const during: { named: string[]; temp: string[] }[] = [];
    const other = fakeStorage(SEED);
    const watching = {
      ...other,
      download: async (bucket: string, path: string) => {
        during.push({ named: tree(folder), temp: tree(temp) });
        return other.download(bucket, path);
      },
    };
    const names = ["TMPDIR", "TMP", "TEMP"] as const;
    const saved = names.map((name) => process.env[name]);
    const typed = answers(ADDRESS, SECRET, PASSPHRASE, PASSPHRASE);
    let code: number;
    try {
      for (const name of names) process.env[name] = temp;
      code = await main([folder], {
        env: {},
        out: lines().out,
        ask: typed.ask,
        askSecret: typed.ask,
        client: () => watching,
        now: () => NOW,
        kdf: FAST,
        sleep: async () => {},
        work: nothingYet(),
      });
    } finally {
      names.forEach((name, at) => {
        const value = saved[at];
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      });
    }
    expect(code).toBe(0);
    expect(during.every(({ named }) => named.length === 0)).toBe(true);
    expect(during.at(-1)?.temp).toContain(
      "conceptapp-backup-work/files-2026-11-28-0905/objects/0000006.bin",
    );
    expect(tree(folder)).toEqual(["files-2026-11-28-0905.backup"]);
    expect(tree(temp)).toEqual(["conceptapp-backup-work"]);
  });

  it("says הכול תקין when a file was deleted in the app during the run, or the folder was held a moment", async () => {
    const storage = fakeStorage(SEED);
    const deleting = {
      ...storage,
      download: async (bucket: string, path: string) => {
        if (path === "biz-1/chat-1/msg-1/thumb.webp") {
          storage.store.get(bucket)?.delete(path);
        }
        return storage.download(bucket, path);
      },
    };
    const { code, printed, parent } = await run(
      [],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
      {
        storage: deleting as ReturnType<typeof fakeStorage>,
        remove: heldForAMoment,
      },
    );
    expect(code).toBe(0);
    expect(printed.written).toContain("[v] chat-files: 2 קבצים (22 B)");
    expect(printed.text()).not.toContain("לא ירד");
    expect(printed.written.at(-1)).toBe("הכול תקין.");
    expect(tree(parent)).toEqual(["files-2026-11-28-0905.backup"]);
  });

  it("names the connection when it went mid-run, and saves nothing", async () => {
    const storage = fakeStorage(SEED);
    let downloads = 0;
    const dropping = {
      ...storage,
      download: async (bucket: string, path: string) => {
        downloads += 1;
        if (downloads > 1) {
          throw new TypeError("fetch failed", {
            cause: Object.assign(new Error("read ECONNRESET"), {
              code: "ECONNRESET",
              syscall: "read",
            }),
          });
        }
        return storage.download(bucket, path);
      },
    };
    const { code, printed, parent } = await run(
      [],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
      { storage: dropping as ReturnType<typeof fakeStorage> },
    );
    expect(code).toBe(1);
    expect(downloads).toBe(1 + FAILED_IN_A_ROW * TRIES);
    expect(printed.written.at(-1)).toBe(
      "אין תשובה מהפרויקט (ECONNRESET). שום גיבוי לא נשמר, ולא נשאר במחשב אף קובץ גלוי.",
    );
    expect(tree(parent)).toEqual([]);
  });

  it("keeps the checked backup when the plain folder won't go, says where it is, and ends with 1", async () => {
    const { code, printed, work, parent } = await run(
      [],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
      { remove: stuckOn("files-2026-11-28-0905") },
    );
    const plain = join(parent, "files-2026-11-28-0905");
    expect(code).toBe(1);
    expect(work.plain).toBe(plain);
    const text = printed.text();
    expect(text).toContain("[v] הקובץ המוצפן נפתח שוב ונבדק");
    expect(printed.written).toContain(plainLeftLine(plain));
    expect(text).not.toContain("התיקייה הגלויה נמחקה");
    expect(text).not.toContain("הכול תקין");
    expect(tree(parent)).toContain("files-2026-11-28-0905.backup");
  });

  it("says no backup was saved, and where the plain folder is, when it stops and the folder won't go", async () => {
    const storage = fakeStorage(SEED);
    const failing = {
      ...storage,
      list: async (
        bucket: string,
        prefix: string,
        page: { limit: number; offset: number },
      ) => {
        if (bucket === "documents") throw new StorageError(503);
        return storage.list(bucket, prefix, page);
      },
    };
    const { code, printed, parent } = await run(
      [],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
      {
        storage: failing as ReturnType<typeof fakeStorage>,
        remove: stuckOn("files-2026-11-28-0905"),
      },
    );
    expect(code).toBe(1);
    expect(printed.written).toContain("Storage ענה 503. שום גיבוי לא נשמר.");
    expect(printed.written).toContain(
      plainLeftLine(join(parent, "files-2026-11-28-0905")),
    );
    expect(printed.text()).not.toContain("לא נשאר במחשב אף קובץ גלוי");
    // The same failure with the folder gone says so.
    const gone = await run([], [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE], {
      storage: failing as ReturnType<typeof fakeStorage>,
    });
    expect(gone.printed.written).toContain(
      "Storage ענה 503. שום גיבוי לא נשמר, ולא נשאר במחשב אף קובץ גלוי.",
    );
    expect(tree(gone.parent)).toEqual([]);
  });

  it("names a plain folder an earlier run left that won't go, and downloads nothing", async () => {
    const parent = scratch();
    const left = join(parent, "files-2026-11-27-2200");
    mkdirSync(join(left, "objects"), { recursive: true });
    const { code, printed, storage } = await run(
      [],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
      { parent, remove: stuckOn("files-2026-11-27-2200") },
    );
    expect(code).toBe(2);
    expect(printed.written.at(-1)).toBe(leftoverLine(left));
    expect(storage.calls.map((call) => call.kind)).toEqual(["buckets"]);
  });

  it("says the disk, not the project, when the folder can't be written", async () => {
    const outside = scratch();
    const notAFolder = join(outside, "a-file");
    writeFileSync(notAFolder, "not a folder");
    const { code, printed } = await run(
      [notAFolder],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
      { staging: scratch() },
    );
    expect(code).toBe(1);
    expect(printed.text()).toContain("הבעיה במחשב שלך ולא בפרויקט");
    expect(printed.text()).not.toContain("אין תשובה מהפרויקט");
  });

  it("takes the address and the key from the session, and says so", async () => {
    const { code, printed, typed } = await run([], [PASSPHRASE, PASSPHRASE], {
      env: { NEXT_PUBLIC_SUPABASE_URL: ADDRESS, SUPABASE_SECRET_KEY: SECRET },
    });
    expect(code).toBe(0);
    expect(typed.asked).toHaveLength(2);
    expect(printed.text()).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(printed.text()).not.toContain(SECRET);
  });

  it("never runs in CI or GitHub Actions", async () => {
    const settings: Record<string, string>[] = [
      { CI: "true" },
      { GITHUB_ACTIONS: "true" },
    ];
    for (const env of settings) {
      const { code, printed, typed, storage } = await run([], [], { env });
      expect(code).toBe(2);
      expect(printed.written).toEqual([CI_REFUSAL]);
      expect(typed.asked).toEqual([]);
      expect(storage.calls).toEqual([]);
    }
  });

  it("refuses a folder inside the repo before it asks anything", async () => {
    for (const folder of [
      join(REPO_ROOT, "backups"),
      [REPO_ROOT, "docs", "..", "x"].join(sep),
    ]) {
      const { code, typed, storage } = await run([folder], []);
      expect(code).toBe(2);
      expect(typed.asked).toEqual([]);
      expect(storage.calls).toEqual([]);
    }
  });

  it("refuses a wrong address, the publishable key, a short passphrase and two that differ, downloading nothing", async () => {
    for (const given of [
      ["https://www.conceptapp.co.il"],
      [ADDRESS, "sb_publishable_abcdefghijkl"],
      [ADDRESS, SECRET, "short"],
      [ADDRESS, SECRET, PASSPHRASE, `${PASSPHRASE}!`],
    ]) {
      const { code, storage, parent } = await run([], given);
      expect(code, given.join(" ")).toBe(2);
      expect(storage.calls).toEqual([]);
      expect(tree(parent)).toEqual([]);
    }
  });

  it("ends with 1, and says how many, when files didn't come", async () => {
    const storage = fakeStorage(SEED, {
      downloadFails: { "documents/biz-1/person-1/sick-note.pdf": 404 },
    });
    const { code, printed } = await run(
      [],
      [ADDRESS, SECRET, PASSPHRASE, PASSPHRASE],
      { storage },
    );
    expect(code).toBe(1);
    expect(printed.text()).toContain("[x] קובץ אחד לא ירד.");
    expect(printed.text()).not.toContain("sick-note");
  });

  it("takes no flags and one folder at most", async () => {
    for (const args of [["--to", "x"], ["a", "b"], ["-h"]]) {
      const { code, typed } = await run(args, []);
      expect(code).toBe(2);
      expect(typed.asked).toEqual([]);
    }
  });

  it("says it needs a terminal when there is none", async () => {
    const printed = lines();
    const none = async () => {
      throw new NotATerminal();
    };
    const code = await main([], {
      env: {},
      out: printed.out,
      ask: none,
      askSecret: none,
      parent: scratch(),
    });
    expect(code).toBe(2);
    expect(printed.written.at(-1)).toBe(NO_TERMINAL);
  });
});

describe("stopping half way", () => {
  /** A plain folder with a file, and a half-written backup beside it. */
  function halfDone() {
    const folder = scratch();
    const work = {
      plain: join(folder, "files-2026-11-28-0905") as string | null,
      partial: join(folder, "files-2026-11-28-0905.backup") as string | null,
    };
    mkdirSync(join(folder, "files-2026-11-28-0905", "objects"), {
      recursive: true,
    });
    writeFileSync(
      join(folder, "files-2026-11-28-0905", "objects", "0000001.bin"),
      "a document",
    );
    writeFileSync(join(folder, "files-2026-11-28-0905.backup"), "half");
    return { folder, work };
  }

  function processOf(platform: string) {
    const listeners = new Map<string, () => void>();
    const exits: number[] = [];
    return {
      listeners,
      exits,
      proc: {
        platform,
        once: (signal: string, listener: () => void) =>
          listeners.set(signal, listener),
        exit: (code: number) => exits.push(code),
        exitCode: undefined as number | string | null | undefined,
      },
    };
  }

  it("deletes with retries, as when Windows holds a file only for a moment", () => {
    const { folder, work } = halfDone();
    const { listeners, proc } = processOf("win32");
    const said: string[] = [];
    cleanUpOnStop(work, {
      proc,
      error: (text) => said.push(text),
      removeSync: ((path: string, options: RemoveOptions) => {
        if (!(options.maxRetries > 0)) throw busy();
        rmSync(path, options);
      }) as typeof rmSync,
    });
    listeners.get("SIGHUP")?.();
    expect(tree(folder)).toEqual([]);
    expect(said).toEqual([CANCELLED]);
  });

  it("is wired to the command's own work when it runs as a command", async () => {
    // The window closed while the command ran: what it named is deleted.
    const one = halfDone();
    const first = processOf("win32");
    const said: string[] = [];
    await cli(["D:\\x"], {
      proc: first.proc,
      error: (text) => said.push(text),
      run: async (args, { work }) => {
        expect(args).toEqual(["D:\\x"]);
        Object.assign(work, one.work);
        first.listeners.get("SIGHUP")?.();
        return 0;
      },
    });
    expect(tree(one.folder)).toEqual([]);
    expect(said).toEqual([CANCELLED]);
    expect(first.exits).toEqual([1]);
    // The command threw: what it named is deleted, and it ends with 1.
    const two = halfDone();
    const second = processOf("linux");
    const told: string[] = [];
    await cli([], {
      proc: second.proc,
      error: (text) => told.push(text),
      run: async (_args, { work }) => {
        Object.assign(work, two.work);
        throw new Error("unexpected");
      },
    });
    expect(tree(two.folder)).toEqual([]);
    expect(told).toEqual([STOPPED]);
    expect(second.proc.exitCode).toBe(1);
    // And its code, when it ends.
    const third = processOf("win32");
    await cli([], { proc: third.proc, run: async () => 2 });
    expect(third.proc.exitCode).toBe(2);
  });

  it("deletes both on Ctrl+C, a closed window, Ctrl+Break or a kill, and says so", () => {
    for (const [platform, signals] of [
      ["win32", ["SIGINT", "SIGHUP", "SIGBREAK", "SIGTERM"]],
      ["linux", ["SIGINT", "SIGHUP", "SIGTERM"]],
    ] as const) {
      const { folder, work } = halfDone();
      const { listeners, exits, proc } = processOf(platform);
      const said: string[] = [];
      cleanUpOnStop(work, { proc, error: (text) => said.push(text) });
      expect([...listeners.keys()], platform).toEqual(signals);
      // Windows sends SIGHUP when the window is closed.
      listeners.get("SIGHUP")?.();
      expect(tree(folder), platform).toEqual([]);
      expect(work).toEqual({ plain: null, partial: null });
      expect(said).toEqual([CANCELLED]);
      expect(exits).toEqual([1]);
      // A second signal does nothing more.
      listeners.get("SIGINT")?.();
      expect(exits).toEqual([1]);
    }
  });

  it("says where the plain folder is when it can't be deleted", () => {
    const { work } = halfDone();
    const plain = work.plain ?? "";
    const { listeners, exits, proc } = processOf("win32");
    const said: string[] = [];
    cleanUpOnStop(work, {
      proc,
      error: (text) => said.push(text),
      removeSync: ((path: string, options: { recursive?: boolean }) => {
        if (path === plain) {
          throw Object.assign(new Error("busy"), { code: "EBUSY" });
        }
        rmSync(path, options);
      }) as typeof rmSync,
    });
    listeners.get("SIGINT")?.();
    expect(work).toEqual({ plain, partial: null });
    expect(said).toEqual(["הופסק. שום גיבוי לא נשמר.", plainLeftLine(plain)]);
    expect(exits).toEqual([130]);
  });
});

describe("what it says went wrong", () => {
  it("says the disk, not the project, for a file-system error", () => {
    const disk = (code: string, syscall = "write") =>
      Object.assign(new Error(code), { code, syscall });
    expect(storageWords(disk("ENOSPC"))).toBe(
      "הבעיה במחשב שלך ולא בפרויקט: אין מספיק מקום בדיסק (ENOSPC).",
    );
    for (const code of ["EACCES", "EPERM", "EEXIST", "EBUSY", "ENOTDIR"]) {
      expect(storageWords(disk(code, "open")), code).toBe(
        `הבעיה במחשב שלך ולא בפרויקט: אי אפשר לכתוב לתיקייה או לקרוא ממנה (${code}).`,
      );
    }
    // A network failure comes inside fetch's own error, as its cause.
    const network = (code: string) =>
      new TypeError("fetch failed", {
        cause: Object.assign(new Error(code), { code, syscall: "connect" }),
      });
    expect(storageWords(network("ECONNREFUSED"))).toBe("החיבור לפרויקט נדחה.");
    expect(storageWords(network("ECONNRESET"))).toBe(
      "אין תשובה מהפרויקט (ECONNRESET).",
    );
    expect(storageWords(new StorageError(401))).toContain("המפתח");
  });
});

describe("the script", () => {
  it("is plain Node 20: Node's own modules, no package, nothing newer", () => {
    const code = readFileSync(
      join(REPO_ROOT, "tooling/backup-files.mjs"),
      "utf8",
    )
      .split("\n")
      .filter((line) => !/^\s*(\/\/|\*|\/\*\*)/.test(line))
      .join("\n");
    const imports = [...code.matchAll(/^import\s[^;]*?\sfrom\s+"([^"]+)";/gm)];
    expect(imports.length).toBeGreaterThan(0);
    expect(imports).toHaveLength(code.match(/^import\s/gm)?.length ?? 0);
    // Only the modules it uses now, each there on Node 20.11: one more is
    // checked on Node 20.11 before it is added here.
    for (const [, from] of imports) {
      expect([
        "node:crypto",
        "node:fs",
        "node:fs/promises",
        "node:os",
        "node:path",
        "node:readline",
        "node:url",
        "node:util",
      ]).toContain(from);
    }
    expect(code).not.toMatch(/\brequire\(|\bimport\(/);
    // supabase-js can't make a client on Node 20 (its realtime part).
    expect(code).not.toContain("@supabase/");
    for (const newer of NEWER_THAN_NODE_20_11) {
      expect(code, newer).not.toContain(newer);
    }
  });

  it("runs as a command only as itself, whatever the case of the path typed where the disk ignores it", () => {
    const self = join(REPO_ROOT, "tooling", "backup-files.mjs");
    const url = pathToFileURL(self).href;
    expect(isEntry(self, url)).toBe(true);
    expect(isEntry(join(REPO_ROOT, "tooling", "restore-files.mjs"), url)).toBe(
      false,
    );
    expect(isEntry(join(REPO_ROOT, "tooling", "no-such-file.mjs"), url)).toBe(
      false,
    );
    expect(isEntry(undefined, url)).toBe(false);
    expect(isEntry("", url)).toBe(false);
    expect(isEntry(join(REPO_ROOT, "tooling", "Backup-Files.mjs"), url)).toBe(
      process.platform === "win32" || process.platform === "darwin",
    );
  });

  it("runs as a command: refused in CI, and with no terminal, before anything reaches a project", () => {
    const folder = scratch();
    const file = join(folder, "some.backup");
    writeFileSync(file, "never opened before the passphrase");
    // Neither the project's address nor its key from the shell: the first
    // question comes before any call, and there is no terminal for it.
    const quiet: NodeJS.ProcessEnv = { ...process.env };
    for (const name of [
      "CI",
      "GITHUB_ACTIONS",
      "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_SECRET_KEY",
    ]) {
      delete quiet[name];
    }
    const command = (script: string, args: string[], env: NodeJS.ProcessEnv) =>
      spawnSync(
        process.execPath,
        [join(REPO_ROOT, "tooling", script), ...args],
        {
          env,
          input: "",
          encoding: "utf8",
          timeout: 30_000,
        },
      );
    const scripts: [string, string[]][] = [
      ["backup-files.mjs", [folder]],
      ["restore-files.mjs", [file]],
    ];
    // Where the disk ignores the letters' case, as typed in another case.
    if (process.platform === "win32" || process.platform === "darwin") {
      scripts.push(["Backup-Files.mjs", [folder]]);
      scripts.push(["RESTORE-files.mjs", [file]]);
    }
    for (const [script, args] of scripts) {
      const ci = command(script, args, { ...quiet, CI: "1" });
      expect(ci.status, script).toBe(2);
      expect(ci.stderr.trim(), script).toBe(CI_REFUSAL);
      expect(ci.stdout, script).toBe("");
      const piped = command(script, args, quiet);
      expect(piped.status, script).toBe(2);
      expect(piped.stderr.trim(), script).toBe(NO_TERMINAL);
    }
    expect(tree(folder)).toEqual(["some.backup"]);
  }, 120_000);
});
