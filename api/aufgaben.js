// Aufgabenseite (aufgaben.html): reicht Anfragen an das Google-Skript "AYFILMS Notion-Automationen" weiter, Datei Aufgabenseite.
// Das Skript prüft den Link und gibt nur Aufgaben und Einsätze dieser Person heraus. Dieselbe Web-App wie in api/ablauf.js, nicht geheim.
const SKRIPT = "https://script.google.com/macros/s/AKfycbwdyGxEZVcq55Na2ZWPXWip8zyQhb16O3UmILvaBpVfRFxsPxVDmS7NeDs2vx4zftSj/exec";
const TIMEOUT_MS = 50000;

const FEHLER = {
  "Link ungültig": [403, "Dieser Link gilt nicht mehr. Frag Ridvan nach deinem aktuellen Link."],
  weg: [409, "Diese Aufgabe ist nicht mehr offen oder jetzt bei jemand anderem."]
};
const KAPUTT = [502, "Das hat nicht geklappt. Lade die Seite bitte neu und schau, ob alles stimmt."];

function anfrage(body) {
  const token = String(body.token || "");
  if (!/^[\w-]{43}$/.test(token)) return null;
  if (body.aktion !== "status") return { art: "aufgaben", token, aktion: "lesen" };
  const { id, wahl } = body;
  if (!/^[0-9a-f]{32}$/.test(id || "") || !["dran", "fertig"].includes(wahl)) return null;
  return { art: "aufgaben", token, aktion: "status", id, wahl };
}

const inhalt = ({ name, aufgaben, einsaetze }) => ({ name, aufgaben, einsaetze });

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  let daten;
  try {
    daten = anfrage((typeof req.body === "string" ? JSON.parse(req.body) : req.body) || {});
  } catch {
    daten = null;
  }
  if (!daten) return res.status(403).json({ error: FEHLER["Link ungültig"][1] });

  // Alles außer der Live-Seite ist Test und speichert nichts
  const test = process.env.VERCEL_ENV !== "production";
  let antwort;
  try {
    const r = await fetch(SKRIPT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...daten, test }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    antwort = JSON.parse(await r.text());
  } catch (err) {
    console.error("Aufgabenseite: keine klare Antwort vom Google-Skript:", err.message);
    return res.status(KAPUTT[0]).json({ error: KAPUTT[1] });
  }
  if (antwort.ok && Array.isArray(antwort.aufgaben)) return res.status(200).json({ ok: true, ...inhalt(antwort) });
  if (!FEHLER[antwort.error]) console.error("Aufgabenseite: Google-Skript meldet Fehler:", antwort.error);
  const [status, error] = FEHLER[antwort.error] || KAPUTT;
  return res.status(status).json({ error, ...inhalt(antwort) });
};
