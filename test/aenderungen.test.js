const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nodemailer = require("nodemailer");
const { linkLesen, istOffen, abgelaufen, WERKE, HOECHSTENS, wuenscheLesen } = require("../lib/aenderungen");

// Erfundene Daten
const LINK = `${"0123456789abcdef".repeat(2)}.${Buffer.from("Mira & Çağla|2020-06-12").toString("base64url")}.${"x".repeat(43)}`;
const mitFrist = (frist) => LINK.replace(/\.[^.]+\./, `.${Buffer.from(`Mira & Çağla|2020-06-12|${frist}`).toString("base64url")}.`);
const WUENSCHE = [{ werk: "Highlightfilm", stelle: "03:25", text: "Oma <b>Ayşe</b>\nlänger" }, { werk: "Fotogalerie", stelle: "", text: "Heller" }];

test("Link mit und ohne Frist, der letzte Tag zählt noch", () => {
  assert.equal(linkLesen(LINK).frist, "");
  assert.deepEqual(linkLesen(mitFrist("2098-01-20")), { id: "0123456789abcdef".repeat(2), namen: "Mira & Çağla", datum: "2020-06-12", frist: "2098-01-20" });
  for (const kaputt of ["", null, "a.b.c", mitFrist("2098-02-30"), mitFrist("x"), LINK + "x"]) assert.equal(linkLesen(kaputt), null);
  assert.deepEqual(["", "2027-01-20", "2027-01-19"].map((f) => abgelaufen(f, "2027-01-20")), [false, false, true]);
});

test("Frist: vorher ja, danach nichts verschickt", async () => {
  assert.equal((await submit({ token: mitFrist("2098-01-20") })).status, 200);
  const r = await submit({ token: mitFrist("2021-01-20") });
  assert.equal(r.status, 410);
  assert.equal(r.mails.length + r.calls.length, 0);
});

test("Wünsche: nur vollständige, nur Bekanntes, ohne HTML", () => {
  assert.deepEqual(wuenscheLesen([...WUENSCHE, { werk: "Quatsch", text: "x" }, { werk: "Fotogalerie", text: " " }, null]), [
    { werk: "Highlightfilm", stelle: "03:25", text: "Oma b Ayşe /b / länger" }, { werk: "Fotogalerie", stelle: "", text: "Heller" }]);
  for (const x of [null, "x", {}, []]) assert.deepEqual(wuenscheLesen(x), []);
  assert.equal(wuenscheLesen(Array(99).fill(WUENSCHE[1])).length, HOECHSTENS);
});

test("Seite und Prüfung kennen dieselbe Auswahl", () => {
  const js = fs.readFileSync(path.join(__dirname, "../js/aenderungen.js"), "utf8");
  assert.deepEqual(JSON.parse(/var WERKE = (\[.*?\]);/.exec(js)[1]), WERKE);
  assert.equal(Number(/var HOECHSTENS = (\d+)/.exec(js)[1]), HOECHSTENS);
});

async function submit({ wuensche = WUENSCHE, env = "production", google = { ok: true }, mailFails = false, token = LINK, mehr = {} } = {}) {
  const old = { fetch: globalThis.fetch, transport: nodemailer.createTransport, error: console.error, env: { ...process.env } };
  const out = { mails: [], calls: [] };
  Object.assign(process.env, { VERCEL_ENV: env, GMAIL_USER: "kopie@example.com", GMAIL_APP_PASSWORD: "x" });
  console.error = () => {};
  globalThis.fetch = async (_, o) => {
    out.calls.push(JSON.parse(o.body));
    if (google === "timeout") throw new Error("timeout");
    return new Response(JSON.stringify(google));
  };
  nodemailer.createTransport = () => ({ sendMail: async (m) => { if (mailFails) throw new Error("Mail"); out.mails.push(m); } });
  const res = { setHeader() {}, status(c) { out.status = c; return this; }, json(j) { out.json = j; return this; } };
  try {
    await require("../api/aenderungen")({ method: "POST", body: { token, wuensche, ...mehr } }, res);
  } finally {
    globalThis.fetch = old.fetch; nodemailer.createTransport = old.transport; console.error = old.error; process.env = old.env;
  }
  return out;
}

test("Absenden nach der Hochzeit: Notion und eine E-Mail nur ans Büro", async () => {
  const r = await submit();
  assert.equal(r.status, 200);
  assert.deepEqual([r.calls[0].art, r.calls[0].test, r.calls[0].wuensche.length], ["aenderung", false, 2]);
  assert.equal(r.mails.length, 1);
  assert.deepEqual(r.mails[0].to, ["info@ayfilms.de", "kopie@example.com"]);
  assert.equal(r.mails[0].subject, "Änderungswünsche – 12.06.2020 – Mira & Çağla");
  assert.match(r.mails[0].text, /Highlightfilm\n- 03:25: Oma/);
});

test("Allgemeiner Link: Namen und Datum kommen vom Kunden", async () => {
  const token = "offen." + "a".repeat(22);
  assert.deepEqual([token, token + "a", "offen.", LINK, null].map(istOffen), [true, false, false, false, false]);
  for (const mehr of [{}, { namen: "Mira" }, { namen: " ", datum: "2026-09-19" }, { namen: "Mira", datum: "2026-02-30" }]) {
    const r = await submit({ token, mehr });
    assert.deepEqual([r.status, r.calls.length, r.mails.length], [400, 0, 0]);
  }
  const r = await submit({ token, mehr: { namen: "Mira <b> & Kaan", datum: "2026-09-19" } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.calls[0].namen, r.calls[0].datum], ["Mira b & Kaan", "2026-09-19"]);
  assert.match(r.mails[0].text, /allgemeinen Link/);
  const fremd = await submit({ token, mehr: { namen: "Mira", datum: "2026-09-19" }, google: { ok: false, error: "Link ungültig" } });
  assert.deepEqual([fremd.status, fremd.mails.length], [403, 0]);
  assert.equal((await submit({ mehr: { namen: "Fremd", datum: "2026-01-01" } })).calls[0].namen, undefined);
});

test("Kaputter oder fremder Link, leer: keine E-Mail", async () => {
  for (const [status, opt] of [[403, { token: "x" }], [400, { wuensche: [] }], [403, { google: { ok: false, error: "Link ungültig" } }]]) {
    const r = await submit(opt);
    assert.equal(r.status, status);
    assert.equal(r.mails.length, 0);
  }
});

test("Ausfälle: E-Mail warnt; ohne E-Mail zählt nur Notion", async () => {
  for (const google of [{ ok: false }, "timeout"]) assert.match((await submit({ google })).mails[0].subject, /^Notion prüfen: /);
  assert.equal((await submit({ mailFails: true })).status, 200);
  assert.equal((await submit({ mailFails: true, google: "timeout" })).status, 500);
});

test("Testversion: [TEST], Google bekommt den Testhinweis", async () => {
  const r = await submit({ env: "preview", google: { ok: true, tested: true } });
  assert.match(r.mails[0].subject, /^\[TEST\] Änderungswünsche/);
  assert.equal(r.calls[0].test, true);
});
