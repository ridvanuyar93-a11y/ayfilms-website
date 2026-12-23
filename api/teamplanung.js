// Teamplanung (teamplanung.html): reicht Anfragen an das Google-Skript "AYFILMS Notion-Automationen" weiter, Datei Teamplanung.
// Das Skript prüft den Link, zählt die Plätze und speichert. Dieselbe Web-App wie in api/ablauf.js, nicht geheim.
const SKRIPT = "https://script.google.com/macros/s/AKfycbwdyGxEZVcq55Na2ZWPXWip8zyQhb16O3UmILvaBpVfRFxsPxVDmS7NeDs2vx4zftSj/exec";
const TIMEOUT_MS = 50000;

const FEHLER = {
  "Link ungültig": [403, "Dieser Link gilt nicht mehr. Frag Ridvan nach dem aktuellen Link."],
  voll: [409, "Da war jemand schneller, der Tag ist jetzt voll."],
  eingeteilt: [409, "Du bist an dem Tag schon eingeteilt. Klappt es nicht, ruf bitte Ridvan an."],
  weg: [409, "Für diesen Tag wird niemand mehr gesucht."],
  "zu neu": [409, "Diese Buchung ist noch ganz neu. Versuch es bitte morgen noch einmal."],
  "beschäftigt": [503, "Das hat nicht geklappt. Tippe bitte in einer Minute noch einmal."]
};
const KAPUTT = [502, "Das hat nicht geklappt. Lade die Seite bitte neu und schau, ob deine Antwort da ist."];

function anfrage(body) {
  const token = String(body.token || "");
  if (!/^[\w-]{43}$/.test(token)) return null;
  if (body.aktion !== "antwort") return { art: "team", token, aktion: "lesen" };
  const { wer, tag, wahl } = body;
  if (!/^[a-z]{2,20}$/.test(wer || "") || !/^\d{4}-\d{2}-\d{2}$/.test(tag) || !["ja", "nein", ""].includes(wahl)) return null;
  return { art: "team", token, aktion: "antwort", wer, tag, wahl };
}

module.exports = async function handler(req, res) {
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
    console.error("Teamplanung: keine klare Antwort vom Google-Skript:", err.message);
    return res.status(KAPUTT[0]).json({ error: KAPUTT[1] });
  }
  if (antwort.ok) return res.status(200).json({ ok: true, tage: antwort.tage });
  if (!FEHLER[antwort.error]) console.error("Teamplanung: Google-Skript meldet Fehler:", antwort.error);
  const [status, error] = FEHLER[antwort.error] || KAPUTT;
  return res.status(status).json({ error, tage: antwort.tage });
};
