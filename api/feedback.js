const { germanDate } = require("../lib/booking");
const { linkLesen } = require("../lib/ablauf");
const { feedbackLesen } = require("../lib/feedback");
const { UNGUELTIG, escapeHtml, toNotion, mailAnsBuero } = require("../lib/buero");

const NOTION_NOTE = {
  saved: "Das Feedback steht auch in Notion in der Liste Feedback.",
  tested: "Test: Die Verbindung zu Notion funktioniert. Es wurde nichts eingetragen.",
  failed: "ACHTUNG: Das Feedback steht NICHT in Notion. Bitte übertrage es von Hand.",
  unknown: "ACHTUNG: Das Google-Skript hat nicht klar geantwortet. Bitte prüfe, ob das Feedback in Notion steht und ob es wirklich von diesem Paar kommt."
};

function officeMail(paar, f, notion, prefix) {
  const alarm = notion === "failed" || notion === "unknown";
  const hinweis = NOTION_NOTE[notion];
  const zeilen = [
    ...Object.entries(f.noten).map(([k, v]) => [k, `${v} von 5`]),
    ["Gefallen", f.gefallen],
    ["Besser machen", f.besser],
    ["Veröffentlichen", f.zitat ? "Ja, Worte mit Vornamen auf Website und Instagram" : "Nein, nur für uns"]
  ].filter(([, v]) => v);
  return {
    subject: `${prefix}${alarm ? "Notion prüfen: " : ""}${f.noten.Gesamt <= 2 ? "Nicht zufrieden: " : ""}Feedback ${f.noten.Gesamt} von 5 – ${germanDate(paar.datum)} – ${paar.namen}`,
    text: [hinweis, "", ...zeilen.map(([k, v]) => `${k}: ${v}`)].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1a1813;max-width:620px;margin:0 auto;"><p style="padding:12px 14px;background:${alarm ? "#fbe3df" : "#f1ede4"};font-weight:bold;">${escapeHtml(hinweis)}</p><table cellpadding="7" cellspacing="0" style="border-collapse:collapse;width:100%;">${zeilen
      .map(([k, v]) => `<tr><td style="color:#6b665c;border-bottom:1px solid #e8e3d8;vertical-align:top;width:35%;">${escapeHtml(k)}</td><td style="border-bottom:1px solid #e8e3d8;">${escapeHtml(v)}</td></tr>`)
      .join("")}</table></div>`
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

  const paar = linkLesen(body.token);
  if (!paar) return res.status(403).json({ error: UNGUELTIG });

  const feedback = feedbackLesen(body.antworten);
  if (!feedback) return res.status(400).json({ error: "Wählt bitte bei der ersten Frage eine Zahl aus." });

  const notion = await toNotion({ art: "feedback", token: body.token, test, ...feedback });
  if (notion === "invalid") return res.status(403).json({ error: UNGUELTIG });

  const mailSent = await mailAnsBuero(officeMail(paar, feedback, notion, test ? "[TEST] " : ""));

  // Angekommen ist das Feedback nur, wenn es im Postfach oder sicher in Notion steht
  if (!mailSent && notion !== "saved") return res.status(500).json({ failed: true });
  return res.status(200).json({ ok: true });
};
