const { germanDate } = require("../lib/booking");
const { linkLesen, istOffen, angabenLesen, abgelaufen, WERKE, wuenscheLesen } = require("../lib/aenderungen");
const { ERLAUBNIS } = require("../lib/feedback");
const { UNGUELTIG, escapeHtml, toNotion, mailAnsBuero } = require("../lib/buero");

const NOTION_NOTE = {
  saved: "Die Wünsche stehen in Notion auf der Seite Reklamationen.",
  tested: "Test: Die Verbindung zu Notion funktioniert. Es wurde nichts eingetragen.",
  failed: "ACHTUNG: Die Wünsche stehen nicht oder nicht vollständig in Notion. Bitte übertrage sie von Hand.",
  unknown: "ACHTUNG: Das Google-Skript hat nicht klar geantwortet. Bitte prüfe, ob die Wünsche in Notion stehen und ob sie wirklich von diesem Paar kommen."
};

const SELBST = "Das kam über den allgemeinen Link. Namen und Datum hat der Kunde selbst eingetragen.";

function officeMail(paar, wuensche, notion, prefix) {
  const alarm = notion === "failed" || notion === "unknown";
  const hinweis = NOTION_NOTE[notion];
  const gruppen = WERKE.map((werk) => [werk, wuensche.filter((w) => w.werk === werk)]).filter(([, liste]) => liste.length);
  return {
    subject: `${prefix}${alarm ? "Notion prüfen: " : ""}Änderungswünsche – ${germanDate(paar.datum)} – ${paar.namen}`,
    text: [hinweis, ...(paar.id ? [] : [SELBST]), ...gruppen.flatMap(([werk, liste]) => ["", werk, ...liste.map((w) => `- ${w.stelle ? w.stelle + ": " : ""}${w.text}`)])].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1a1813;max-width:620px;margin:0 auto;"><p style="padding:12px 14px;background:${alarm ? "#fbe3df" : "#f1ede4"};font-weight:bold;">${escapeHtml(hinweis)}</p>${paar.id ? "" : `<p>${SELBST}</p>`}${gruppen
      .map(([werk, liste]) => `<h2 style="font-family:Georgia,serif;font-weight:normal;font-size:21px;margin:26px 0 8px;">${escapeHtml(werk)}</h2><ul style="padding-left:20px;margin:0;">${liste
        .map((w) => `<li style="margin-bottom:8px;">${w.stelle ? `<b>${escapeHtml(w.stelle)}</b> ` : ""}${escapeHtml(w.text)}</li>`).join("")}</ul>`)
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

  // Alles außer der Live-Seite ist Test: nichts in Notion, Betreff mit [TEST]
  const test = process.env.VERCEL_ENV !== "production";

  const offen = istOffen(body.token);
  const paar = offen ? angabenLesen(body) : linkLesen(body.token);
  if (!paar && offen) return res.status(400).json({ error: "Tragt bitte eure Namen und das Datum eurer Feier ein." });
  if (!paar) return res.status(403).json({ error: UNGUELTIG });

  if (abgelaufen(paar.frist)) return res.status(410).json({ error: "Die Zeit für Änderungswünsche ist abgelaufen. Schreibt uns bitte an info@ayfilms.de." });

  const wuensche = wuenscheLesen(body.wuensche);
  if (!wuensche.length) return res.status(400).json({ error: "Bitte beschreibt mindestens einen Wunsch." });

  const notion = await toNotion({ art: "aenderung", token: body.token, test, wuensche, ...(offen && { namen: paar.namen, datum: paar.datum }), ...(body.feedback === true && { erlaubnis: ERLAUBNIS }) });
  if (notion === "invalid") return res.status(403).json({ error: UNGUELTIG });

  const mailSent = await mailAnsBuero(officeMail(paar, wuensche, notion, test ? "[TEST] " : ""));

  // Angekommen sind die Wünsche nur, wenn sie im Postfach oder sicher in Notion stehen
  if (!mailSent && notion !== "saved") return res.status(500).json({ failed: true });
  return res.status(200).json({ ok: true });
};
