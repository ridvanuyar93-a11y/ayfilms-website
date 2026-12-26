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

**Wird das Passwort des Google-Kontos geändert, löscht Google das App-Passwort.** Dann verschickt die Website keine
Mails mehr. Neues App-Passwort anlegen, bei `GMAIL_APP_PASSWORD` für Production und Preview eintragen, neu deployen.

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
  `img/ridvan-2.jpg` (Einzelporträt) eingebunden. Sobald das Pärchenfoto vorliegt,
  einfach als `img/ridvan-2.jpg` ersetzen (neuer Dateiname wegen Bild-Cache, Seitenverhältnis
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
Das Google-Skript „AYFILMS Notion-Automationen“ übernimmt den neuen Termin danach nach Notion. Die Feldnamen in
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

Bei Vercel ist dafür nichts Neues einzutragen. Das Kennwort für die Links liegt nur in den Skripteigenschaften
(`ABLAUF_SECRET`), das Skript prüft damit jeden Link. Ändert sich die Adresse der Web-App, muss sie in `api/ablauf.js` angepasst werden.

Testversionen schreiben nichts in Notion und setzen [TEST] in den Betreff, verschicken aber echte E-Mails ans Büro.
Einen Testlink mit einem erfundenen Paar schickt die Funktion `nachrichtenBeispiel` im Google-Skript.

## 7. Abgleich gesendeter Mails (api/antworten.js)

Liest im Postfach info@ayfilms.de (netcup) nur die Ordner für Gesendetes, schreibgeschützt, und lädt nur Mails an
die übergebenen Adressen von Paaren. Der Fund geht als E-Mail ausschließlich an `GMAIL_USER`, die Schnittstelle
selbst gibt nur die Anzahl zurück, nie Inhalte. Ohne Fund gibt es keine E-Mail. Aufgerufen wird sie jede Nacht von
Claude, um Absagen in Notion einzutragen.

Bei Vercel nötig: `INFO_MAIL_PASSWORD` = Passwort des Postfachs info@ayfilms.de (nur Production). Zum Abschalten
die Variable löschen und neu bereitstellen. Der Schlüssel zum Aufrufen steht nicht im Code, dort liegt nur seine
Prüfsumme (`SCHLUESSEL_HASH`).

## 8. Paketseiten

`/pakete`, `/pakete-schweiz` und `/pakete-standesamt` ersetzen die Paketlisten aus Google Drive. Die kurzen Adressen
stehen in `vercel.json`. `/pakete` und `/pakete-standesamt` sind über Reiter oben verbunden. Die Schweizer Seite
ist absichtlich nirgends verlinkt, weil dort andere Preise gelten. Alle drei sind nicht im Menü und für Suchmaschinen
gesperrt (noindex). Preise stehen je Paket zweimal auf der Seite:
in der Übersicht unter dem Titelbild und im Paket selbst.

## 9. Teamplanung (teamplanung.html)

Dieselbe Seite, zwei Links (`teamplanung.html#<Unterschrift>`). Gelb heißt frei, und Gelb tippt man an.

- Link für die Gruppe: Can, Fevzi und Furkan wählen einmal ihren Namen und tippen an, an welchen Tagen sie können. Das geht,
  solange an dem Tag noch ein Auftrag frei ist, egal wie viele sich schon gemeldet haben. Sie sehen nur Datum, Zahl der Aufträge und wer eingeplant ist, keine Kundendaten.
- Ridvans eigener Link: zeigt zusätzlich Paare und Orte (`chef`, `liste`). Ein Tipp auf einen Auftrag teilt ein, tauscht oder macht
  wieder frei. Das steht sofort in Notion ("Einsätze"), die Kalender-Einladung verschickt danach das Skript. Nie weitergeben.

Welche Ansicht erscheint, entscheidet das Google-Skript "AYFILMS Notion-Automationen" (Datei `Teamplanung`) anhand des Links.
`api/teamplanung.js` reicht nur weiter. Neue Teamleiter in `TEAM_LEITER` (Skript) und `NAMEN` (`js/teamplanung.js`) eintragen, dazu eine
Farbe in `css/teamplanung.css`. Neue Links machen `teamLinkErneuern` (Gruppe) und `teamChefLinkErneuern` (Ridvan) im Skript, der alte gilt
dann nicht mehr. Testversionen speichern nichts.

## 10. Änderungswünsche (aenderungen.html)

Mit der Liefernachricht bekommt jedes Paar einen Link `aenderungen.html#...`, aufgebaut und geprüft wie beim Fragebogen
(Abschnitt 6). Die Wünsche gehen über `api/aenderungen.js` an das Google-Skript (Datei `Aenderungen`). Dort entsteht je Film
oder Galerie eine Aufgabe in der Notion-Liste "Aufgaben" (Typ "Änderung"; Fotogalerie und Album gehen an Alanur, alles andere an Ridvan; zu sehen auf der Notion-Seite "Reklamationen"). Zusätzlich geht eine
E-Mail ans Büro. Im Link steht auch die Frist (4 Wochen ab der Liefernachricht, `AENDERUNG_TAGE` im Google-Skript). Danach
nimmt die Seite nichts mehr an und verweist auf info@ayfilms.de. Die Seite gibt nie gespeicherte Wünsche aus. Der Entwurf liegt bis zum Absenden nur im Browser.

Für Kunden, die direkt schreiben, gibt es einen allgemeinen Link `aenderungen.html#offen.<Unterschrift>`, für alle gleich und
ohne Frist. Namen und Datum trägt der Kunde selbst ein, das Skript sucht dazu das Projekt. Der Link steht oben auf der
Notion-Seite "Reklamationen" (`aenderungOffenLink` zeigt ihn, `aenderungOffenErneuern` macht den alten ungültig).

Die Auswahl (Highlightfilm, Hochzeitsfilm ...) steht in `lib/aenderungen.js` und in `js/aenderungen.js`.

## 11. Feedback (feedback.html)

Nach der Lieferung bekommt ein Paar eine Mail mit einem Link `feedback.html#...`, aufgebaut und geprüft wie beim
Fragebogen (Abschnitt 6). Dahinter steht bei anderen Anlässen `/v` (Verlobung) oder `/x` (kein Glückwunsch).
Die Antworten gehen über `api/feedback.js` an das Google-Skript (Datei `Feedback`), dort entsteht eine Zeile in der
Notion-Liste "Feedback". Zusätzlich geht eine E-Mail ans Büro.

Die Mail darf nur an Paare gehen, die zugestimmt haben: freiwilliges Häkchen in `buchung.html`, `ablauf.html` und
`aenderungen.html`. Der Wortlaut steht in `lib/feedback.js` und wird mit der Zustimmung in Notion gespeichert. Bei einer
Buchung steht sie als "Feedback erlaubt" im Kalendertermin. Der Google-Knopf auf der Danke-Seite erscheint, sobald
`GOOGLE_LINK` in `js/feedback.js` eingetragen ist, und zwar für jedes Paar, egal mit welchen Noten. Noch hat Ayfilms
keinen Google-Eintrag mit Bewertungen (Stand 23.12.2026).

## 12. Nachfrage nach fünf Tagen (api/nachfassen.js)

Das Google-Skript "AYFILMS Notion-Automationen" (Datei `Nachfassen`) fragt Paare fünf Tage nach unserer Antwort einmal kurz nach.
Vorher fragt es hier je Paar: Kam seit der Anfrage eine Mail an info@ayfilms.de, und wann ging die letzte Mail an das Paar?
Dafür werden die Ordner schreibgeschützt durchsucht (ohne Entwürfe). Betreff und Text werden nie geladen, zurück gehen nur
Ja oder Nein und ein Datum. Klappt das nicht, verschickt das Skript nichts.

Nötig ist `INFO_MAIL_PASSWORD` (siehe 7.). Der Schlüssel liegt nur in den Skripteigenschaften (`NACHFASSEN_SCHLUESSEL`),
im Code steht seine Prüfsumme. Abschalten: `nachfassenAnhalten` im Google-Skript.

## 13. Eigene Aufgabenseite (aufgaben.html)

Fevzi, Mirac und Alanur haben je einen eigenen Link: `aufgaben.html#<Unterschrift>`. Jeder sieht nur seine offenen Aufgaben
(Notion-Liste "Aufgaben", Feld "Zuständig") und seine kommenden Einsätze, nie Rechnungen, Preise, Kontaktdaten oder die
Aufgaben der anderen. "Bin dran" setzt den Status auf "Beim Bearbeiter", "Fertig" auf "Review Ridvan" und schickt Ridvan eine Mail.

Prüfen, Auswählen und Speichern macht das Google-Skript "AYFILMS Notion-Automationen" (Datei `Aufgabenseite`),
`api/aufgaben.js` reicht nur weiter. Das Skript meldet neue Aufgaben auch per Mail. Neue Leute in `AUFGABEN_LEUTE` eintragen.
`aufgabenLinks` zeigt die Links, `aufgabenLinkNeu...` macht einen neuen, der alte gilt dann nicht mehr. Testversionen speichern nichts.

## Projektstruktur

```
index.html          Hauptseite
impressum.html       Impressum (Platzhalter)
datenschutz.html      Datenschutzerklärung (Platzhalter)
css/style.css        Gesamtes Styling
css/fonts.css        Schriften (liegen in fonts/, nicht von Google laden)
js/main.js           Navigation, Lightbox, Formular-Logik
img/                 Fotos (Galerie, Hero-Poster, Bewertungs-Screenshot)
videos/hero.mp4       Komprimiertes Hero-/Reel-Video
api/contact.js        Serverless Function fürs Kontaktformular
```
