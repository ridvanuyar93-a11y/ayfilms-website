const nodemailer = require("nodemailer");
const { validate, rows, calendarEvent, germanDate } = require("../lib/booking");

const OFFICE = "info@ayfilms.de";
const CALENDAR_TIMEOUT_MS = 20000;

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Trägt den Termin über das Google-Skript (google/buchung-kalender.gs) ein.
// Ergebnis: "created", "tested", "failed" oder "unknown" (keine klare Antwort, Termin kann trotzdem da sein)
async function addToCalendar(booking, test) {
  const url = process.env.BOOKING_CALENDAR_URL;
  const secret = process.env.BOOKING_CALENDAR_SECRET;
  if (!url || !secret) {
    console.error("Booking: BOOKING_CALENDAR_URL oder BOOKING_CALENDAR_SECRET fehlt");
    return "failed";
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, test, id: booking.id, ...calendarEvent(booking) }),
      signal: AbortSignal.timeout(CALENDAR_TIMEOUT_MS)
    });
    const answer = JSON.parse(await res.text());
    if (answer.ok) return answer.tested ? "tested" : "created";
    console.error("Booking: Kalender-Skript meldet Fehler:", answer.error);
    return "failed";
  } catch (err) {
    console.error("Booking: keine klare Antwort vom Kalender-Skript:", err.message);
    return "unknown";
  }
}

const CALENDAR_NOTE = {
  created: "Der Termin steht im Google Kalender. Bitte prüfe die Endsumme.",
  tested: "Test: Die Verbindung zum Google Kalender funktioniert. Es wurde kein Termin eingetragen.",
  failed: "ACHTUNG: Der Termin konnte NICHT in den Google Kalender eingetragen werden. Bitte trage ihn von Hand ein.",
  unknown: "ACHTUNG: Der Google Kalender hat nicht klar geantwortet. Bitte prüfe, ob der Termin dort steht."
};

function table(list) {
  return `<table cellpadding="7" cellspacing="0" style="border-collapse:collapse;width:100%;">${list
    .map(([k, v]) => `<tr><td style="color:#6b665c;border-bottom:1px solid #e8e3d8;vertical-align:top;width:40%;">${escapeHtml(k)}</td><td style="border-bottom:1px solid #e8e3d8;">${escapeHtml(v)}</td></tr>`)
    .join("")}</table>`;
}

function shell(inner) {
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1a1813;background:#faf8f4;padding:24px;"><div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #ddd8cd;"><div style="padding:22px;text-align:center;border-bottom:1px solid #ddd8cd;font-family:Georgia,serif;font-size:18px;letter-spacing:6px;">AYFILMS</div><div style="padding:28px 26px;">${inner}</div></div></div>`;
}

function officeMail(b, calendar, prefix, copyTo) {
  const list = rows(b, germanDate);
  const alarm = calendar === "failed" || calendar === "unknown";
  return {
    to: [OFFICE, copyTo].filter(Boolean),
    replyTo: [b.email, b.email2].filter(Boolean),
    subject: `${prefix}${alarm ? "Kalender prüfen: " : ""}Neue Buchung – ${germanDate(b.datum)} – ${b.braut} & ${b.braeutigam}`,
    text: [CALENDAR_NOTE[calendar], "", ...list.map(([k, v]) => `${k}: ${v}`)].join("\n"),
    html: shell(`<p style="margin:0 0 20px;padding:12px 14px;background:${alarm ? "#fbe3df" : "#f1ede4"};font-weight:bold;">${escapeHtml(CALENDAR_NOTE[calendar])}</p>${table(list)}`)
  };
}

function coupleMail(b, prefix) {
  const list = rows(b, germanDate);
  const hello = `Hallo ${b.braut} & ${b.braeutigam},`;
  const intro = "vielen Dank für eure Buchung bei ayfilms. Eure Angaben sind bei uns angekommen. Bitte schaut kurz, ob alles stimmt:";
  const outro = `Stimmt etwas nicht oder habt ihr Fragen? Dann antwortet einfach auf diese E-Mail.`;
  const joy = "Wir freuen uns schon sehr darauf, euch an eurem besonderen Tag zu begleiten!";
  return {
    to: [b.email, b.email2].filter((v, i, a) => v && a.indexOf(v) === i),
    replyTo: OFFICE,
    subject: `${prefix}Eure Buchung bei ayfilms – ${germanDate(b.datum)}`,
    text: [hello, "", intro, "", ...list.map(([k, v]) => `${k}: ${v}`), "", outro, "", joy, "", "Liebe Grüße", "Euer AYFILMS Team"].join("\n"),
    html: shell(`<p style="margin-top:0;">${escapeHtml(hello)}</p><p>${intro}</p>${table(list)}<p>${outro}</p><p>${joy}</p><p style="margin-bottom:0;">Liebe Grüße<br>Euer AYFILMS Team</p>`)
  };
}

// Antwort des Mailservers ohne Adressen, damit sich eine Mail beim Anbieter nachverfolgen lässt
function logMail(label, info) {
  console.log(`Booking: ${label}: ${info.response}; angenommen ${info.accepted.length}, abgelehnt ${info.rejected.length}; ${info.messageId}`);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  let body;
  try {
    body = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) || {};
  } catch {
    return res.status(400).json({ error: "Ungültige Anfrage." });
  }

  // Unsichtbares Feld gegen Spam. Nie Erfolg melden: Füllt der Browser es automatisch aus,
  // muss das Paar merken, dass die Buchung nicht angekommen ist.
  if (body.pruef_leer) {
    console.error("Booking: abgelehnt, unsichtbares Prüffeld war ausgefüllt");
    return res.status(400).json({ error: "Die Buchung konnte nicht übermittelt werden." });
  }

  const { booking, errors } = validate(body);
  if (errors) return res.status(400).json({ errors });

  // Alles außer der Live-Seite ist Test: kein echter Termin, Betreff mit [TEST]
  const test = process.env.VERCEL_ENV !== "production";
  const prefix = test ? "[TEST] " : "";

  const calendar = await addToCalendar(booking, test);

  // Leerzeichen und Umbrüche vom Kopieren entfernen (Google zeigt App-Passwörter in Vierergruppen)
  const sender = String(process.env.GMAIL_USER || "").trim();
  const password = String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "");
  const transporter = nodemailer.createTransport({
    // Über Gmail, weil Outlook Mails von den netcup-Servern ablehnt (Sperrliste S3150, 22.12.2026)
    service: "gmail",
    auth: { user: sender, pass: password },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000
  });
  const from = `"ayfilms" <${sender}>`;

  let officeSent = true;
  let mailError = "";
  try {
    logMail(`E-Mail ans Büro (Kalender: ${calendar})`, await transporter.sendMail({ from, ...officeMail(booking, calendar, prefix, sender) }));
  } catch (err) {
    officeSent = false;
    mailError = err.code || "unbekannt";
    console.error("Booking: E-Mail an info@ fehlgeschlagen:", err.message);
  }

  // Die Buchung gilt nur als angekommen, wenn sie im Postfach oder sicher im Kalender steht
  if (!officeSent && calendar !== "created") {
    return res.status(500).json({
      error: "Die Buchung konnte nicht übermittelt werden.",
      // Nur in der Testversion, damit die Ursache auf der Seite steht
      ...(test && { detail: `Kalender: ${calendar}, E-Mail: ${mailError}, Absender: ${sender || "fehlt"}` })
    });
  }

  let confirmationSent = true;
  try {
    logMail("Bestätigung ans Paar", await transporter.sendMail({ from, ...coupleMail(booking, prefix) }));
  } catch (err) {
    confirmationSent = false;
    console.error("Booking: Bestätigung an das Paar fehlgeschlagen:", err.message);
  }

  return res.status(200).json({ ok: true, confirmationSent });
};
