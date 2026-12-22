const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const nodemailer = require("nodemailer");
const { validate, calendarEvent, parseSum } = require("../lib/booking");
const zap = require("./zapier-lesen");

// Erfundene Daten
const input = (more = {}) => ({
  id: "test-0123456789", pruef_leer: "",
  braut: "Test Braut", braeutigam: "Test Bräutigam",
  email: "braut@example.com", email2: "braeutigam@example.com",
  telefon: "+49 170 0000000", instagramBraut: "@test_braut", instagramBraeutigam: "@test_braeutigam",
  strasse: "Teststraße 1", ort: "00000 Teststadt",
  anlass: "Hochzeit", datum: "2098-06-14", location: "Testsaal, Teststadt",
  paket: "Paket Premium", extras: ["Weddingfilm", "Fotoalbum"],
  summe: "3.200", sonstiges: "Erste Zeile\nZweite Zeile", datenschutz: true, ...more
});
const booking = (more) => validate(input(more)).booking;
const errorsOf = (more) => Object.keys(validate(input(more)).errors || {});

test("Endsumme wird als Zahl gelesen", () => {
  for (const [text, n] of [["3200", 3200], ["3.200", 3200], ["3.200,50", 3200.5], ["3200 €", 3200], ["3’200", 3200], ["ca. 3200", null], ["Paket 03", null], ["0", null], ["", null]]) {
    assert.equal(parseSum(text), n, text);
  }
});

test("Falsche Angaben werden am richtigen Feld gemeldet", () => {
  assert.deepEqual(errorsOf(), []);
  assert.deepEqual(errorsOf({ email: "a@example.com & b@example.com" }), ["email"]);
  assert.deepEqual(errorsOf({ email2: "kein" }), ["email2"]);
  assert.deepEqual(errorsOf({ datum: "2098-02-30" }), ["datum"]);
  assert.deepEqual(errorsOf({ datum: "2020-01-01" }), ["datum"]);
  assert.deepEqual(errorsOf({ anlass: "Party" }), ["anlass"]);
  assert.deepEqual(errorsOf({ datenschutz: "true" }), ["datenschutz"]);
  assert.deepEqual(errorsOf({ email2: "", instagramBraut: "", instagramBraeutigam: "", location: "", sonstiges: "", extras: [] }), []);
});

test("Zapier findet alle Angaben im Kalendereintrag", () => {
  const ev = calendarEvent(booking());
  const desc = zap.cleanHtml(ev.description);
  assert.ok(desc.toLowerCase().includes("anlass"));
  assert.equal(zap.field(desc, "Vor- und Nachname Braut"), "Test Braut");
  assert.equal(zap.field(desc, "Vor- und Nachname Bräutigam"), "Test Bräutigam");
  assert.equal(zap.field(desc, "E- Mail", "E-Mail"), "braut@example.com");
  assert.equal(zap.field(desc, "Telefonnummer"), "+49 170 0000000");
  assert.equal(zap.field(desc, "Instagram Braut"), "@test_braut");
  assert.equal(zap.field(desc, "Instagram Bräutigam"), "@test_braeutigam");
  assert.equal(zap.field(desc, "Paket"), "Paket Premium");
  assert.equal(zap.field(desc, "Location der Veranstaltung"), "Testsaal, Teststadt");
  assert.equal(zap.field(desc, "Sonstiges"), "Erste Zeile / Zweite Zeile");
  assert.equal(zap.toNumber(zap.field(desc, "Endsumme")), 3200);
  assert.deepEqual(zap.bookedAddons(`${ev.title}\n${desc}`), ["Weddingfilm", "Album"]);
  for (const [anlass, expected] of [["Hochzeit", "Hochzeit"], ["Henna", "Henna"], ["Standesamt", "Standesamt"], ["Verlobung", "Söz / Verlobung"]]) {
    const e = calendarEvent(booking({ anlass }));
    assert.equal(zap.anlassOf(`${zap.field(e.description, "Anlass")} ${e.title}`), expected);
  }
});

test("Eingaben können keine zusätzlichen Felder oder HTML einschleusen", () => {
  const ev = calendarEvent(booking({ braut: "Test\nEndsumme: 1", sonstiges: "<b>x</b>\nEndsumme: 1" }));
  assert.equal(ev.description.split("\n").filter((l) => l.startsWith("Endsumme:")).length, 1);
  assert.ok(!/[<>]/.test(ev.description));
});

// --- Ablauf beim Absenden ---
async function submit(body, { env = "production", calendar = { ok: true }, mailFails = () => false } = {}) {
  const mails = [], calls = [];
  const old = { fetch: globalThis.fetch, transport: nodemailer.createTransport, error: console.error, log: console.log };
  const vars = { VERCEL_ENV: env, BOOKING_CALENDAR_URL: "https://example.com/exec", BOOKING_CALENDAR_SECRET: "test", GMAIL_USER: "kopie@example.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop\n" };
  const oldEnv = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  console.error = console.log = () => {};
  globalThis.fetch = async (url, o) => {
    calls.push(JSON.parse(o.body));
    if (calendar === "timeout") throw new Error("timeout");
    return new Response(typeof calendar === "string" ? calendar : JSON.stringify(calendar));
  };
  nodemailer.createTransport = (o) => ({ sendMail: async (m) => { if (mailFails(m)) throw new Error("Mail"); mails.push({ ...m, account: o.auth.user, pass: o.auth.pass }); return { response: "250 ok", accepted: [m.to].flat(), rejected: [], messageId: "<test>" }; } });
  const out = { mails, calls };
  const res = { setHeader() {}, status(c) { out.status = c; return this; }, json(j) { out.json = j; return this; } };
  try {
    delete require.cache[require.resolve("../api/booking")];
    await require("../api/booking")({ method: "POST", body }, res);
  } finally {
    globalThis.fetch = old.fetch; nodemailer.createTransport = old.transport; console.error = old.error; console.log = old.log;
    for (const [k, v] of Object.entries(oldEnv)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
  return out;
}
const toOffice = (m) => m.to.includes("info@ayfilms.de");

test("Buchung: Termin, E-Mail an info@ und Gmail, Bestätigung an beide Adressen", async () => {
  const r = await submit(input());
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, confirmationSent: true });
  assert.equal(r.calls[0].test, false);
  assert.equal(r.mails.length, 2);
  assert.deepEqual(r.mails[0].to, ["info@ayfilms.de", "kopie@example.com"]);
  assert.ok(r.mails.every((m) => m.from === '"ayfilms" <kopie@example.com>' && m.account === "kopie@example.com" && m.pass === "abcdefghijklmnop"));
  assert.match(r.mails[0].subject, /^Neue Buchung – 14\.06\.2098/);
  assert.deepEqual(r.mails[1].to, ["braut@example.com", "braeutigam@example.com"]);
  assert.equal(r.mails[1].replyTo, "info@ayfilms.de");
});

test("Testversion trägt keinen Termin ein und schreibt [TEST]", async () => {
  const r = await submit(input(), { env: "preview", calendar: { ok: true, tested: true } });
  assert.equal(r.calls[0].test, true);
  assert.ok(r.mails.every((m) => m.subject.startsWith("[TEST] ")));
  assert.match(r.mails[0].text, /kein Termin eingetragen/);
});

test("Kalenderfehler: info@ wird gewarnt, die Buchung geht nicht verloren", async () => {
  for (const [calendar, note] of [[{ ok: false, error: "x" }, /NICHT/], ["timeout", /nicht klar geantwortet/], ["<html>", /nicht klar geantwortet/]]) {
    const r = await submit(input(), { calendar });
    assert.equal(r.status, 200);
    assert.match(r.mails[0].subject, /^Kalender prüfen: /);
    assert.match(r.mails[0].text, note);
  }
});

test("Mailfehler", async () => {
  const couple = await submit(input(), { mailFails: (m) => !toOffice(m) });
  assert.deepEqual(couple.json, { ok: true, confirmationSent: false });
  const office = await submit(input(), { mailFails: toOffice });
  assert.equal(office.status, 200);
  const all = await submit(input(), { calendar: { ok: false }, mailFails: () => true });
  assert.equal(all.status, 500);
  assert.equal(all.json.detail, undefined);
  const inTest = await submit(input(), { env: "preview", calendar: { ok: true, tested: true }, mailFails: () => true });
  assert.equal(inTest.json.detail, "Kalender: tested, E-Mail: unbekannt, Absender: kopie@example.com");
});

test("Spam und falsche Angaben lösen nichts aus und melden keinen Erfolg", async () => {
  const spam = await submit(input({ pruef_leer: "Bot" }));
  assert.equal(spam.status, 400);
  assert.notEqual(spam.json.ok, true);
  const wrong = await submit(input({ email: "x" }));
  assert.equal(wrong.status, 400);
  assert.ok(wrong.json.errors.email);
  for (const r of [spam, wrong]) assert.equal(r.mails.length + r.calls.length, 0);
});

// --- Google-Skript mit nachgebautem Kalender ---
function script(secret = "geheim") {
  const events = [];
  const calendar = {
    getName: () => "Test",
    getEvents: (a, b) => events.filter((e) => e.start < b && e.end > a),
    createEvent: (title, start, end, o) => { const tags = {}; const e = { title, start, end, ...o, getTag: (k) => tags[k] ?? null, setTag: (k, v) => { tags[k] = v; } }; events.push(e); return e; }
  };
  const ctx = vm.createContext({
    console, Logger: { log() {} },
    CalendarApp: { getDefaultCalendar: () => calendar },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => secret }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { parseDate: (s) => new Date(s.replace(" ", "T") + ":00+02:00") },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ setMimeType: () => t }) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../google/buchung-kalender.gs"), "utf8"), ctx);
  return { events, post: (d) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(d) } })) };
}

test("Google-Skript: Termin 12 bis 15 Uhr, nie doppelt, nur mit Kennwort", () => {
  const s = script();
  const data = { secret: "geheim", test: false, id: "test-0123456789", ...calendarEvent(booking()) };
  assert.equal(s.post({ ...data, secret: "falsch" }).ok, false);
  assert.equal(s.post({ ...data, test: true }).tested, true);
  assert.equal(s.events.length, 0);
  assert.equal(s.post(data).ok, true);
  assert.equal(s.post(data).duplicate, true);
  assert.equal(s.events.length, 1);
  assert.equal(s.events[0].title, "Test Braut - Hochzeit");
  assert.equal(s.events[0].end - s.events[0].start, 3 * 3600 * 1000);
  assert.equal(s.post({ ...data, id: "test-anderes-paar" }).ok, true);
  assert.equal(s.events.length, 2);
  assert.equal(script(null).post(data).ok, false);
});
