const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const handler = require("../api/aufgaben");

// Erfundene Daten
const TOKEN = "x".repeat(43), ID = "a".repeat(32);
const DATEN = { name: "Mirac", aufgaben: [{ id: ID, titel: "Teaser – Mira & Kaan" }], einsaetze: [] };

async function ruf(body, { google = { ok: true, ...DATEN }, env = "production", method = "POST" } = {}) {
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

test("Lesen und Status werden weitergereicht, nur bekannte Felder", async () => {
  const a = await ruf({ token: TOKEN, fremd: 1 }, { google: { ok: true, ...DATEN, intern: 1 } });
  assert.deepEqual([a.code, a.body, a.calls], [200, { ok: true, ...DATEN }, [{ art: "aufgaben", token: TOKEN, aktion: "lesen", test: false }]]);
  const b = await ruf({ token: TOKEN, aktion: "status", id: ID, wahl: "fertig", art: "team", test: false }, { env: "preview" });
  assert.deepEqual(b.calls, [{ art: "aufgaben", token: TOKEN, aktion: "status", id: ID, wahl: "fertig", test: true }]);
});

test("Ungültiges erreicht das Google-Skript nicht", async () => {
  const gut = { token: TOKEN, aktion: "status", id: ID, wahl: "dran" };
  for (const body of [null, "kaputt", {}, { token: "kurz" }, { ...gut, wahl: "Geliefert" }, { ...gut, id: "../x" }, { ...gut, id: undefined }]) {
    const a = await ruf(body);
    assert.equal(a.code, 403);
    assert.equal(a.calls.length, 0);
  }
  assert.equal((await ruf({}, { method: "GET" })).code, 405);
});

test("Fehler des Skripts werden verständlich, der neue Stand kommt mit", async () => {
  const weg = await ruf({ token: TOKEN }, { google: { ok: false, error: "weg", ...DATEN } });
  assert.equal(weg.code, 409);
  assert.deepEqual(weg.body.aufgaben, DATEN.aufgaben);
  assert.equal((await ruf({ token: TOKEN }, { google: { ok: false, error: "Link ungültig" } })).code, 403);
  for (const google of ["timeout", "<html>", { ok: true, tested: true }, { ok: false, error: "Notion 500: geheim" }]) {
    const a = await ruf({ token: TOKEN }, { google });
    assert.equal(a.code, 502);
    assert(!/geheim/.test(a.body.error));
  }
});

test("Seite und Skript kennen dieselben IDs", () => {
  const lies = (n) => fs.readFileSync(path.join(__dirname, "..", n), "utf8");
  const html = lies("aufgaben.html");
  for (const [, id] of lies("js/aufgaben.js").matchAll(/el\("([\w]+)"\)/g)) assert(html.includes(`id="${id}"`), id);
});
