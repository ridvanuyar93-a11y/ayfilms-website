const { adressenLesen } = require("./antworten");

const PAARE_MAX = 20;
const TAGE_MAX = 120;

// Alles oder nichts: Eine kaputte Angabe soll nie als "hat nicht geantwortet" gelten.
function paareLesen(liste, jetzt = new Date()) {
  if (!Array.isArray(liste) || !liste.length || liste.length > PAARE_MAX) return null;
  const paare = liste.map((p) => {
    const [email] = adressenLesen([p && p.email]);
    const seit = new Date(`${p && p.seit}T00:00:00Z`);
    const alter = (jetzt - seit) / 86400000;
    return email && alter >= 0 && alter <= TAGE_MAX ? { email, seit } : null;
  });
  return paare.includes(null) ? null : paare;
}

const istGesendet = (o) => o.specialUse === "\\Sent" || /(^|[./])(sent|sent messages|sent items|gesendet|gesendete objekte|gesendete elemente)$/i.test(o.path);
const istEntwurf = (o) => o.specialUse === "\\Drafts" || /(^|[./])(drafts|entwürfe)$/i.test(o.path);
const lesbar = (o) => !(o.flags && (o.flags.has("\\Noselect") || o.flags.has("\\NonExistent")));

// Fragt den Mailserver nur, OB es Mails von oder an ein Paar gibt. Betreff und Text werden nie geladen.
// Geschaut wird auch in Archiv, Spam und Papierkorb, damit eine verschobene Antwort nicht fehlt.
async function paarePruefen(client, paare) {
  const ordner = (await client.list()).filter((o) => lesbar(o) && !istEntwurf(o));
  if (!ordner.some(istGesendet) || !ordner.some((o) => /^inbox$/i.test(o.path))) throw new Error("Posteingang oder Gesendet nicht gefunden");
  const ergebnis = paare.map(() => ({ antwort: false, gesendet: null }));
  for (const o of ordner) {
    const sperre = await client.getMailboxLock(o.path, { readOnly: true });
    try {
      for (const [i, p] of paare.entries()) {
        const gesendet = istGesendet(o);
        const uids = await client.search({ since: p.seit, [gesendet ? "to" : "from"]: p.email }, { uid: true });
        if (!Array.isArray(uids)) throw new Error("Suche fehlgeschlagen");
        if (!uids.length) continue;
        if (!gesendet) { ergebnis[i].antwort = true; continue; }
        for await (const m of client.fetch(uids, { uid: true, internalDate: true }, { uid: true })) {
          const am = new Date(m.internalDate).toISOString();
          if (!ergebnis[i].gesendet || am > ergebnis[i].gesendet) ergebnis[i].gesendet = am;
        }
      }
    } finally {
      sperre.release();
    }
  }
  return ergebnis;
}

module.exports = { paareLesen, paarePruefen };
