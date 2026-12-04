// Checks the new decisions page against the saved one.
// Usage: node verify.js <source.html> <new.html>
const fs = require("fs");
const assert = require("assert");
const [src, out] = process.argv.slice(2);

const a = fs.readFileSync(src, "utf8").split("\n");
const b = fs.readFileSync(out, "utf8").split("\n");
const dataOf = (lines) => {
  const i = lines.findIndex((l) => l.startsWith("const DATA = "));
  return { i, data: JSON.parse(lines[i].slice("const DATA = ".length, -1)) };
};
const A = dataOf(a);
const B = dataOf(b);

assert.strictEqual(a.length, b.length, "line count changed");
assert.strictEqual(A.i, B.i, "DATA moved");
const introIdx = a.findIndex((l) => l.trimStart().startsWith('<p id="intro">'));
for (let i = 0; i < a.length; i++) {
  if (i === A.i || i === introIdx) continue;
  assert.strictEqual(b[i], a[i], `line ${i + 1} changed`);
}
assert.notStrictEqual(b[introIdx], a[introIdx], "intro unchanged");

// Every old phase, untouched and in order, after the new ones.
const n = B.data.phases.length - A.data.phases.length;
assert.ok(n > 0, "nothing added");
assert.strictEqual(JSON.stringify(B.data.phases.slice(n)), JSON.stringify(A.data.phases), "old phases changed");
// The old JSON text survives byte for byte inside the new line.
const oldTail = a[A.i].slice('const DATA = {"phases":['.length);
assert.ok(b[B.i].endsWith(oldTail), "old DATA text not kept verbatim");

const fresh = B.data.phases.slice(0, n);
for (let i = 1; i < fresh.length; i++) assert.ok(fresh[i - 1].pr > fresh[i].pr, "new phases not newest first");
const oldPrs = new Set(A.data.phases.map((p) => p.pr));
for (const p of fresh) {
  assert.deepStrictEqual(Object.keys(p), ["key", "title", "pr", "items"], p.key + " fields");
  assert.ok(!oldPrs.has(p.pr), p.pr + " was already there");
  p.items.forEach((it, k) => {
    assert.deepStrictEqual(Object.keys(it), ["id", "q", "rec", "alt"], it.id + " fields");
    assert.strictEqual(it.id, `${p.key}-${k + 1}`);
    for (const f of ["q", "rec", "alt"]) {
      assert.ok(!/!/.test(it[f]), it.id + " has !");
      // "Next.js" is a product name, not a file.
      assert.ok(!/[a-z]+\.(ts|tsx|sql|md|json|js)\b|`|\/[a-z]+\//.test(it[f].replaceAll("Next.js", "")), it.id + " looks like a path or code: " + it[f]);
    }
  });
}

// Unique keys and ids across the whole page, including the DOM ids the page draws from them.
const keys = B.data.phases.map((p) => p.key);
assert.strictEqual(new Set(keys).size, keys.length, "duplicate phase key");
const ids = B.data.phases.flatMap((p) => p.items.map((i) => i.id));
assert.strictEqual(new Set(ids).size, ids.length, "duplicate item id");
const staticIds = [...b.join("\n").matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const domIds = [...staticIds, "empty-filter", ...ids.flatMap((id) => ["q-" + id, "note-" + id])];
assert.strictEqual(new Set(domIds).size, domIds.length, "duplicate DOM id");

console.log(JSON.stringify({
  bytes: fs.statSync(out).size,
  phasesBefore: A.data.phases.length,
  phasesAfter: B.data.phases.length,
  itemsBefore: A.data.phases.reduce((s, p) => s + p.items.length, 0),
  itemsAfter: B.data.phases.reduce((s, p) => s + p.items.length, 0),
  added: fresh.map((p) => `${p.pr} ${p.key} ${p.items.length}`),
  intro: b[introIdx].trim(),
}, null, 1));
