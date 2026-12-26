// Prüfung und Aufbereitung der Angaben aus dem Buchungsformular (buchung.html)

const ANLAESSE = ["Hochzeit", "Henna", "Standesamt", "Verlobung"];
const PAKETE = [
  "Paket Premium",
  "Paket Signature",
  "Paket Essential",
  "Paket Standesamt",
  "Paket Henna/Verlobung",
  "Sonstiges individuell"
];
const EXTRAS = ["Weddingfilm", "Teaser", "Interviewfilm", "Fotoalbum"];

const EMAIL = /^[^\s@,;<>&"]+@[^\s@,;<>&"]+\.[^\s@,;<>&"]+$/;

// Einzeilig, ohne Steuerzeichen und spitze Klammern (der Kalender liest Beschreibungen als HTML)
function line(v, max) {
  return String(v == null ? "" : v)
    .replace(/[\u0000-\u001f\u007f\u2028\u2029<>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// Mehrzeilige Eingaben werden zu einer Zeile, weil Notion aus der Terminbeschreibung nur eine Zeile je Feld liest
function note(v, max) {
  return String(v == null ? "" : v)
    .split(/\r?\n/)
    .map((l) => line(l, max))
    .filter(Boolean)
    .join(" / ")
    .slice(0, max);
}

// "3200", "3.200", "3.200,50", "3200 €" -> Zahl, sonst null
function parseSum(v) {
  const s = String(v == null ? "" : v).replace(/€|euro|eur/gi, "").replace(/[\s'’]/g, "");
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return null;
  const n = parseFloat(s.replace(/\./g, "").replace(",", "."));
  return n > 0 && n < 100000 ? n : null;
}

function formatSum(n) {
  const digits = Number.isInteger(n) ? 0 : 2;
  const [whole, dec] = n.toFixed(digits).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (dec ? "," + dec : "") + " €";
}

function isRealDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(iso + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso;
}

function todayBerlin() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}

function germanDate(iso) {
  return iso.split("-").reverse().join(".");
}

// Liefert { booking } oder { errors: { feldname: "Meldung" } }
function validate(body, today = todayBerlin()) {
  const b = {
    id: /^[A-Za-z0-9-]{8,64}$/.test(String(body.id || "")) ? String(body.id) : "",
    braut: line(body.braut, 100),
    braeutigam: line(body.braeutigam, 100),
    email: line(body.email, 150),
    email2: line(body.email2, 150),
    telefon: line(body.telefon, 60),
    instagramBraut: line(body.instagramBraut, 100),
    instagramBraeutigam: line(body.instagramBraeutigam, 100),
    strasse: line(body.strasse, 150),
    ort: line(body.ort, 120),
    anlass: String(body.anlass || ""),
    datum: String(body.datum || ""),
    location: line(body.location, 200),
    paket: String(body.paket || ""),
    extras: Array.isArray(body.extras) ? EXTRAS.filter((e) => body.extras.includes(e)) : [],
    summe: parseSum(body.summe),
    sonstiges: note(body.sonstiges, 1200),
    feedback: body.feedback === true
  };

  const errors = {};
  const need = (k, msg) => { if (!b[k]) errors[k] = msg; };
  need("braut", "Bitte tragt den Namen der Braut ein.");
  need("braeutigam", "Bitte tragt den Namen des Bräutigams ein.");
  need("telefon", "Bitte tragt eine Telefonnummer ein.");
  need("strasse", "Bitte tragt Straße und Hausnummer ein.");
  need("ort", "Bitte tragt Postleitzahl und Stadt ein.");
  if (!EMAIL.test(b.email)) errors.email = "Bitte tragt hier genau eine gültige E-Mail-Adresse ein.";
  if (b.email2 && !EMAIL.test(b.email2)) errors.email2 = "Diese E-Mail-Adresse ist nicht gültig.";
  if (!ANLAESSE.includes(b.anlass)) errors.anlass = "Bitte wählt einen Anlass aus.";
  if (!PAKETE.includes(b.paket)) errors.paket = "Bitte wählt ein Paket aus.";
  if (!isRealDate(b.datum)) errors.datum = "Bitte wählt das Datum aus.";
  else if (b.datum < today) errors.datum = "Dieses Datum liegt in der Vergangenheit.";
  if (b.summe === null) errors.summe = "Bitte tragt die Endsumme als Zahl ein, zum Beispiel 3200.";
  if (body.datenschutz !== true) errors.datenschutz = "Bitte bestätigt die Datenschutzerklärung.";
  if (!b.id) errors.id = "Bitte ladet die Seite neu.";

  return Object.keys(errors).length ? { errors } : { booking: b };
}

// Alle Angaben als [Name, Wert].
// ACHTUNG: Die Übergabe Kalender -> Notion (Google-Skript) liest diese Namen. Nicht umbenennen.
function rows(b, dateFormat = (iso) => iso) {
  return [
    ["Vor- und Nachname Braut", b.braut],
    ["Vor- und Nachname Bräutigam", b.braeutigam],
    ["Straße", b.strasse],
    ["Stadt und Postleitzahl", b.ort],
    ["E- Mail", b.email],
    ["Zweite E-Mail", b.email2],
    ["Telefonnummer", b.telefon],
    ["Anlassdatum", dateFormat(b.datum)],
    ["Anlass", b.anlass],
    ["Paket", b.paket],
    ["Zusätzlich gebucht", b.extras.join(", ")],
    ["Location der Veranstaltung", b.location],
    ["Endsumme", formatSum(b.summe)],
    ["Instagram Braut", b.instagramBraut],
    ["Instagram Bräutigam", b.instagramBraeutigam],
    // Diese Zeile liest das Google-Skript (Datei Feedback) nach der Lieferung aus dem Kalendertermin
    ["Feedback erlaubt", b.feedback ? "Ja, einmal per E-Mail nach Abschluss des Auftrags" : ""],
    ["Sonstiges", b.sonstiges]
  ].filter(([, v]) => v);
}

function calendarEvent(b) {
  return {
    // Notion liest Namen und Anlass aus der Beschreibung, der Betreff ist nur für die Ansicht im Kalender
    title: `${b.braut} - ${b.anlass}`,
    date: b.datum,
    location: b.location,
    description: rows(b).map(([k, v]) => `${k}: ${v}`).join("\n")
  };
}

module.exports = { validate, rows, calendarEvent, germanDate, formatSum, parseSum, line, note, isRealDate, todayBerlin };
