const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nodemailer = require("nodemailer");
const { ERLAUBNIS, NOTEN, feedbackLesen } = require("../lib/feedback");
const { validate, calendarEvent } = require("../lib/booking");

// Erfundene Daten
const LINK = `${"0123456789abcdef".repeat(2)}.${Buffer.from("Mira & Çağla|2098-06-12").toString("base64url")}.${"x".repeat(43)}`;
const ANTWORTEN = { gesamt: "2", team: "5", film: "9", gefallen: "Das <b>Team</b>", besser: "Schneller\nantworten", zitat: true };
const seite = (n) => fs.readFileSync(path.join(__dirname, "..", n), "utf8");

test("Feedback: nur Noten von 1 bis 5, ohne Gesamtnote nichts", () => {
  assert.deepEqual(feedbackLesen(ANTWORTEN), { noten: { Gesamt: 2, Team: 5 }, gefallen: "Das b Team /b", besser: "Schneller / antworten", zitat: true });
  assert.equal(feedbackLesen({ gesamt: 5, zitat: "ja" }).zitat, false);
  for (const x of [null, "x", {}, { gesamt: "0" }, { gesamt: "6" }, { team: "5" }]) assert.equal(feedbackLesen(x), null);
});

test("Seite kennt dieselben Fragen; Häkchen haben denselben Wortlaut und sind nicht vorausgewählt", () => {
  assert.deepEqual([...new Set([...seite("feedback.html").matchAll(/type="radio" name="(\w+)"/g)].map((m) => m[1]))], NOTEN.map(([f]) => f));
  for (const n of ["buchung.html", "ablauf.html", "aenderungen.html"]) {
    assert.ok(seite(n).includes(ERLAUBNIS), n);
    assert.doesNotMatch(/<input[^>]*-feedback"[^>]*>/.exec(seite(n))[0], /checked|required/, n);
  }
});

test("Buchung: Erlaubnis steht nur mit Häkchen im Termin", () => {
  const b = { id: "test-0123456789", braut: "Test Braut", braeutigam: "Test Bräutigam", email: "a@example.com", telefon: "1", strasse: "x 1", ort: "0 x", anlass: "Hochzeit", datum: "2098-06-14", paket: "Paket Premium", summe: "3200", datenschutz: true };
  assert.match(calendarEvent(validate({ ...b, feedback: true }).booking).description, /^Feedback erlaubt: Ja/m);
  for (const feedback of [undefined, false, "true"]) assert.doesNotMatch(calendarEvent(validate({ ...b, feedback }).booking).description, /Feedback/);
});

async function submit(datei, body, { env = "production", google = { ok: true }, mailFails = false } = {}) {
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
    await require("../api/" + datei)({ method: "POST", body: { token: LINK, ...body } }, res);
  } finally {
    globalThis.fetch = old.fetch; nodemailer.createTransport = old.transport; console.error = old.error; process.env = old.env;
  }
  return out;
}

test("Absenden: Notion und eine E-Mail nur ans Büro, schlechte Note steht im Betreff", async () => {
  const r = await submit("feedback", { antworten: ANTWORTEN });
  assert.equal(r.status, 200);
  assert.deepEqual([r.calls[0].art, r.calls[0].test, r.calls[0].noten.Gesamt], ["feedback", false, 2]);
  assert.deepEqual(r.mails.map((m) => m.to), [["info@ayfilms.de", "kopie@example.com"]]);
  assert.equal(r.mails[0].subject, "Nicht zufrieden: Feedback 2 von 5 – 12.06.2098 – Mira & Çağla");
  assert.equal((await submit("feedback", { antworten: { gesamt: "5" } })).mails[0].subject, "Feedback 5 von 5 – 12.06.2098 – Mira & Çağla");
});

test("Fremder Link, leer, Ausfälle, Testversion", async () => {
  for (const [status, body, opt] of [[403, { token: "x", antworten: ANTWORTEN }], [400, { antworten: {} }], [403, { antworten: ANTWORTEN }, { google: { ok: false, error: "Link ungültig" } }]]) {
    const r = await submit("feedback", body, opt);
    assert.equal(r.status, status);
    assert.equal(r.mails.length, 0);
  }
  assert.match((await submit("feedback", { antworten: ANTWORTEN }, { google: "timeout" })).mails[0].subject, /^Notion prüfen: /);
  assert.equal((await submit("feedback", { antworten: ANTWORTEN }, { mailFails: true })).status, 200);
  assert.equal((await submit("feedback", { antworten: ANTWORTEN }, { mailFails: true, google: "timeout" })).status, 500);
  assert.match((await submit("feedback", { antworten: ANTWORTEN }, { env: "preview", google: { ok: true, tested: true } })).mails[0].subject, /^\[TEST\] /);
});

test("Fragebogen und Änderungswünsche geben die Erlaubnis nur mit Häkchen weiter", async () => {
  const angaben = { ablauf: { antworten: { brautOrt: "Teststraße 1" } }, aenderungen: { wuensche: [{ werk: "Fotogalerie", text: "Heller" }] } };
  for (const [datei, body] of Object.entries(angaben)) {
    assert.equal((await submit(datei, { ...body, feedback: true })).calls[0].erlaubnis, ERLAUBNIS);
    for (const feedback of [undefined, false, "ja"]) assert.equal("erlaubnis" in (await submit(datei, { ...body, feedback })).calls[0], false);
  }
});
