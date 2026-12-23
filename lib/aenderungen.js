// Änderungswünsche nach der Lieferung (aenderungen.html): Prüfung und Aufbereitung
const { line, note } = require("./booking");

// Dieselbe Liste steht in js/aenderungen.js
const WERKE = ["Highlightfilm", "Hochzeitsfilm", "Fotogalerie", "Etwas anderes"];
const HOECHSTENS = 40;

// Nur vollständige Wünsche: [{ werk, stelle, text }, ...]
function wuenscheLesen(eingabe) {
  return (Array.isArray(eingabe) ? eingabe : [])
    .slice(0, HOECHSTENS)
    .map((w) => ({ werk: WERKE.find((x) => x === (w && w.werk)), stelle: line(w && w.stelle, 100), text: note(w && w.text, 1500) }))
    .filter((w) => w.werk && w.text);
}

module.exports = { WERKE, HOECHSTENS, wuenscheLesen };
