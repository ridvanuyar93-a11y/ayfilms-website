// Lese-Funktionen aus dem Zapier-Workflow "Neue Buchung → Projekt mit Aufgaben" (Stand 21.12.2026).
// Bei Änderungen dort hier nachziehen: Die Tests prüfen damit, dass Notion alle Felder findet.
function cleanHtml(s) {
  return s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ");
}

function field(desc, ...keys) {
  const lines = desc.split("\n").map((l) => l.trim());
  for (const key of keys) {
    const k = key.toLowerCase();
    for (let i = 0; i < lines.length; i++) {
      const low = lines[i].toLowerCase();
      if (low.startsWith(k + ":")) {
        const v = lines[i].slice(key.length + 1).trim();
        if (v) return v;
      }
      if (low === k && i + 1 < lines.length && lines[i + 1]) return lines[i + 1];
    }
  }
  return "";
}

function toNumber(s) {
  const t = s.replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/\b(paket|option|package)\s*(nr\.?\s*)?\d{1,2}(?![.,'’‘´`\u00a0 ]?\d)/gi, " ");
  const found = t.match(/[1-9]\d{0,2}(?:[.,'’‘´`\u00a0\u202f ]\d{3})+(?!\d)(?:[.,]\d{1,2}(?!\d))?|\d+(?:[.,]\d{1,2}(?!\d))?/g) ?? [];
  const nums = found
    .map((raw) => {
      const dec = raw.match(/[.,](\d{1,2})$/);
      const whole = (dec ? raw.slice(0, -dec[0].length) : raw).replace(/\D/g, "");
      return parseFloat(dec ? `${whole}.${dec[1]}` : whole);
    })
    .filter((n) => Number.isFinite(n));
  return nums.find((n) => n >= 100) ?? nums[0] ?? null;
}

function bookedAddons(text) {
  const t = text.toLowerCase();
  const out = [];
  if (/wedding\s?film|hochzeitsfilm|langfilm|langversion/.test(t)) out.push("Weddingfilm");
  if (/teaser/.test(t)) out.push("Teaser");
  if (/album|fotobuch/.test(t)) out.push("Album");
  if (/interview/.test(t)) out.push("Interviewfilm");
  return out;
}

function anlassOf(text) {
  const t = text.toLowerCase();
  if (t.includes("henna") || t.includes("kına") || t.includes("kina")) return "Henna";
  if (t.includes("söz") || t.includes("soz") || t.includes("verlob") || t.includes("nişan") || t.includes("nisan")) return "Söz / Verlobung";
  if (t.includes("standesamt")) return "Standesamt";
  if (t.includes("hochzeit") || t.includes("wedding") || t.includes("düğün")) return "Hochzeit";
  return "Sonstiges";
}

module.exports = { cleanHtml, field, toNumber, bookedAddons, anlassOf };
