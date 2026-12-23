// Feedback nach der Lieferung (feedback.html) und die Erlaubnis dafür (Häkchen in drei Formularen)
const { note } = require("./booking");

// Dieser Wortlaut steht auch neben den Häkchen in buchung.html, ablauf.html und aenderungen.html.
// Er wird mit der Erlaubnis gespeichert, damit sie sich später belegen lässt.
const ERLAUBNIS = "Ja, Ayfilms darf uns nach Abschluss unseres Auftrags einmal per E-Mail um Feedback bitten. Das können wir jederzeit widerrufen, zum Beispiel mit einer Mail an info@ayfilms.de.";

// Feldname in feedback.html und Spalte in der Notion-Liste "Feedback". Nur "gesamt" ist Pflicht.
const NOTEN = [["gesamt", "Gesamt"], ["planung", "Planung"], ["team", "Team"], ["fotos", "Fotos"], ["film", "Film"]];

// Liefert { noten: { Gesamt: 5, ... }, gefallen, besser, zitat } oder null ohne Gesamtnote
function feedbackLesen(eingabe) {
  const a = eingabe && typeof eingabe === "object" ? eingabe : {};
  const noten = {};
  NOTEN.forEach(([feld, name]) => { if (/^[1-5]$/.test(String(a[feld]))) noten[name] = Number(a[feld]); });
  if (!noten.Gesamt) return null;
  return { noten, gefallen: note(a.gefallen, 1500), besser: note(a.besser, 1500), zitat: a.zitat === true };
}

module.exports = { ERLAUBNIS, NOTEN, feedbackLesen };
