// Fragebogen zum Hochzeitstag (ablauf.html): persönlicher Link, Prüfung und Aufbereitung der Angaben
const { line, note, isRealDate, todayBerlin } = require("./booking");

const PROGRAMM = ["Einzug", "Eröffnungstanz", "Zeybek", "Torte", "Takı (Geschenke)", "Brautstrauß", "Feuerwerk"];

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

// Aufbau des Links: Notion-Kennung.base64url("Vornamen|Datum").Unterschrift
// Liefert { id, namen, datum } oder null. Ob die Unterschrift stimmt, prüft das Google-Skript, nur dort liegt das Kennwort.
function linkLesen(token) {
  const m = /^([0-9a-f]{32})\.([\w-]{4,400})\.[\w-]{43}$/.exec(String(token || ""));
  if (!m) return null;
  const text = Buffer.from(m[2], "base64url").toString("utf8");
  const trenner = text.lastIndexOf("|");
  const datum = text.slice(trenner + 1);
  const namen = line(text.slice(0, Math.max(trenner, 0)), 100);
  return namen && isRealDate(datum) ? { id: m[1], namen, datum } : null;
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

module.exports = { BEREICHE, PROGRAMM, linkLesen, lesen, vorbei };
