(function () {
  "use strict";

  // Status aus Notion, so wie ihn das Team liest
  var STATUS = { "Offen": "Neu", "Bereit": "Neu", "Wartet auf Material": "Neu", "Beim Bearbeiter": "In Arbeit", "Review Ridvan": "Fertig, Ridvan schaut es sich an", "Korrektur": "Korrektur" };
  var FALLBACK = "Keine Verbindung. Prüfe dein Internet und versuch es noch einmal.";

  var el = function (id) { return document.getElementById(id); };
  var daten = null, laeuft = "";

  function neu(tagName, klasse, text) {
    var e = document.createElement(tagName);
    if (klasse) e.className = klasse;
    if (text) e.textContent = text;
    return e;
  }
  function datum(tag, mitWochentag) {
    return new Date(tag + "T12:00:00").toLocaleDateString("de-DE", mitWochentag ? { weekday: "short", day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "long", year: "numeric" });
  }
  function heute() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function melden(text, fehler) {
    el("aufgabenMeldung").textContent = text;
    el("aufgabenMeldung").className = "auf-meldung" + (fehler ? " fehler" : "");
  }

  function karte(a) {
    var k = neu("article", "auf-karte"), stand = neu("span", "auf-stand", STATUS[a.status] || a.status);
    stand.setAttribute("data-status", a.status);
    k.appendChild(stand);
    k.appendChild(neu("h3", "", a.titel));
    var d = neu("p", "auf-daten");
    if (a.frist) d.appendChild(neu("span", a.frist < heute() && a.status !== "Review Ridvan" ? "spaet" : "", "Fertig bis " + datum(a.frist)));
    if (a.tag) d.appendChild(document.createTextNode((a.frist ? " · " : "") + "Auftrag vom " + datum(a.tag)));
    if (a.via) d.appendChild(document.createTextNode((a.frist || a.tag ? " · " : "") + "Material über " + a.via));
    if (d.childNodes.length) k.appendChild(d);
    if (a.notiz) k.appendChild(neu("p", "auf-notiz", a.notiz));
    if (a.wuensche && a.wuensche.length) {
      var liste = neu("ul", "auf-wuensche");
      a.wuensche.forEach(function (w) { liste.appendChild(neu("li", w.erledigt ? "erledigt" : "", w.text)); });
      k.appendChild(liste);
    }
    if (/^https:\/\//.test(a.link)) {
      var link = neu("a", "", "Link öffnen");
      link.href = a.link;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      k.appendChild(link);
    }
    var knoepfe = neu("div", "auf-knoepfe");
    // Wer sich vertippt hat, holt eine fertige Aufgabe mit "Doch noch nicht fertig" zurück
    var wahl = a.status === "Review Ridvan" ? [["dran", "Doch noch nicht fertig"]]
      : a.status === "Beim Bearbeiter" ? [["fertig", "Fertig"]] : [["dran", "Bin dran"], ["fertig", "Fertig"]];
    wahl.forEach(function (w) {
      var b = neu("button", "", laeuft === a.id ? "Wird gespeichert …" : w[1]);
      b.type = "button";
      b.disabled = !!laeuft;
      b.setAttribute("data-wahl", w[0]);
      b.setAttribute("aria-label", w[1] + ": " + a.titel);
      b.addEventListener("click", function () { setzen(a, w[0]); });
      knoepfe.appendChild(b);
    });
    k.appendChild(knoepfe);
    return k;
  }

  function zeile(links, klein, rechts) {
    var z = neu("div", "auf-zeile"), l = neu("span", "", links);
    if (klein) l.appendChild(neu("small", "", klein));
    z.appendChild(l);
    z.appendChild(neu("span", "", rechts));
    return z;
  }
  function abschnitt(titel, kinder) {
    var s = neu("section");
    s.appendChild(neu("h2", "", titel));
    kinder.forEach(function (k) { s.appendChild(k); });
    el("aufgabenInhalt").appendChild(s);
  }

  function zeichnen() {
    el("aufgabenInhalt").textContent = "";
    if (!daten) return;
    el("aufgabenTitel").textContent = "Hallo " + daten.name;
    var da = daten.aufgaben.filter(function (a) { return a.da; }), spaeter = daten.aufgaben.filter(function (a) { return !a.da; });
    var offen = da.filter(function (a) { return a.status !== "Review Ridvan"; }), fertig = da.filter(function (a) { return a.status === "Review Ridvan"; });
    abschnitt("Deine Aufgaben", offen.length ? offen.map(karte) : [neu("p", "auf-leer", "Gerade ist nichts offen.")]);
    if (fertig.length) abschnitt("Fertig gemeldet", fertig.map(karte));
    if (daten.einsaetze.length) abschnitt("Deine Einsätze", daten.einsaetze.map(function (e) {
      return zeile(datum(e.tag, true), e.titel + (e.ort ? ", " + e.ort : ""), e.zusage === "Zugesagt" ? "Zugesagt" : e.zusage === "Angefragt" ? "Antwort offen" : "Eingeteilt");
    }));
    if (spaeter.length) abschnitt("Kommt später", spaeter.map(function (a) { return zeile(a.titel, "", a.tag ? datum(a.tag) : ""); }));
  }

  function senden(inhalt) {
    inhalt.token = location.hash.slice(1);
    return fetch("/api/aufgaben", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(inhalt) })
      .then(function (res) { return res.json(); })
      .catch(function () { return { error: FALLBACK }; });
  }
  function uebernehmen(a) {
    if (a.aufgaben) daten = { name: a.name, aufgaben: a.aufgaben, einsaetze: a.einsaetze };
  }

  function laden(leise) {
    if (!leise) melden("Wird geladen …");
    el("aufgabenNochmal").hidden = true;
    return senden({ aktion: "lesen" }).then(function (a) {
      if (laeuft || (leise && !a.ok)) return;
      uebernehmen(a);
      if (!a.ok) daten = null;
      melden(a.ok ? "" : a.error || FALLBACK, !a.ok);
      el("aufgabenNochmal").hidden = !!a.ok;
      zeichnen();
    });
  }

  function setzen(aufgabe, wahl) {
    if (laeuft) return;
    laeuft = aufgabe.id;
    melden("");
    zeichnen();
    senden({ aktion: "status", id: aufgabe.id, wahl: wahl }).then(function (a) {
      laeuft = "";
      uebernehmen(a);
      melden(!a.ok ? a.error || FALLBACK : wahl === "fertig" ? "Danke! Ridvan weiß Bescheid: " + aufgabe.titel : "Gespeichert: " + aufgabe.titel, !a.ok);
      zeichnen();
      el("aufgabenMeldung").scrollIntoView({ block: "center" });
    });
  }

  el("aufgabenNochmal").addEventListener("click", function () { laden(); });
  window.addEventListener("hashchange", function () { daten = null; zeichnen(); laden(); });
  // Wer die Seite später wieder öffnet, sieht den aktuellen Stand
  document.addEventListener("visibilitychange", function () { if (!document.hidden && daten && !laeuft) laden(true); });
  laden();
})();
