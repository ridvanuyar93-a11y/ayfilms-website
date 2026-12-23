const test = require("node:test");
const assert = require("node:assert/strict");
const { paareLesen, paarePruefen } = require("../lib/nachfassen");
const handler = require("../api/nachfassen");
const JETZT = new Date("2098-06-12T10:00:00Z");

// Erfundenes Postfach. Ein Versuch, Inhalte zu laden, bricht ab.
function postfach(ordner, extra = {}) {
  const offen = [];
  let da;
  return {
    offen,
    list: async () => Object.keys(ordner).map((path) => ({ path, specialUse: { Sent: "\\Sent", Drafts: "\\Drafts" }[path], flags: new Set(path === "Leer" ? ["\\Noselect"] : []) })),
    getMailboxLock: async (path, o) => { da = path; offen.push([path, o.readOnly]); return { release() {} }; },
    search: async (q) => ordner[da].filter((m) => new Date(m.am) >= q.since && (q.from ? m.von === q.from : m.an === q.to)).map((m) => m.uid),
    async *fetch(uids, was) { assert.deepEqual(was, { uid: true, internalDate: true }); for (const m of ordner[da]) if (uids.includes(m.uid)) yield { uid: m.uid, internalDate: new Date(m.am) }; },
    fetchOne: () => assert.fail("Inhalt geladen"),
    ...extra
  };
}
const paare = paareLesen([{ email: " Mira@Example.com", seit: "2098-06-07" }, { email: "ece@example.com", seit: "2098-06-06" }], JETZT);

test("Angaben: eine kaputte macht alles ungültig", () => {
  assert.equal(paare[0].email, "mira@example.com");
  for (const p of [null, [], [{ email: "kaputt", seit: "2098-06-07" }], [{ email: "a@b.de" }], [{ email: "a@b.de", seit: "2098-06-07" }, null], [{ email: "a@b.de", seit: "2097-12-01" }], [{ email: "a@b.de", seit: "2098-07-01" }]]) assert.equal(paareLesen(p, JETZT), null);
});
test("Antwort in Posteingang, Spam oder Papierkorb zählt, alles schreibgeschützt", async () => {
  for (const wo of ["INBOX", "Junk", "Trash", "Kunden 2099"]) {
    const o = { INBOX: [], Junk: [], Trash: [], "Kunden 2099": [], Drafts: [{ uid: 9, von: "ece@example.com", am: JETZT }], Leer: [], Sent: [{ uid: 1, an: "mira@example.com", am: "2098-06-07T09:00:00Z" }, { uid: 2, an: "mira@example.com", am: "2098-06-10T09:00:00Z" }] };
    o[wo].push({ uid: 5, von: "mira@example.com", am: "2098-06-09T09:00:00Z" }, { uid: 6, von: "ece@example.com", am: "2098-05-09T09:00:00Z" });
    const c = postfach(o);
    assert.deepEqual(await paarePruefen(c, paare), [{ antwort: true, gesendet: "2098-06-10T09:00:00.000Z" }, { antwort: false, gesendet: null }]);
    assert(c.offen.every(([p, ro]) => ro && !["Drafts", "Leer"].includes(p)));
  }
});
test("Im Zweifel Fehler statt 'keine Antwort'", async () => {
  await assert.rejects(paarePruefen(postfach({ Sent: [] }), paare));
  await assert.rejects(paarePruefen(postfach({ INBOX: [] }), paare));
  await assert.rejects(paarePruefen(postfach({ INBOX: [], Sent: [] }, { search: async () => false }), paare));
});
test("Ohne Schlüssel kein Zugriff", async () => {
  for (const [method, key, soll] of [["GET", "x", 405], ["POST", undefined, 403], ["POST", "0".repeat(64), 403]]) {
    const res = { setHeader() {}, status(c) { this.code = c; return this; }, json() { return this; } };
    await handler({ method, headers: { "x-nachfassen-key": key }, body: {} }, res);
    assert.equal(res.code, soll);
  }
});
