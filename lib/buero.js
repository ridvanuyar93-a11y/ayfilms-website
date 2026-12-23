// Gemeinsam für ablauf und aenderungen: Weitergabe an das Google-Skript und E-Mail ans Büro
const nodemailer = require("nodemailer");

const OFFICE = "info@ayfilms.de";
// Web-App des Google-Skripts "AYFILMS Notion-Automationen", Datei Nachrichten. Nicht geheim: Sie nimmt nur Links mit gültiger Unterschrift an.
const SKRIPT = "https://script.google.com/macros/s/AKfycbwdyGxEZVcq55Na2ZWPXWip8zyQhb16O3UmILvaBpVfRFxsPxVDmS7NeDs2vx4zftSj/exec";
const NOTION_TIMEOUT_MS = 25000;

const UNGUELTIG = "Dieser Link ist nicht gültig. Schreibt uns bitte an info@ayfilms.de.";

function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Gibt die Angaben an das Google-Skript weiter, das sie in Notion einträgt. Das Skript prüft auch die Unterschrift im Link.
// Ergebnis: "saved", "tested", "invalid" (fremder Link), "failed" oder "unknown"
async function toNotion(daten) {
  try {
    const res = await fetch(SKRIPT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(daten),
      signal: AbortSignal.timeout(NOTION_TIMEOUT_MS)
    });
    const answer = JSON.parse(await res.text());
    if (answer.ok) return answer.tested ? "tested" : "saved";
    if (answer.error === "Link ungültig") return "invalid";
    console.error(`${daten.art}: Google-Skript meldet Fehler:`, answer.error);
    return "failed";
  } catch (err) {
    console.error(`${daten.art}: keine klare Antwort vom Google-Skript:`, err.message);
    return "unknown";
  }
}

// Liefert true, wenn die E-Mail verschickt ist
async function mailAnsBuero(mail) {
  const sender = String(process.env.GMAIL_USER || "").trim();
  try {
    const transporter = nodemailer.createTransport({
      service: "gmail", // nicht netcup, siehe api/booking.js
      auth: { user: sender, pass: String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "") },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000
    });
    await transporter.sendMail({ from: `"ayfilms" <${sender}>`, to: [OFFICE, sender].filter(Boolean), ...mail });
    return true;
  } catch (err) {
    console.error("E-Mail an info@ fehlgeschlagen:", err.message);
    return false;
  }
}

module.exports = { UNGUELTIG, escapeHtml, toNotion, mailAnsBuero };
