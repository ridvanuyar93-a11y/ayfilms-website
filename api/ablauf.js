const nodemailer = require("nodemailer");
const { germanDate } = require("../lib/booking");
const { tokenLesen, lesen, vorbei } = require("../lib/ablauf");

const OFFICE = "info@ayfilms.de";
const NOTION_TIMEOUT_MS = 25000;

const NOTION_NOTE = {
  saved: "Die Angaben stehen auch in Notion, unten auf der Seite des Projekts.",
  tested: "Test: Die Verbindung zu Notion funktioniert. Es wurde nichts eingetragen.",
  off: "Test: Notion ist noch nicht verbunden. Es wurde nichts eingetragen.",
  failed: "ACHTUNG: Die Angaben stehen NICHT in Notion. Bitte übertrage sie von Hand.",
  unknown: "ACHTUNG: Notion hat nicht klar geantwortet. Bitte prüfe, ob die Angaben im Projekt stehen."
};

function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Gibt die Antworten an das Google-Skript weiter, das sie in Notion einträgt.
// Das Kennwort wird nicht mitgeschickt: Das Skript prüft selbst die Unterschrift im Link.
async function toNotion(token, bereiche, test) {
  const url = process.env.ABLAUF_URL;
  if (!url) {
    if (test) return "off";
    console.error("Ablauf: ABLAUF_URL fehlt");
    return "failed";
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ art: "ablauf", token, test, bereiche }),
      signal: AbortSignal.timeout(NOTION_TIMEOUT_MS)
    });
    const answer = JSON.parse(await res.text());
    if (answer.ok) return answer.tested ? "tested" : "saved";
    console.error("Ablauf: Google-Skript meldet Fehler:", answer.error);
    return "failed";
  } catch (err) {
    console.error("Ablauf: keine klare Antwort vom Google-Skript:", err.message);
    return "unknown";
  }
}

function officeMail(paar, bereiche, notion, prefix) {
  const alarm = notion === "failed" || notion === "unknown";
  const hinweis = NOTION_NOTE[notion];
  const zeile = ([k, v]) => `<tr><td style="color:#6b665c;border-bottom:1px solid #e8e3d8;vertical-align:top;width:40%;">${escapeHtml(k)}</td><td style="border-bottom:1px solid #e8e3d8;">${escapeHtml(v)}</td></tr>`;
  return {
    subject: `${prefix}${alarm ? "Notion prüfen: " : ""}Ablauf ist da – ${germanDate(paar.datum)} – ${paar.namen}`,
    text: [hinweis, ...bereiche.flatMap(([titel, zeilen]) => ["", titel, ...zeilen.map(([k, v]) => `${k}: ${v}`)])].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1a1813;max-width:620px;margin:0 auto;"><p style="padding:12px 14px;background:${alarm ? "#fbe3df" : "#f1ede4"};font-weight:bold;">${escapeHtml(hinweis)}</p>${bereiche
      .map(([titel, zeilen]) => `<h2 style="font-family:Georgia,serif;font-weight:normal;font-size:21px;margin:26px 0 8px;">${escapeHtml(titel)}</h2><table cellpadding="7" cellspacing="0" style="border-collapse:collapse;width:100%;">${zeilen.map(zeile).join("")}</table>`)
      .join("")}</div>`
  };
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

  // Alles außer der Live-Seite ist Test: nichts in Notion, Betreff mit [TEST].
  // Der Testlink aus der README funktioniert nur dort, solange kein eigenes Kennwort gesetzt ist.
  const test = process.env.VERCEL_ENV !== "production";
  const geheim = String(process.env.ABLAUF_SECRET || (test ? "test" : "")).trim();
  if (!geheim) console.error("Ablauf: ABLAUF_SECRET fehlt");

  const paar = tokenLesen(body.token, geheim);
  if (!paar) return res.status(403).json({ error: "Dieser Link ist nicht gültig. Schreibt uns bitte an info@ayfilms.de." });
  if (vorbei(paar.datum)) return res.status(410).json({ error: "Dieser Fragebogen ist abgeschlossen. Schreibt uns bitte an info@ayfilms.de." });

  const bereiche = lesen(body.antworten);
  if (!bereiche.length) return res.status(400).json({ error: "Bitte füllt mindestens ein Feld aus." });

  const notion = await toNotion(body.token, bereiche, test);

  const sender = String(process.env.GMAIL_USER || "").trim();
  let mailSent = true;
  try {
    const transporter = nodemailer.createTransport({
      service: "gmail", // nicht netcup, siehe api/booking.js
      auth: { user: sender, pass: String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "") },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000
    });
    await transporter.sendMail({ from: `"ayfilms" <${sender}>`, to: [OFFICE, sender].filter(Boolean), ...officeMail(paar, bereiche, notion, test ? "[TEST] " : "") });
  } catch (err) {
    mailSent = false;
    console.error("Ablauf: E-Mail an info@ fehlgeschlagen:", err.message);
  }

  // Angekommen ist der Ablauf nur, wenn er im Postfach oder sicher in Notion steht
  if (!mailSent && notion !== "saved") return res.status(500).json({ failed: true });
  return res.status(200).json({ ok: true });
};
