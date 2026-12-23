const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { schluesselPasst, adressenLesen, tageLesen, eigenerText, mailText, gesendeteLesen, bericht } = require("../lib/antworten");
const handler = require("../api/antworten");

const HASH = createHash("sha256").update("richtig").digest("hex");
const JETZT = new Date("2098-06-12T10:00:00Z");

// Erfundenes Postfach, das mitschreibt, was geöffnet und geladen wird
function postfach(ordner) {
  const log = { offen: [], geladen: [] };
  let aktuell;
  return {
    log,
    list: async () => Object.keys(ordner).map((path) => ({ path, specialUse: path === "Sent" ? "\\Sent" : undefined })),
    getMailboxLock: async (path, opt) => { aktuell = path; log.offen.push([path, opt.readOnly]); return { release() {} }; },
    search: async ({ since }) => ordner[aktuell].filter((m) => m.envelope.date >= since).map((m) => m.uid),
    async *fetch(uids) { for (const m of ordner[aktuell]) if (uids.includes(m.uid)) yield m; },
    fetchOne: async (uid) => { log.geladen.push([aktuell, Number(uid)]); return { source: Buffer.from(`Content-Type: text/plain; charset=utf-8\r\n\r\n${ordner[aktuell].find((m) => m.uid === Number(uid)).text}`) }; }
  };
}
const mail = (uid, an, text, extra = {}) => ({ uid, size: 500, text, envelope: { messageId: `<${uid}@test>`, subject: "Re: Hochzeit", date: new Date("2098-06-11T10:00:00Z"), to: [{ address: an }], ...extra } });

test("Schlüssel, Adressen und Tage", () => {
  assert.equal(schluesselPasst("richtig", HASH), true);
  for (const falsch of ["falsch", "", undefined, HASH]) assert.equal(schluesselPasst(falsch, HASH), false);
  assert.deepEqual(adressenLesen([" Mira@Example.com", "mira@example.com", "kaputt", null, "a@b.de\r\nX: 1"]), ["mira@example.com"]);
  assert.deepEqual(adressenLesen("mira@example.com"), []);
  assert.deepEqual([tageLesen(4), tageLesen(99), tageLesen(0), tageLesen("x")], [4, 14, 5, 5]);
});

test("Zitat der Anfrage wird abgeschnitten", () => {
  for (const zitat of [
    "Am 11.06.2098 um 09:12 schrieb Mira <mira@example.com>:\n\n> Seid ihr frei?",
    "Am 11.06.2098 um 09:12 schrieb Mira\n<mira@example.com>:\n> Seid ihr frei?",
    "Am 11. Juni 2098 um 09:12 von einem langen Namen\nschrieb mira@example.com:\nSeid ihr frei?",
    "On 11. Jun 2098, at 09:12, Mira <mira@example.com> wrote:\nSeid ihr frei?",
    "> Seid ihr frei?",
    "-------- Ursprüngliche Nachricht --------\nSeid ihr frei?"
  ]) assert.equal(eigenerText(`Hallo Mira,\nam 12.06. sind wir leider ausgebucht.\n\n${zitat}`), "Hallo Mira,\nam 12.06. sind wir leider ausgebucht.");
});

test("Antwort nur im HTML-Teil oder ganz als Zitat markiert", async () => {
  assert.equal(await mailText({ text: " \n", html: "<div>Leider ausgebucht.</div><blockquote>Seid ihr frei?</blockquote>" }), "Leider ausgebucht.");
  assert.match(await mailText({ text: "> Leider ausgebucht.\n>> Seid ihr frei?" }), /ganze Mail samt Anfrage\]\nLeider ausgebucht\.\nSeid ihr frei\?$/);
  assert.equal(await mailText({ text: "", html: false }), "[kein Text]");
});

test("Antwort unter dem Zitat geht nicht verloren", () => {
  const text = eigenerText("Am 11.06.2098 schrieb Mira <mira@example.com>:\n> Seid ihr frei?\n\nLeider ausgebucht.");
  assert.match(text, /Leider ausgebucht\.$/);
  assert.doesNotMatch(text, /Seid ihr frei/);
  assert.equal(eigenerText("> Seid ihr frei?"), "");
});

test("Liest nur Gesendetes, schreibgeschützt, und lädt nur Mails an Paare aus der Liste", async () => {
  const client = postfach({
    INBOX: [mail(1, "mira@example.com", "Posteingang")],
    Sent: [mail(2, "MIRA@example.com", "Leider ausgebucht."), mail(3, "steuer@example.com", "Privat"), mail(4, "mira@example.com", "Alt", { date: new Date("2098-05-01T10:00:00Z") })],
    "INBOX.Sent Messages": [mail(5, "x@example.com", "Auch leider nein.", { bcc: [{ address: "ece@example.com" }] }), { ...mail(6, "ece@example.com", "Groß"), size: 9e6 }]
  });
  const e = await gesendeteLesen(client, ["mira@example.com", "ece@example.com"], 5, JETZT);
  assert.deepEqual(client.log.offen, [["Sent", true], ["INBOX.Sent Messages", true]]);
  assert.deepEqual(client.log.geladen, [["Sent", 2], ["INBOX.Sent Messages", 5]]);
  assert.deepEqual(e.funde.map((f) => [f.an, f.text]), [[["mira@example.com"], "Leider ausgebucht."], [["ece@example.com"], "Auch leider nein."], [["ece@example.com"], "[Mail mit großem Anhang, Text nicht geladen]"]]);
  assert.equal(e.geprueft, 4);
  const b = bericht(e, 5);
  assert.match(b.subject, /3 gefunden/);
  assert.doesNotMatch(b.text, /steuer|Privat|Posteingang/);
});

test("Ohne Ordner für Gesendetes gibt es einen Fehler statt eines leeren Ergebnisses", async () => {
  await assert.rejects(gesendeteLesen(postfach({ INBOX: [] }), ["mira@example.com"], 5, JETZT));
});

test("Schnittstelle: ohne Schlüssel kein Zugriff", async () => {
  const ruf = async (method, headers) => {
    const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(d) { this.data = d; return this; } };
    await handler({ method, headers, body: { adressen: ["mira@example.com"] } }, res);
    return res.code;
  };
  assert.equal(await ruf("GET", {}), 405);
  assert.equal(await ruf("POST", {}), 403);
  assert.equal(await ruf("POST", { "x-abgleich-key": "falsch" }), 403);
});
