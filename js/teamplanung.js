(function () {
  "use strict";

  // Dieselben Kürzel wie TEAM_LEITER im Google-Skript, Datei Teamplanung
  var NAMEN = { ridvan: "Ridvan", can: "Can", fevzi: "Fevzi", furkan: "Furkan" };
  var TEAM = ["can", "fevzi", "furkan"];
  var MERKER = "ayfilms-team-name";
  var FALLBACK = "Keine Verbindung. Prüfe dein Internet und versuch es noch einmal.";

  var el = function (id) { return document.getElementById(id); };
  // chef: Ridvans eigener Link, nur dann schickt das Skript je Tag die Liste der Aufträge mit
  var tage = [], chef = false, ich = "", monat = "", offenesBlatt = "", laeuft = {}, kette = Promise.resolve(), uhr = 0;

  try { ich = TEAM.indexOf(localStorage.getItem(MERKER)) < 0 ? "" : localStorage.getItem(MERKER); } catch (e) { /* ohne Speicher wählt man den Namen jedes Mal */ }

  function datum(tag, optionen) { return new Date(tag + "T12:00:00").toLocaleDateString("de-DE", optionen); }
  function langerTag(tag) { return datum(tag, { weekday: "long", day: "numeric", month: "long" }); }

  function neu(tagName, klasse, text) {
    var e = document.createElement(tagName);
    if (klasse) e.className = klasse;
    if (text) e.textContent = text;
    return e;
  }
  function knopf(klasse, text, klick) {
    var b = neu("button", klasse, text);
    b.type = "button";
    b.addEventListener("click", klick);
    return b;
  }
  function mitKlein(e, text) {
    if (text) e.appendChild(neu("small", "", text));
    return e;
  }
  function fuellen(ziel, kinder) {
    ziel.textContent = "";
    kinder.forEach(function (k) { ziel.appendChild(k); });
  }
  function melden(text, fehler) {
    el("teamMeldung").textContent = text;
    el("teamMeldung").className = "team-meldung" + (fehler ? " fehler" : "");
  }
  function hinweis(text, rueckgaengig) {
    clearTimeout(uhr);
    el("teamInfoText").textContent = text;
    el("teamRueck").hidden = !rueckgaengig;
    el("teamRueck").onclick = function () { el("teamInfo").hidden = true; rueckgaengig(); };
    el("teamInfo").hidden = !text;
    uhr = setTimeout(function () { el("teamInfo").hidden = true; }, 12000);
  }

  function vergeben(a) { return a.stand === "eingeteilt" || a.stand === "angefragt"; }
  function freie(t) { return chef ? t.liste.filter(function (a) { return !vergeben(a); }).length : t.offen; }
  function stand(t, k) {
    var fest = chef ? t.liste.some(function (a) { return a.leiter === k && vergeben(a); }) : t.geplant[k];
    if (fest) return "eingeteilt";
    return t.stand[k] === "ja" || t.stand[k] === "nein" ? t.stand[k] : "";
  }
  function koennen(t) { return TEAM.filter(function (k) { return stand(t, k) === "ja"; }); }

  /* ---------- Ansicht fürs Team ---------- */

  function felderTeam(t) {
    var meins = stand(t, ich), frei = freie(t);
    var felder = Object.keys(NAMEN).filter(function (k) { return t.geplant[k]; }).map(function (k) {
      var fest = t.geplant[k] === "eingeteilt";
      return mitKlein(neu("div", "team-feld " + k + (fest ? "" : " wartet"), NAMEN[k]), fest ? "" : "angefragt");
    });
    if (!frei) return felder; // Alles vergeben: nur noch zeigen, wer eingeteilt ist
    if (meins === "eingeteilt") felder.push(neu("div", "team-feld auch", frei + " frei"));
    else {
      var kann = meins === "ja";
      var b = knopf("team-feld " + (kann ? "dabei " + ich : "gelb"), kann ? "Ich kann ✓" : frei + " frei", function () { antworten(t.tag); });
      b.id = "kann-" + t.tag;
      b.setAttribute("aria-pressed", String(kann));
      felder.push(mitKlein(b, kann ? frei + " frei" : "Ich kann"));
    }
    var andere = koennen(t).filter(function (k) { return k !== ich; });
    if (andere.length) felder.push(neu("p", "team-andere", andere.map(function (k) { return NAMEN[k]; }).join(" und ") + (andere.length > 1 ? " können" : " kann") + (meins === "ja" ? " auch" : "")));
    return felder;
  }

  /* ---------- Ansicht für Ridvan ---------- */

  function felderChef(t) {
    var n = koennen(t).length;
    return t.liste.map(function (a) {
      var text = !vergeben(a) ? (n ? n + (n === 1 ? " kann" : " können") : "frei") : NAMEN[a.leiter] + (a.stand === "angefragt" ? " ?" : "");
      var b = knopf("team-feld " + (!vergeben(a) ? "gelb" : a.leiter + (a.stand === "angefragt" ? " wartet" : "")), text, function () { blattZeigen(a.id); });
      b.id = "auftrag-" + a.id;
      return mitKlein(b, a.paar);
    });
  }

  function suchen(id) {
    var fund = null;
    tage.forEach(function (t) { (t.liste || []).forEach(function (a) { if (a.id === id) fund = { t: t, a: a }; }); });
    return fund;
  }

  function blattZeigen(id) {
    var x = suchen(id), rang = { ja: 0, "": 1, nein: 2, eingeteilt: 3, abgesagt: 4 };
    var text = { ja: "kann", "": "nicht gemeldet", nein: "kann nicht", eingeteilt: "schon eingeteilt", abgesagt: "hat abgesagt" };
    if (!x) return;
    var wie = function (k) { return x.a.stand === "abgesagt" && x.a.leiter === k ? "abgesagt" : stand(x.t, k); };
    offenesBlatt = id;
    el("teamBlattTitel").textContent = "Wer macht " + x.a.paar + "?";
    el("teamBlattText").textContent = langerTag(x.t.tag) + (x.a.ort ? ", " + x.a.ort : "");
    fuellen(el("teamPersonen"), Object.keys(NAMEN).filter(function (k) { return !vergeben(x.a) || k !== x.a.leiter; })
      .sort(function (a, b) { return rang[wie(a)] - rang[wie(b)]; })
      .map(function (k) {
        var s = wie(k), b = knopf("team-person " + k + (s === "ja" ? " kann" : ""), k === "ridvan" ? "Ich selbst" : NAMEN[k], function () { einteilen(id, k); });
        b.disabled = s === "eingeteilt" || s === "abgesagt";
        return mitKlein(b, k === "ridvan" && !s ? "" : text[s]);
      }));
    el("teamFrei").hidden = !x.a.leiter;
    el("teamBlatt").showModal();
  }

  /* ---------- Zeichnen ---------- */

  function zeichnen() {
    var fokus = document.activeElement && document.activeElement.id;
    var monate = tage.map(function (t) { return t.tag.slice(0, 7); }).filter(function (m, i, a) { return a.indexOf(m) === i; });
    if (monate.indexOf(monat) < 0) monat = monate[0] || "";
    var fragen = !!monate.length && !chef && !ich, i = monate.indexOf(monat);
    el("teamWer").hidden = !fragen;
    el("teamPlan").hidden = !monate.length || fragen;
    if (el("teamPlan").hidden) return;

    var liste = tage.filter(function (t) { return t.tag.slice(0, 7) === monat; });
    var summe = function (f) { return liste.reduce(function (n, t) { return n + f(t); }, 0); };
    var alle = summe(function (t) { return t.auftraege; }), frei = summe(freie);
    el("teamIntro").textContent = chef ? "Gelb antippen und einteilen." : "Tippe auf Gelb, wenn du kannst.";
    el("teamIch").hidden = chef;
    el("teamIch").className = ich;
    el("teamIch").textContent = NAMEN[ich] || "";
    el("teamIch").setAttribute("aria-label", (NAMEN[ich] || "") + ", Name ändern");
    el("teamMonat").textContent = datum(monat + "-01", { month: "long", year: "numeric" });
    [["teamZurueck", monate[i - 1]], ["teamWeiter", monate[i + 1]]].forEach(function (k) {
      el(k[0]).disabled = !k[1];
      el(k[0]).onclick = function () { monat = k[1]; zeichnen(); };
    });
    fuellen(el("teamZahlen"), [[alle, alle === 1 ? "Auftrag" : "Aufträge", ""], [alle - frei, "vergeben", ""], [frei, "frei", frei ? "frei" : ""]].map(function (x) {
      var d = neu("div", x[2]);
      d.appendChild(neu("b", "", String(x[0])));
      d.appendChild(neu("span", "", x[1]));
      return d;
    }));
    fuellen(el("teamTage"), liste.map(function (t) {
      var z = neu("section", "team-tag"), links = neu("div", "team-datum"), felder = neu("div", "team-felder");
      z.setAttribute("aria-label", langerTag(t.tag));
      z.setAttribute("aria-busy", String(!!laeuft[t.tag]));
      links.appendChild(neu("span", "", datum(t.tag, { weekday: "short" }).replace(".", "")));
      links.appendChild(neu("b", "", datum(t.tag, { day: "numeric" })));
      fuellen(felder, chef ? felderChef(t) : felderTeam(t));
      z.appendChild(links);
      z.appendChild(felder);
      return z;
    }));
    if (fokus && el(fokus)) el(fokus).focus({ preventScroll: true });
  }

  /* ---------- Laden und Speichern ---------- */

  function senden(daten) {
    daten.token = location.hash.slice(1);
    return fetch("/api/teamplanung", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) })
      .then(function (res) { return res.json(); });
  }

  function uebernehmen(a) {
    var alt = {};
    tage.forEach(function (t) { alt[t.tag] = t; });
    // Tage, für die noch etwas unterwegs ist, behalten den getippten Stand
    tage = a.tage.map(function (t) { return laeuft[t.tag] && alt[t.tag] ? alt[t.tag] : t; });
    chef = a.chef === true;
  }

  function laden(leise) {
    if (!leise) {
      melden("Wird geladen …");
      tage = [];
      zeichnen();
    }
    el("teamNochmal").hidden = true;
    return senden({ aktion: "lesen" }).then(function (a) {
      if (!a.ok) throw a;
      uebernehmen(a);
      melden(tage.length ? "" : "Gerade wird an keinem Tag jemand gesucht.");
      zeichnen();
    }).catch(function (a) {
      if (leise) return;
      melden((a && a.error) || FALLBACK, true);
      el("teamNochmal").hidden = false;
    });
  }

  /** Zeigt die Änderung sofort und speichert sie dann. Nacheinander, damit nichts Älteres etwas Neueres überschreibt. */
  function speichern(tag, daten, zuruecknehmen, fertig) {
    laeuft[tag] = (laeuft[tag] || 0) + 1;
    hinweis("");
    zeichnen();
    kette = kette.then(function () { return senden(daten); })
      .catch(function () { return { error: FALLBACK }; })
      .then(function (a) {
        if (!--laeuft[tag]) delete laeuft[tag];
        if (!a.ok) {
          zuruecknehmen();
          hinweis(datum(tag, { day: "numeric", month: "long" }) + ": " + (a.error || FALLBACK));
        }
        if (a.tage) uebernehmen(a);
        zeichnen();
        if (a.ok && fertig) fertig();
        if (!a.ok && !a.tage) laden(true); // Ob es doch gespeichert wurde, zeigt nur der neue Stand
      });
  }

  function antworten(tag) {
    if (laeuft[tag]) return;
    var t = tage.filter(function (x) { return x.tag === tag; })[0], wer = ich, vorher = t.stand[wer];
    t.stand[wer] = vorher === "ja" ? "" : "ja"; // noch einmal tippen nimmt es zurück
    speichern(tag, { aktion: "antwort", wer: wer, tag: tag, wahl: t.stand[wer] }, function () { t.stand[wer] = vorher; });
  }

  /** wer = "" macht den Auftrag wieder frei. alteZusage nur beim Rückgängigmachen. */
  function einteilen(id, wer, alteZusage) {
    var x = suchen(id);
    if (el("teamBlatt").open) el("teamBlatt").close();
    if (!x) return;
    var a = x.a, vorher = { leiter: a.leiter, zusage: a.zusage, stand: a.stand };
    a.leiter = wer;
    a.zusage = alteZusage || (!wer ? "Offen" : wer === "ridvan" ? "Zugesagt" : "Angefragt");
    a.stand = !wer ? "" : a.zusage === "Zugesagt" ? "eingeteilt" : a.zusage === "Abgesagt" ? "abgesagt" : "angefragt";
    speichern(x.t.tag, { aktion: "einteilen", projekt: id, wer: wer, vorher: vorher.leiter, zusage: alteZusage || "" }, function () {
      a.leiter = vorher.leiter;
      a.zusage = vorher.zusage;
      a.stand = vorher.stand;
    }, alteZusage ? null : function () {
      hinweis(!wer ? a.paar + " ist wieder frei." : wer === "ridvan" ? "Du machst " + a.paar + "." : NAMEN[wer] + " macht " + a.paar + ".", function () { einteilen(id, vorher.leiter, vorher.zusage || "Offen"); });
    });
  }

  fuellen(el("teamNamen"), TEAM.map(function (k) {
    return knopf(k, NAMEN[k], function () {
      ich = k;
      try { localStorage.setItem(MERKER, k); } catch (e) { /* siehe oben */ }
      zeichnen();
      window.scrollTo(0, 0);
    });
  }));
  el("teamIch").addEventListener("click", function () { ich = ""; zeichnen(); });
  el("teamZu").addEventListener("click", function () { el("teamBlatt").close(); });
  el("teamFrei").addEventListener("click", function () { einteilen(offenesBlatt, ""); });
  el("teamBlatt").addEventListener("click", function (e) { if (e.target === el("teamBlatt")) el("teamBlatt").close(); });
  el("teamNochmal").addEventListener("click", function () { laden(); });
  window.addEventListener("hashchange", function () { laden(); });
  // Wer die Seite später wieder öffnet, sieht den aktuellen Stand
  document.addEventListener("visibilitychange", function () { if (!document.hidden && tage.length && !Object.keys(laeuft).length) laden(true); });
  laden();
})();
