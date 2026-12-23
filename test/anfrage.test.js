const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nodemailer = require("nodemailer");
const handler = require("../api/contact");

// Erfundene Daten
const ANFRAGE = { name: "Mia & Ben", email: "test@example.com", phone: "000000", country: "Schweiz", message: "Hallo zusammen" };

async function mailFuer(body) {
  const echt = nodemailer.createTransport;
  let mail;
  nodemailer.createTransport = () => ({ sendMail: async (m) => { mail = m; } });
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json() { return this; } };
  try {
    await handler({ method: "POST", body }, res);
  } finally {
    nodemailer.createTransport = echt;
  }
  assert.equal(res.code, 200);
  return mail;
}

test("Gäste und Begleitung stehen im Mailtext am Anfang der Nachricht", async () => {
  const mail = await mailFuer({ ...ANFRAGE, guests: "250 bis 400", event: "Ganzer Hochzeitstag" });
  assert.ok(mail.text.includes("Land: Schweiz\nNachricht:\nGäste: 250 bis 400\nBegleitung: Ganzer Hochzeitstag\n\nHallo zusammen"));
  assert.match(mail.html, /Gäste<\/td><td>250 bis 400/);
});

test("Ohne Auswahl bleibt die Mail wie bisher, fremde Werte werden verworfen", async () => {
  const ohne = await mailFuer(ANFRAGE);
  assert.ok(ohne.text.includes("Nachricht:\nHallo zusammen"));
  const fremd = await mailFuer({ ...ANFRAGE, guests: "<b>x</b>", event: ["Standesamt"] });
  assert.equal(fremd.text, ohne.text);
  assert.equal(fremd.html, ohne.html);
});

test("Beide Formulare bieten genau die Werte an, die der Server annimmt", async () => {
  const seite = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  for (const [feld, wort] of [["guests", "Gäste"], ["event", "Begleitung"]]) {
    const listen = [...seite.matchAll(new RegExp(`<select[^>]*name="${feld}">([\\s\\S]*?)</select>`, "g"))];
    assert.equal(listen.length, 2);
    for (const [, optionen] of listen) {
      const werte = [...optionen.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(werte.length, 4);
      for (const w of werte) assert.ok((await mailFuer({ ...ANFRAGE, [feld]: w })).text.includes(`${wort}: ${w}`), w);
    }
  }
});
