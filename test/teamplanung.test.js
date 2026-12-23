const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const handler = require("../api/teamplanung");

// Erfundene Daten
const TOKEN = "x".repeat(43);
const TAGE = [{ tag: "2098-03-13", auftraege: 3, stand: { can: "ja", fevzi: "", furkan: "" } }];

async function ruf(body, { google = { ok: true, tage: TAGE }, env = "production", method = "POST" } = {}) {
  const calls = [], alt = { fetch: globalThis.fetch, env: process.env.VERCEL_ENV, error: console.error };
  process.env.VERCEL_ENV = env;
  console.error = () => {};
  globalThis.fetch = async (_, o) => {
    calls.push(JSON.parse(o.body));
    if (google === "timeout") throw new Error("timeout");
    return new Response(typeof google === "string" ? google : JSON.stringify(google));
  };
  const res = { setHeader() {}, status(s) { this.code = s; return this; }, json(j) { this.body = j; return this; } };
  try { await handler({ method, body }, res); } finally {
    globalThis.fetch = alt.fetch; console.error = alt.error;
    if (alt.env === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = alt.env;
  }
  return { code: res.code, body: res.body, calls };
}

test("Lesen und Antworten werden weitergereicht, nur bekannte Felder", async () => {
  const a = await ruf({ token: TOKEN, aktion: "lesen", fremd: 1 });
  assert.deepEqual([a.code, a.body, a.calls], [200, { ok: true, tage: TAGE }, [{ art: "team", token: TOKEN, aktion: "lesen", test: false }]]);
  const b = await ruf({ token: TOKEN, aktion: "antwort", wer: "can", tag: "2098-03-13", wahl: "ja", art: "ablauf", test: false }, { env: "preview" });
  assert.deepEqual(b.calls, [{ art: "team", token: TOKEN, aktion: "antwort", wer: "can", tag: "2098-03-13", wahl: "ja", test: true }]);
});

test("Ridvans Link: Einteilen geht nur vollständig durch, chef kommt mit", async () => {
  const gut = { token: TOKEN, aktion: "einteilen", projekt: "0".repeat(8) + "-0000-0000-0000-" + "0".repeat(12), wer: "can", vorher: "", zusage: "" };
  const a = await ruf({ ...gut, fremd: 1 }, { google: { ok: true, chef: true, tage: TAGE } });
  assert.deepEqual([a.code, a.body, a.calls], [200, { ok: true, tage: TAGE, chef: true }, [{ art: "team", ...gut, test: false }]]);
  const b = await ruf({ ...gut, wer: "" }, { google: { ok: false, error: "anders", chef: true, tage: TAGE } });
  assert.equal(b.code, 409);
  assert.equal(b.body.chef, true);
  for (const x of [{ projekt: "../x" }, { projekt: undefined }, { wer: "<b>" }, { wer: undefined }, { vorher: undefined }, { zusage: "Egal" }]) assert.equal((await ruf({ ...gut, ...x })).calls.length, 0);
});

test("Ungültiges erreicht das Google-Skript nicht", async () => {
  const gut = { token: TOKEN, aktion: "antwort", wer: "can", tag: "2098-03-13", wahl: "ja" };
  for (const body of [null, "kaputt", {}, { token: "kurz" }, { ...gut, wahl: "x" }, { ...gut, wahl: undefined }, { ...gut, tag: "morgen" }, { ...gut, wer: "<b>" }, { ...gut, wer: undefined }]) {
    const a = await ruf(body);
    assert.equal(a.code, 403);
    assert.equal(a.calls.length, 0);
  }
  assert.equal((await ruf({}, { method: "GET" })).code, 405);
});

test("Fehler des Skripts werden verständlich, der neue Stand kommt mit", async () => {
  const fest = await ruf({ token: TOKEN }, { google: { ok: false, error: "eingeteilt", tage: TAGE } });
  assert.equal(fest.code, 409);
  assert.match(fest.body.error, /schon eingeteilt/);
  assert.deepEqual(fest.body.tage, TAGE);
  assert.equal((await ruf({ token: TOKEN }, { google: { ok: false, error: "Link ungültig" } })).code, 403);
  for (const google of ["timeout", "<html>", { ok: false, error: "Notion 500: geheim" }]) {
    const a = await ruf({ token: TOKEN }, { google });
    assert.equal(a.code, 502);
    assert(!/geheim/.test(a.body.error));
  }
});

test("Seite und Skript kennen dieselben IDs", () => {
  const lies = (n) => fs.readFileSync(path.join(__dirname, "..", n), "utf8");
  const html = lies("teamplanung.html");
  for (const [, id] of lies("js/teamplanung.js").matchAll(/el\("([\w]+)"\)/g)) assert(html.includes(`id="${id}"`), id);
});
