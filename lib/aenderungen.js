// Änderungswünsche nach der Lieferung (aenderungen.html): Prüfung und Aufbereitung
const { line, note, isRealDate, todayBerlin } = require("./booking");

// Dieselbe Liste steht in js/aenderungen.js
const WERKE = ["Highlightfilm", "Hochzeitsfilm", "Fotogalerie", "Album", "Etwas anderes"];
const HOECHSTENS = 40;

// Nur vollständige Wünsche: [{ werk, stelle, text }, ...]
function wuenscheLesen(eingabe) {
  return (Array.isArray(eingabe) ? eingabe : [])
    .slice(0, HOECHSTENS)
    .map((w) => ({ werk: WERKE.find((x) => x === (w && w.werk)), stelle: line(w && w.stelle, 100), text: note(w && w.text, 1500) }))
    .filter((w) => w.werk && w.text);
}

// Aufbau des Links wie beim Fragebogen (lib/ablauf.js), dazu die Frist: Notion-Kennung.base64url("Vornamen|Datum|Frist").Unterschrift
// Die ersten Links hatten keine Frist, sie bleiben gültig. Liefert { id, namen, datum, frist } oder null.
function linkLesen(token) {
  const m = /^([0-9a-f]{32})\.([\w-]{4,400})\.[\w-]{43}$/.exec(String(token || ""));
  const teile = m && /^(.+?)\|(\d{4}-\d{2}-\d{2})(?:\|(\d{4}-\d{2}-\d{2}))?$/.exec(Buffer.from(m[2], "base64url").toString("utf8"));
  if (!teile) return null;
  const [, vornamen, datum, frist = ""] = teile;
  const namen = line(vornamen, 100);
  return namen && isRealDate(datum) && (!frist || isRealDate(frist)) ? { id: m[1], namen, datum, frist } : null;
}

// Der allgemeine Link ist für alle Kunden gleich (aenderungOffenLink im Google-Skript). Die Echtheit prüft erst das Skript.
const istOffen = (token) => /^offen\.[\w-]{22}$/.test(String(token || ""));

// Beim allgemeinen Link trägt das Paar Namen und Datum selbst ein. Fehlt etwas: null
function angabenLesen(body) {
  const namen = line(body.namen, 100);
  return namen && isRealDate(body.datum) ? { id: "", namen, datum: body.datum, frist: "" } : null;
}

// Am letzten Tag geht es noch
const abgelaufen = (frist, heute = todayBerlin()) => !!frist && heute > frist;

module.exports = { linkLesen, istOffen, angabenLesen, abgelaufen, WERKE, HOECHSTENS, wuenscheLesen };
