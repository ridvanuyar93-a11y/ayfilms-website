// Fragebogen zum Hochzeitstag (ablauf.html): persönlicher Link, Prüfung und Aufbereitung der Angaben
const crypto = require("node:crypto");
const { line, note, isRealDate, todayBerlin } = require("./booking");

const PROGRAMM = ["Einzug", "Eröffnungstanz", "Halay", "Zeybek", "Torte", "Takı (Geschenke)", "Brautstrauß", "Feuerwerk"];

// Art: "text", "zeit", "liste" oder "lang". Der erste Wert ist der Feldname in ablauf.html.
const BEREICHE = [
  ["Vor der Feier", [
    ["brautOrt", "Vorbereitung Braut, Adresse", "text"],
    ["brautZeit", "Vorbereitung Braut, Beginn", "zeit"],
    ["braeutigamOrt", "Vorbereitung Bräutigam, Adresse", "text"],
    ["braeutigamZeit", "Vorbereitung Bräutigam, Beginn", "zeit"],
    ["abholungOrt", "Brautabholung, Adresse", "text"],
    ["abholungZeit", "Brautabholung, Uhrzeit", "zeit"],
    ["shootingOrt", "Paarshooting, Ort", "text"],
    ["shootingZeit", "Paarshooting, Uhrzeit", "zeit"]
  ]],
  ["Die Feier", [
    ["einlass", "Einlass der Gäste", "zeit"],
    ["einzug", "Einzug des Paars", "zeit"],
    ["ende", "Voraussichtliches Ende", "zeit"],
    ["programm", "Geplant", "liste"]
  ]],
  ["Gut zu wissen", [
    ["kontaktName", "Ansprechperson am Tag", "text"],
    ["kontaktTelefon", "Telefon der Ansprechperson", "text"],
    ["wuensche", "Gruppenfoto und Wünsche", "lang"]
  ]]
];

function signatur(teil, geheim) {
  return crypto.createHmac("sha256", geheim).update(teil).digest("base64url");
}

// Aufbau: Notion-Kennung.base64url("Vornamen|Datum").Unterschrift
// Dieselbe Regel steht im Google-Skript (Nachrichten.js, nachrichtToken). Immer beide ändern.
function tokenBauen({ id, namen, datum }, geheim) {
  const teil = `${id}.${Buffer.from(`${namen}|${datum}`, "utf8").toString("base64url")}`;
  return `${teil}.${signatur(teil, geheim)}`;
}

// Liefert { id, namen, datum } oder null, wenn der Link nicht von uns stammt
function tokenLesen(token, geheim) {
  const m = /^([0-9a-f]{32})\.([\w-]{4,400})\.([\w-]{43})$/.exec(String(token || ""));
  if (!m || !geheim) return null;
  const soll = Buffer.from(signatur(`${m[1]}.${m[2]}`, geheim));
  if (!crypto.timingSafeEqual(soll, Buffer.from(m[3]))) return null;
  const text = Buffer.from(m[2], "base64url").toString("utf8");
  const trenner = text.lastIndexOf("|");
  const datum = text.slice(trenner + 1);
  if (trenner < 0 || !isRealDate(datum)) return null;
  return { id: m[1], namen: line(text.slice(0, trenner), 100), datum };
}

const LESEN = {
  text: (v) => line(v, 200),
  zeit: (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? `${v} Uhr` : ""),
  liste: (v) => (Array.isArray(v) ? PROGRAMM.filter((p) => v.includes(p)).join(", ") : ""),
  lang: (v) => note(v, 1500)
};

// Nur ausgefüllte Angaben: [[Bereich, [[Name, Wert], ...]], ...]
function lesen(antworten) {
  const a = antworten && typeof antworten === "object" ? antworten : {};
  return BEREICHE
    .map(([titel, felder]) => [titel, felder.map(([feld, name, art]) => [name, LESEN[art](a[feld])]).filter(([, wert]) => wert)])
    .filter(([, zeilen]) => zeilen.length);
}

const vorbei = (datum, heute = todayBerlin()) => datum < heute;

module.exports = { BEREICHE, PROGRAMM, tokenBauen, tokenLesen, lesen, vorbei };
