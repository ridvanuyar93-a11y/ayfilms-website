const { createHash, timingSafeEqual } = require("node:crypto");
const { simpleParser } = require("mailparser");

const TAGE_MAX = 60;
const ADRESSEN_MAX = 300;
const MAILS_MAX = 150;
const TEXT_MAX = 1500;
const BYTES_MAX = 2 * 1024 * 1024;

const norm = (a) => String(a || "").trim().toLowerCase();

function schluesselPasst(schluessel, hash) {
  const ist = createHash("sha256").update(String(schluessel || "")).digest();
  return timingSafeEqual(ist, Buffer.from(hash, "hex"));
}

function adressenLesen(liste) {
  if (!Array.isArray(liste)) return [];
  const gut = liste.map(norm).filter((a) => a.length <= 254 && /^[^\s<>",;]+@[^\s<>",;]+\.[^\s<>",;]+$/.test(a));
  return [...new Set(gut)].slice(0, ADRESSEN_MAX);
}

function tageLesen(wert) {
  const n = Math.floor(Number(wert));
  return n >= 1 ? Math.min(n, TAGE_MAX) : 5;
}

const kuerzen = (t) => (t.length > TEXT_MAX ? `${t.slice(0, TEXT_MAX)} […gekürzt]` : t);
const glatt = (zeilen) => zeilen.join("\n").replace(/\n{3,}/g, "\n\n").trim();

// Nur der eigene Text: ab dem Zitat der ursprünglichen Mail wird abgeschnitten.
// Steht darüber nichts, wurde unter oder im Zitat geantwortet. Dann kommt der Rest ohne die Zitatzeilen.
function eigenerText(text) {
  const zeilen = String(text || "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").replace(/\[?data:image\/[^\s\]]+\]?/g, "").split("\n");
  const start = zeilen.findIndex((z, i) =>
    /^\s*>/.test(z) ||
    /^\s*-{2,}\s*(ursprüngliche nachricht|original message|weitergeleitete nachricht)/i.test(z) ||
    /^\s*(anfang der weitergeleiteten nachricht|begin forwarded message)/i.test(z) ||
    /^\s*(am|on)\b.*\b(schrieb|wrote)\b.*:?\s*$/i.test(z) ||
    (/^\s*(am|on)\b.*\d/i.test(z) && /\b(schrieb|wrote)\b.*:\s*$/i.test(zeilen[i + 1] || "")) ||
    /\btarihinde\b.*(yazdı|şunları yazdı)/i.test(z)
  );
  const oben = glatt(start >= 0 ? zeilen.slice(0, start) : zeilen);
  if (oben || start < 0) return kuerzen(oben);
  const rest = glatt(zeilen.slice(start).filter((z) => !/^\s*>/.test(z)));
  return rest && `[Über dem Zitat steht nichts, hier der Rest der Mail]\n${kuerzen(rest)}`;
}

// Notfalls aus dem HTML-Teil, und wenn alles als Zitat markiert ist, die ganze Mail
async function mailText(mail) {
  const eigen = eigenerText(mail.text);
  if (eigen) return eigen;
  const html = mail.html ? (await simpleParser(Buffer.from(`Content-Type: text/html; charset=utf-8\r\n\r\n${mail.html}`))).text : "";
  const ausHtml = eigenerText(html);
  if (ausHtml) return ausHtml;
  const alles = glatt(String(mail.text || html || "").split("\n").map((z) => z.replace(/^[\s>]+/, "")));
  return alles ? `[Alles ist als Zitat markiert, hier die ganze Mail samt Anfrage]\n${kuerzen(alles)}` : "[kein Text]";
}

function istGesendet(ordner) {
  return ordner.specialUse === "\\Sent" || /(^|[./])(sent|sent messages|sent items|gesendet|gesendete objekte|gesendete elemente)$/i.test(ordner.path);
}

// Öffnet nur die Ordner für Gesendetes, immer schreibgeschützt. Geladen werden nur Mails an Adressen aus der Liste.
async function gesendeteLesen(client, adressen, tage, jetzt = new Date()) {
  const gesucht = new Set(adressen);
  const seit = new Date(jetzt.getTime() - tage * 86400000);
  const ordner = (await client.list()).filter(istGesendet);
  if (!ordner.length) throw new Error("Kein Ordner für Gesendetes gefunden");

  const funde = [];
  const gesehen = new Set();
  let geprueft = 0;
  let mehr = false;
  for (const o of ordner) {
    const sperre = await client.getMailboxLock(o.path, { readOnly: true });
    try {
      const uids = (await client.search({ since: seit }, { uid: true })) || [];
      if (!uids.length) continue;
      geprueft += uids.length;
      const treffer = [];
      for await (const m of client.fetch(uids, { uid: true, envelope: true, size: true }, { uid: true })) {
        const an = [...(m.envelope.to || []), ...(m.envelope.cc || []), ...(m.envelope.bcc || [])].map((x) => norm(x.address));
        const passend = [...new Set(an)].filter((a) => gesucht.has(a));
        if (!passend.length) continue;
        const kennung = m.envelope.messageId || `${o.path}:${m.uid}`;
        if (gesehen.has(kennung)) continue;
        gesehen.add(kennung);
        treffer.push({ uid: m.uid, an: passend, datum: m.envelope.date, betreff: m.envelope.subject || "", size: m.size });
      }
      for (const t of treffer) {
        if (funde.length >= MAILS_MAX) { mehr = true; break; }
        let text = "[Mail mit großem Anhang, Text nicht geladen]";
        if (t.size <= BYTES_MAX) {
          const mail = await client.fetchOne(String(t.uid), { source: true }, { uid: true });
          const inhalt = await simpleParser(mail.source);
          const anhang = inhalt.attachments.map((a) => a.filename || a.contentType);
          text = await mailText(inhalt);
          if (anhang.length) text += `\n[Anhang: ${anhang.join(", ")}]`;
        }
        funde.push({ an: t.an, datum: t.datum, betreff: t.betreff, text });
      }
    } finally {
      sperre.release();
    }
  }
  funde.sort((a, b) => new Date(a.datum) - new Date(b.datum));
  return { ordner: ordner.map((o) => o.path), geprueft, funde, mehr };
}

function bericht({ ordner, geprueft, funde, mehr }, tage) {
  const wann = (d) => new Date(d).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" });
  const kopf = [
    `Automatischer Abgleich: gesendete Antworten der letzten ${tage} Tage an Paare aus der Liste "Anfragen".`,
    `Ordner: ${ordner.join(", ")}. Gesendete Mails geprüft: ${geprueft}. Davon an Paare aus der Liste: ${funde.length}.`
  ];
  if (mehr) kopf.push("ACHTUNG: Es gab noch mehr passende Mails, sie fehlen hier.");
  const teile = funde.map((f, i) => [`=== ${i + 1} ===`, `An: ${f.an.join(", ")}`, `Am: ${wann(f.datum)}`, `Betreff: ${f.betreff}`, "", f.text].join("\n"));
  return { subject: `AYFILMS: Abgleich gesendete Mails, ${funde.length} gefunden`, text: [kopf.join("\n"), ...teile].join("\n\n") };
}

module.exports = { schluesselPasst, adressenLesen, tageLesen, eigenerText, mailText, gesendeteLesen, bericht };
