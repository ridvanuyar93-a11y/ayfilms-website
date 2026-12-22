const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nodemailer = require("nodemailer");
const { BEREICHE, PROGRAMM, tokenBauen, tokenLesen, lesen, vorbei } = require("../lib/ablauf");

// Erfundene Daten
const PAAR = { id: "0123456789abcdef0123456789abcdef", namen: "Mira & Çağla", datum: "2098-06-12" };
const ANTWORTEN = { brautOrt: "Teststraße 1, Teststadt", brautZeit: "09:30", programm: ["Zeybek", "Quatsch", "Einzug"], wuensche: "Oma <b>Ayşe</b>\nOnkel Can" };

test("Link: eigener wird gelesen, veränderter und fremder nicht", () => {
  const t = tokenBauen(PAAR, "geheim");
  assert.deepEqual(tokenLesen(t, "geheim"), PAAR);
  assert.equal(tokenLesen(t, "anderes"), null);
  assert.equal(tokenLesen(t.replace("0123", "1123"), "geheim"), null);
  for (const kaputt of ["", null, {}, "a.b.c", t.slice(0, -1), t + "x"]) assert.equal(tokenLesen(kaputt, "geheim"), null);
  assert.equal(tokenLesen(t, ""), null);
});

test("Angaben: nur Ausgefülltes, nur Bekanntes, ohne HTML", () => {
  assert.deepEqual(lesen(ANTWORTEN), [
    ["Vor der Feier", [["Vorbereitung Braut, Adresse", "Teststraße 1, Teststadt"], ["Vorbereitung Braut, Beginn", "09:30 Uhr"]]],
    ["Die Feier", [["Geplant", "Einzug, Zeybek"]]],
    ["Gut zu wissen", [["Gruppenfoto und Wünsche", "Oma b Ayşe /b / Onkel Can"]]]
  ]);
  assert.deepEqual(lesen({ brautZeit: "25:00", fremd: "x", programm: "Zeybek" }), []);
  assert.deepEqual(lesen(null), []);
});

test("Am Tag der Hochzeit geht der Fragebogen noch, danach nicht mehr", () => {
  assert.equal(vorbei("2098-06-12", "2098-06-12"), false);
  assert.equal(vorbei("2098-06-12", "2098-06-13"), true);
});

test("Seite und Prüfung kennen dieselben Felder", () => {
  const html = fs.readFileSync(path.join(__dirname, "../ablauf.html"), "utf8");
  const namen = [...new Set([...html.matchAll(/ name="(\w+)"/g)].map((m) => m[1]))].filter((n) => !["viewport", "robots"].includes(n));
  assert.deepEqual(namen, BEREICHE.flatMap(([, felder]) => felder.map(([feld]) => feld)));
  assert.deepEqual([...html.matchAll(/name="programm" value="([^"]+)"/g)].map((m) => m[1]), PROGRAMM);
});

async function submit(antworten, { env = "production", google = { ok: true }, mailFails = false, secret = "geheim", url = "https://example.com/exec", token } = {}) {
  const mails = [], calls = [];
  const old = { fetch: globalThis.fetch, transport: nodemailer.createTransport, error: console.error, env: { ...process.env } };
  Object.assign(process.env, { VERCEL_ENV: env, ABLAUF_URL: url, ABLAUF_SECRET: secret, GMAIL_USER: "kopie@example.com", GMAIL_APP_PASSWORD: "x" });
  console.error = () => {};
  globalThis.fetch = async (_, o) => {
    calls.push(JSON.parse(o.body));
    if (google === "timeout") throw new Error("timeout");
    return new Response(typeof google === "string" ? google : JSON.stringify(google));
  };
  nodemailer.createTransport = () => ({ sendMail: async (m) => { if (mailFails) throw new Error("Mail"); mails.push(m); } });
  const out = { mails, calls };
  const res = { setHeader() {}, status(c) { out.status = c; return this; }, json(j) { out.json = j; return this; } };
  try {
    await require("../api/ablauf")({ method: "POST", body: { token: token ?? tokenBauen(PAAR, secret || "test"), antworten } }, res);
  } finally {
    globalThis.fetch = old.fetch; nodemailer.createTransport = old.transport; console.error = old.error;
    process.env = old.env;
  }
  return out;
}

test("Absenden: Notion und eine E-Mail nur ans Büro", async () => {
  const r = await submit(ANTWORTEN);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.equal(r.calls[0].test, false);
  assert.ok(!JSON.stringify(r.calls[0]).includes("geheim"));
  assert.equal(r.mails.length, 1);
  assert.deepEqual(r.mails[0].to, ["info@ayfilms.de", "kopie@example.com"]);
  assert.equal(r.mails[0].subject, "Ablauf ist da – 12.06.2098 – Mira & Çağla");
  assert.match(r.mails[0].text, /Vorbereitung Braut, Beginn: 09:30 Uhr/);
});

test("Fremder Link, vorbei oder leer: nichts wird verschickt", async () => {
  for (const [status, opt, antworten] of [
    [403, { token: "x" }], [403, { token: tokenBauen(PAAR, "test") }], [403, { secret: "" }],
    [410, { token: tokenBauen({ ...PAAR, datum: "2020-01-01" }, "geheim") }], [400, {}, {}]
  ]) {
    const r = await submit(antworten || ANTWORTEN, opt);
    assert.equal(r.status, status);
    assert.ok(r.json.error);
    assert.equal(r.mails.length + r.calls.length, 0);
  }
});

test("Notion fällt aus: die E-Mail warnt, das Paar ist fertig", async () => {
  for (const google of [{ ok: false }, "<html>", "timeout"]) {
    const r = await submit(ANTWORTEN, { google });
    assert.equal(r.status, 200);
    assert.match(r.mails[0].subject, /^Notion prüfen: /);
  }
});

test("E-Mail fällt aus: nur ein Eintrag in Notion zählt als angekommen", async () => {
  assert.equal((await submit(ANTWORTEN, { mailFails: true })).status, 200);
  assert.equal((await submit(ANTWORTEN, { mailFails: true, google: "timeout" })).status, 500);
});

test("Testversion: [TEST], geht auch ohne Kennwort und ohne Google", async () => {
  const r = await submit(ANTWORTEN, { env: "preview", secret: "", url: "" });
  assert.equal(r.status, 200);
  assert.match(r.mails[0].subject, /^\[TEST\] Ablauf/);
  assert.equal(r.calls.length, 0);
  assert.equal((await submit(ANTWORTEN, { env: "preview", google: { ok: true, tested: true } })).calls[0].test, true);
});
