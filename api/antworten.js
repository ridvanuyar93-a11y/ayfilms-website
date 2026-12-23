const dns = require("node:dns/promises");
const nodemailer = require("nodemailer");
const { ImapFlow } = require("imapflow");
const { schluesselPasst, adressenLesen, tageLesen, gesendeteLesen, bericht } = require("../lib/antworten");

const POSTFACH = "info@ayfilms.de";
// Prüfsumme des Schlüssels, nicht der Schlüssel selbst. Damit lässt sich nichts aufrufen.
const SCHLUESSEL_HASH = "994c7174e084f8da26243b0cb4c0f8270830ccf6e3f5a9cd96021ed422b56604";

// Bei netcup ist der Mailserver der Domain zugleich der Server zum Lesen
async function mailserver() {
  const mx = (await dns.resolveMx(POSTFACH.split("@")[1])).sort((a, b) => a.priority - b.priority);
  const host = mx.map((m) => m.exchange.toLowerCase()).find((h) => h.endsWith(".netcup.net"));
  if (!host) throw new Error("Kein Mailserver von netcup gefunden");
  return host;
}

async function berichtSenden(mail) {
  const konto = String(process.env.GMAIL_USER || "").trim();
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: konto, pass: String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "") },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000
  });
  await transporter.sendMail({ from: `"AYFILMS Abgleich" <${konto}>`, to: konto, ...mail });
}

// Liest gesendete Antworten an Paare aus der Liste "Anfragen" und schickt sie nur an das eigene Gmail-Konto.
// Die Antwort dieser Schnittstelle enthält nie Inhalte oder Adressen.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!schluesselPasst(req.headers["x-abgleich-key"], SCHLUESSEL_HASH)) return res.status(403).json({ error: "Kein Zugriff" });

  let body;
  try {
    body = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) || {};
  } catch {
    return res.status(400).json({ error: "Ungültige Anfrage" });
  }
  const adressen = adressenLesen(body.adressen);
  if (!adressen.length) return res.status(400).json({ error: "Keine Adressen" });

  const pass = process.env.INFO_MAIL_PASSWORD;
  if (!pass) return res.status(503).json({ error: "Passwort fehlt" });

  const tage = tageLesen(body.tage);
  let client;
  let schritt = "Mailserver suchen";
  try {
    client = new ImapFlow({ host: await mailserver(), port: 993, secure: true, auth: { user: POSTFACH, pass }, logger: false, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000 });
    client.on("error", (err) => console.error("Abgleich: Verbindung:", err.message));
    schritt = "Anmelden am Postfach";
    await client.connect();
    schritt = "Lesen";
    const ergebnis = await gesendeteLesen(client, adressen, tage);
    schritt = "Bericht senden";
    // Ohne Treffer keine Mail, sonst käme jede Nacht eine leere
    if (ergebnis.funde.length) await berichtSenden(bericht(ergebnis, tage));
    return res.status(200).json({ ok: true, gefunden: ergebnis.funde.length });
  } catch (err) {
    console.error(`Abgleich fehlgeschlagen (${schritt}):`, err.message);
    return res.status(502).json({ error: `Fehlgeschlagen: ${schritt}` });
  } finally {
    if (client) await client.logout().catch(() => client.close());
  }
};
