# ayfilms Website — Deploy-Anleitung

## 1. Erstes Deploy auf Vercel

```bash
cd "ayfilms website"
npx vercel login
npx vercel --prod
```

Beim ersten Mal fragt Vercel nach Projektname etc. — einfach bestätigen.
Danach bekommst du eine `*.vercel.app`-URL zum Testen.

## 2. Kontaktformular aktivieren (WICHTIG)

Das Formular verschickt Mails über ein Gmail-Konto (nodemailer). Dafür braucht ihr
ein **App-Passwort** für das Gmail-Konto, von dem aus die Mails verschickt werden
(Anfragen gehen standardmäßig an dieses Gmail-Konto selbst; optional
mit der Variable `CONTACT_TO` an eine andere Adresse):

1. Auf [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords)
   ein App-Passwort erstellen (2FA muss dafür aktiv sein).
2. In Vercel → Projekt → Settings → Environment Variables zwei Variablen anlegen:
   - `GMAIL_USER` = die Gmail-Adresse, die versendet
   - `GMAIL_APP_PASSWORD` = das generierte App-Passwort (16 Zeichen, ohne Leerzeichen)
3. Neu deployen (`npx vercel --prod`), damit die Variablen greifen.

Ohne diese zwei Variablen gibt das Formular einen Fehler zurück — die Seite selbst
funktioniert trotzdem ganz normal.

## 3. Domain verbinden (ayfilms.de bei netcup)

1. Vercel Dashboard → Projekt → Settings → Domains → `ayfilms.de` hinzufügen
   (auch `www.ayfilms.de` mit anlegen lassen).
2. Vercel zeigt euch einen A-Eintrag (für `@`) und einen CNAME (für `www`) an.
3. Im netcup Customer Control Panel → Domains → ayfilms.de → DNS:
   genau diese beiden Werte eintragen. MX-Einträge (Mail) unangetastet lassen.
4. Warten, bis Vercel bei der Domain einen grünen Haken zeigt — SSL wird automatisch
   eingerichtet.

## 4. Noch offen / To-Do

- **Foto "Über uns"**: Es sollte durch ein Foto von Ridvan mit seiner Frau ersetzt
  werden — das Foto ist aber noch nicht angekommen. Aktuell ist weiterhin
  `img/ridvan.jpg` (Einzelporträt) eingebunden. Sobald das Pärchenfoto vorliegt,
  einfach als `img/ridvan.jpg` ersetzen (gleicher Dateiname, Seitenverhältnis
  ca. 4:5 ideal).
- **Umsatzsteuer-ID**: Falls vorhanden, in `impressum.html` unter „Umsatzsteuer-ID"
  ergänzen (aktuell offen gelassen).

Erledigt: Impressum & Datenschutz sind mit den echten Angaben befüllt, der
Logo-Schriftzug ist auf Textbasis (Cormorant Garamond) umgesetzt, die Galerie
croppt keine Fotos mehr (Hochkant bleibt hochkant, Querformat bleibt quer),
alle Anfragen/Kontakt-Links zeigen auf info@ayfilms.de, und die Film-Sektion
spielt jetzt das echte Hochzeitsfilm-Video von YouTube (https://youtu.be/wph0LGFXtzM)
per Klick auf den Play-Button ab, mit einer schlichten "Film"-Überschrift darüber.

## 5. Buchungsformular (buchung.html)

Ablauf beim Absenden: Termin in den Google Kalender (über das Skript
`google/buchung-kalender.gs`), E-Mail an info@ayfilms.de und an `GMAIL_USER`, Bestätigung an das Paar.
Zapier übernimmt den neuen Termin danach wie bisher nach Notion. Die Feldnamen in
`lib/booking.js` deshalb nicht umbenennen.

Verschickt wird über Gmail, Antworten gehen an info@ayfilms.de. Nicht auf das netcup-Postfach
umstellen: Outlook lehnt Mails von dort ab (Sperrliste S3150, getestet am 22.12.2026).
Zusätzlich zu den Gmail-Variablen braucht Vercel:
- `BOOKING_CALENDAR_URL` = Web-App-Adresse des Google-Skripts "AYFILMS Buchung zu Kalender" (endet auf `/exec`)
- `BOOKING_CALENDAR_SECRET` = Wert der Skripteigenschaft `SECRET` (legt die Funktion `einrichten` im Skript an)

Geänderte Werte gelten bei Vercel erst nach einer neuen Bereitstellung.

Testversionen (Vercel Preview) tragen keinen Termin ein und schreiben [TEST] in den
Betreff, verschicken aber echte E-Mails. Tests: `npm install && npm test`

## 6. Fragebogen zum Ablauf (ablauf.html)

Jedes Paar bekommt einen eigenen Link: `ablauf.html#<Kennung>.<Namen und Datum>.<Unterschrift>`. Ohne gültige
Unterschrift nimmt die Seite nichts an. Sie gibt nie gespeicherte Antworten aus. Die Links baut das Google-Skript
"AYFILMS Notion-Automationen" (Datei `Nachrichten`), dort landen auch die Antworten und werden ins Projekt in
Notion geschrieben. Zusätzlich geht eine E-Mail an info@ayfilms.de und an `GMAIL_USER`.

Vercel braucht dafür:
- `ABLAUF_URL` = Web-App-Adresse des Google-Skripts (endet auf `/exec`)
- `ABLAUF_SECRET` = Wert der Skripteigenschaft `ABLAUF_SECRET`

Testversionen schreiben nichts in Notion und setzen [TEST] in den Betreff, verschicken aber echte E-Mails ans Büro.
Ohne `ABLAUF_SECRET` gilt in Testversionen dieser Link mit einem erfundenen Paar:
`ablauf.html#00000000000000000000000000000000.TWlyYSAmIEthYW58MjAyNy0wNi0xMg.dJ6Y8nWcq1kf2IpTiiVS8b3ickOhNnmKFp4QVXLYI8I`

## Projektstruktur

```
index.html          Hauptseite
impressum.html       Impressum (Platzhalter)
datenschutz.html      Datenschutzerklärung (Platzhalter)
css/style.css        Gesamtes Styling
js/main.js           Navigation, Lightbox, Formular-Logik
img/                 Fotos (Galerie, Hero-Poster, Bewertungs-Screenshot)
videos/hero.mp4       Komprimiertes Hero-/Reel-Video
api/contact.js        Serverless Function fürs Kontaktformular
```
