/**
 * AYFILMS: trägt Buchungen vom Formular auf ayfilms.de in den Google Kalender ein.
 * Eigenes Skript-Projekt, unabhängig vom Google-Formular.
 * Das Kennwort steht NICHT hier, sondern in Projekteinstellungen > Skripteigenschaften > SECRET.
 */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty("SECRET");
    if (!secret || data.secret !== secret) return answer({ ok: false, error: "Kennwort falsch" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) || !data.title || !data.id) {
      return answer({ ok: false, error: "Angaben unvollständig" });
    }

    var calendar = CalendarApp.getDefaultCalendar();
    if (data.test) return answer({ ok: true, tested: true, calendar: calendar.getName() });

    // Dieselbe Buchung nie doppelt eintragen, auch wenn jemand zweimal auf Absenden tippt
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var start = Utilities.parseDate(data.date + " 12:00", "Europe/Berlin", "yyyy-MM-dd HH:mm");
      var end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
      var same = calendar.getEvents(start, end).filter(function (ev) {
        return ev.getTag("buchung") === data.id;
      });
      if (same.length) return answer({ ok: true, duplicate: true });

      var event = calendar.createEvent(data.title, start, end, {
        description: data.description || "",
        location: data.location || ""
      });
      // Der Termin steht schon; ohne Markierung wird nur eine doppelte Buchung nicht mehr erkannt
      try { event.setTag("buchung", data.id); } catch (err) { console.error(err); }
      return answer({ ok: true });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return answer({ ok: false, error: String(err) });
  }
}

function answer(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Einmal von Hand starten: erlaubt den Zugriff auf den Kalender und legt das Kennwort SECRET an,
 * falls es noch fehlt. Trägt keinen Termin ein.
 */
function einrichten() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty("SECRET")) {
    props.setProperty("SECRET", (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""));
  }
  Logger.log("Verbunden mit Kalender: " + CalendarApp.getDefaultCalendar().getName());
  Logger.log("Kennwort angelegt, zu finden unter Projekteinstellungen > Skripteigenschaften.");
}
