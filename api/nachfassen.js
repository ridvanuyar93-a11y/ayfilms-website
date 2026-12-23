const dns = require("node:dns/promises");
const { ImapFlow } = require("imapflow");
const { schluesselPasst } = require("../lib/antworten");
const { paareLesen, paarePruefen } = require("../lib/nachfassen");

const POSTFACH = "info@ayfilms.de";
// Prüfsumme des Schlüssels, nicht der Schlüssel selbst. Er liegt nur in den Skripteigenschaften des Google-Skripts.
const SCHLUESSEL_HASH = "7c329dbd18490acc654e1b276a6c1c947044b21f2be3083dec270654c6234069";

async function mailserver() {
  const mx = (await dns.resolveMx(POSTFACH.split("@")[1])).sort((a, b) => a.priority - b.priority);
  const host = mx.map((m) => m.exchange.toLowerCase()).find((h) => h.endsWith(".netcup.net"));
  if (!host) throw new Error("Kein Mailserver von netcup gefunden");
  return host;
}

// Sagt dem Google-Skript je Paar nur zwei Dinge: Kam seit dem Tag "seit" eine Mail, und wann ging die letzte Mail hin?
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!schluesselPasst(req.headers["x-nachfassen-key"], SCHLUESSEL_HASH)) return res.status(403).json({ error: "Kein Zugriff" });
  let body;
  try {
    body = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) || {};
  } catch {
    return res.status(400).json({ error: "Ungültige Anfrage" });
  }
  const paare = paareLesen(body.paare);
  if (!paare) return res.status(400).json({ error: "Angaben ungültig" });
  const pass = process.env.INFO_MAIL_PASSWORD;
  if (!pass) return res.status(503).json({ error: "Passwort fehlt" });

  let client;
  try {
    client = new ImapFlow({ host: await mailserver(), port: 993, secure: true, auth: { user: POSTFACH, pass }, logger: false, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000 });
    client.on("error", (err) => console.error("Nachfassen: Verbindung:", err.message));
    await client.connect();
    return res.status(200).json({ ok: true, paare: await paarePruefen(client, paare) });
  } catch (err) {
    console.error("Nachfassen fehlgeschlagen:", err.message);
    return res.status(502).json({ error: "Postfach nicht lesbar" });
  } finally {
    if (client) await client.logout().catch(() => client.close());
  }
};
