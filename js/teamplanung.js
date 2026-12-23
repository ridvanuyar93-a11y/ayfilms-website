(function () {
  "use strict";

  // Dieselben Kürzel wie TEAM_LEITER im Google-Skript, Datei Teamplanung
  var NAMEN = { ridvan: "Ridvan", can: "Can", fevzi: "Fevzi", furkan: "Furkan" };
  var TEXT = { ja: "kann", nein: "kann nicht", eingeteilt: "eingeteilt", angefragt: "angefragt" };
  var MERKER = "ayfilms-team-name";
  var FALLBACK = "Keine Verbindung. Prüfe dein Internet und versuch es noch einmal.";

  var el = function (id) { return document.getElementById(id); };
  var tage = [], ich = "", monat = "", planMonat = "", laeuft = {}, kette = Promise.resolve();

  try { ich = NAMEN[localStorage.getItem(MERKER)] ? localStorage.getItem(MERKER) : ""; } catch (e) { /* ohne Speicher wählt man den Namen jedes Mal */ }

  function datum(tag, optionen) { return new Date(tag + "T12:00:00").toLocaleDateString("de-DE", optionen); }
  function kurz(tag) { return datum(tag, { weekday: "short" }).replace(".", "") + " " + datum(tag, { day: "numeric" }) + "."; }
  function drin(t) { return Object.keys(t.stand).filter(function (k) { return ["ja", "eingeteilt", "angefragt"].indexOf(t.stand[k]) >= 0; }); }
  function frei(t) { return Math.max(0, t.plaetze - drin(t).length); }
  function voll(t) { return !frei(t) && (!ich || drin(t).indexOf(ich) < 0); }
  function imMonat(m) { return tage.filter(function (t) { return t.tag.slice(0, 7) === m; }); }
  function offen(m) { return imMonat(m).filter(function (t) { return (!t.stand[ich] || t.stand[ich] === "angefragt") && !voll(t); }).length; }

  function neu(tagName, klasse, text) {
    var e = document.createElement(tagName);
    if (klasse) e.className = klasse;
    if (text) e.textContent = text;
    return e;
  }
  function knopf(text, id, gedrueckt, klick) {
    var b = neu("button", "", text);
    b.type = "button";
    b.id = id;
    b.setAttribute("aria-pressed", String(gedrueckt));
    b.addEventListener("click", klick);
    return b;
  }
  function fuellen(ziel, kinder) {
    ziel.textContent = "";
    kinder.forEach(function (k) { ziel.appendChild(k); });
  }
  function melden(text, fehler) {
    el("teamMeldung").textContent = text;
    el("teamMeldung").className = "team-meldung" + (fehler ? " fehler" : "");
  }

  function zeile(t) {
    var z = neu("div", "team-tag"), n = frei(t);
    z.setAttribute("aria-busy", String(!!laeuft[t.tag]));
    z.appendChild(neu("b", "", kurz(t.tag)));
    var zahl = neu("span", "team-zahl", t.auftraege + (t.auftraege === 1 ? " Auftrag" : " Aufträge"));
    zahl.appendChild(neu("small", "", n ? n + (n === 1 ? " Platz frei" : " Plätze frei") : "alle Plätze weg"));
    z.appendChild(zahl);
    if (ich && t.stand[ich] === "eingeteilt") z.appendChild(neu("span", "team-fest", "Eingeteilt"));
    else if (voll(t)) z.appendChild(neu("span", "team-voll", "Voll"));
    else {
      var gruppe = neu("div", "team-knoepfe");
      gruppe.setAttribute("role", "group");
      gruppe.setAttribute("aria-label", datum(t.tag, { weekday: "long", day: "numeric", month: "long" }));
      [["ja", "Kann"], ["nein", "Kann nicht"]].forEach(function (w) {
        var b = knopf(w[1], w[0] + "-" + t.tag, !!ich && t.stand[ich] === w[0], function () { antworten(t.tag, w[0]); });
        b.setAttribute("data-wahl", w[0]);
        gruppe.appendChild(b);
      });
      z.appendChild(gruppe);
    }
    var andere = Object.keys(NAMEN).filter(function (k) { return k !== ich && t.stand[k]; })
      .map(function (k) { return NAMEN[k] + " " + TEXT[t.stand[k]]; }).join(", ");
    if (andere) z.appendChild(neu("span", "team-andere", andere));
    return z;
  }

  // Wer in Notion schon als Teamleiter eingetragen ist, unabhängig von den Antworten oben. Jeder Auftrag ist ein Feld.
  function planTag(t) {
    var z = neu("div", "team-plantag"), links = neu("div", "team-datum"), felder = neu("ul", "team-felder");
    links.appendChild(neu("span", "", datum(t.tag, { weekday: "short" }).replace(".", "")));
    links.appendChild(neu("b", "", datum(t.tag, { day: "numeric" })));
    z.appendChild(links);
    Object.keys(NAMEN).filter(function (k) { return t.geplant[k]; }).forEach(function (k) {
      var fest = t.geplant[k] === "eingeteilt", feld = neu("li", "team-feld " + k + (fest ? "" : " wartet"), NAMEN[k]);
      if (!fest) feld.appendChild(neu("small", "", "angefragt"));
      felder.appendChild(feld);
    });
    for (var i = 0; i < t.offen; i++) felder.appendChild(neu("li", "team-feld frei", "frei"));
    z.appendChild(felder);
    return z;
  }

  function uebersicht(monate) {
    if (monate.indexOf(planMonat) < 0) planMonat = monat;
    var i = monate.indexOf(planMonat), liste = imMonat(planMonat);
    var summe = function (f) { return liste.reduce(function (n, t) { return n + f(t); }, 0); };
    var alle = summe(function (t) { return t.auftraege; }), offene = summe(function (t) { return t.offen; });
    el("teamPlanMonat").textContent = datum(planMonat + "-01", { month: "long", year: "numeric" });
    [["teamZurueck", monate[i - 1]], ["teamWeiter", monate[i + 1]]].forEach(function (k) {
      el(k[0]).disabled = !k[1];
      el(k[0]).onclick = function () { planMonat = k[1]; uebersicht(monate); };
    });
    fuellen(el("teamZahlen"), [[alle, alle === 1 ? "Auftrag" : "Aufträge", ""], [alle - offene, "vergeben", ""], [offene, "frei", offene ? "frei" : ""]].map(function (x) {
      var d = neu("div", x[2]);
      d.appendChild(neu("b", "", String(x[0])));
      d.appendChild(neu("span", "", x[1]));
      return d;
    }));
    fuellen(el("teamKoepfe"), Object.keys(NAMEN).map(function (k) {
      var n = summe(function (t) { return t.geplant[k] ? 1 : 0; }), kopf = neu("span", n ? k : "", NAMEN[k] + " ");
      kopf.appendChild(neu("b", "", n + "×"));
      return kopf;
    }));
    fuellen(el("teamPlanTage"), liste.map(planTag));
  }

  function zeichnen() {
    var fokus = document.activeElement && document.activeElement.id;
    var monate = tage.map(function (t) { return t.tag.slice(0, 7); }).filter(function (m, i, a) { return a.indexOf(m) === i; });
    if (monate.indexOf(monat) < 0) monat = monate[0] || "";
    el("teamPlan").hidden = !monate.length;
    if (!monate.length) return;

    fuellen(el("teamNamen"), Object.keys(NAMEN).map(function (k) {
      return knopf(NAMEN[k], "name-" + k, ich === k, function () {
        ich = k;
        try { localStorage.setItem(MERKER, k); } catch (e) { /* siehe oben */ }
        melden("");
        zeichnen();
      });
    }));
    fuellen(el("teamMonate"), monate.map(function (m, i) {
      var n = offen(m), anzahl = imMonat(m).length;
      var b = knopf(datum(m + "-01", { month: "long" }) + (i && m.slice(0, 4) !== monate[i - 1].slice(0, 4) ? " " + m.slice(0, 4) : ""), "monat-" + m, m === monat, function () { monat = planMonat = m; zeichnen(); });
      b.appendChild(neu("small", "", !ich ? anzahl + (anzahl === 1 ? " Tag" : " Tage") : n ? n + " offen" : "fertig"));
      return b;
    }));
    el("teamMonat").textContent = datum(monat + "-01", { month: "long", year: "numeric" });
    var fehlt = offen(monat);
    el("teamStand").textContent = !ich ? "" : fehlt ? NAMEN[ich] + ", hier " + (fehlt === 1 ? "fehlt noch 1 Tag" : "fehlen noch " + fehlt + " Tage") : NAMEN[ich] + ", dieser Monat ist fertig";
    fuellen(el("teamTage"), imMonat(monat).map(zeile));
    uebersicht(monate);
    if (fokus && el(fokus)) el(fokus).focus({ preventScroll: true });
  }

  function senden(daten) {
    daten.token = location.hash.slice(1);
    return fetch("/api/teamplanung", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) })
      .then(function (res) { return res.json(); });
  }

  function uebernehmen(neueTage) {
    var alt = {};
    tage.forEach(function (t) { alt[t.tag] = t; });
    // Tage, deren Antwort noch unterwegs ist, behalten den getippten Stand
    tage = neueTage.map(function (t) { return laeuft[t.tag] && alt[t.tag] ? alt[t.tag] : t; });
  }

  function laden(leise) {
    if (!leise) melden("Wird geladen …");
    el("teamNochmal").hidden = true;
    return senden({ aktion: "lesen" }).then(function (a) {
      if (!a.ok) throw a;
      uebernehmen(a.tage);
      if (!leise) melden(tage.length ? "" : "Gerade wird an keinem Tag jemand gesucht.");
      zeichnen();
    }).catch(function (a) {
      if (leise) return;
      melden((a && a.error) || FALLBACK, true);
      el("teamNochmal").hidden = false;
    });
  }

  function antworten(tag, wahl) {
    if (!ich) {
      melden("Wähle zuerst deinen Namen.", true);
      el("name-ridvan").focus();
      window.scrollTo(0, 0);
      return;
    }
    if (laeuft[tag]) return;
    var t = tage.filter(function (x) { return x.tag === tag; })[0], wer = ich, vorher = t.stand[wer];
    if (vorher === wahl) wahl = ""; // noch einmal tippen nimmt die Antwort zurück
    t.stand[wer] = wahl;
    laeuft[tag] = true;
    melden("");
    zeichnen();
    // Nacheinander senden, damit keine ältere Antwort eine neuere überschreibt
    kette = kette.then(function () { return senden({ aktion: "antwort", wer: wer, tag: tag, wahl: wahl }); })
      .catch(function () { return { error: FALLBACK }; })
      .then(function (a) {
        delete laeuft[tag];
        if (!a.ok) {
          t.stand[wer] = vorher;
          melden(datum(tag, { day: "numeric", month: "long" }) + ": " + (a.error || FALLBACK), true);
        }
        if (a.tage) uebernehmen(a.tage);
        zeichnen();
      });
  }

  el("teamNochmal").addEventListener("click", function () { laden(); });
  window.addEventListener("hashchange", function () { laden(); });
  // Wer die Seite später wieder öffnet, sieht den aktuellen Stand
  document.addEventListener("visibilitychange", function () { if (!document.hidden && tage.length && !Object.keys(laeuft).length) laden(true); });
  laden();
})();
