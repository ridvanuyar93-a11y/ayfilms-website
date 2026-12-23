(function () {
  "use strict";

  // Link "Rezension schreiben" aus dem Google-Eintrag von Ayfilms. Solange er leer ist, zeigt die Danke-Seite keinen Google-Knopf.
  var GOOGLE_LINK = "";
  // Hinter dem Link kann der Anlass stehen (das Google-Skript hängt ihn an). Ohne Angabe ist es eine Hochzeit.
  var GLUECK = { "": " und noch einmal herzlichen Glückwunsch zu eurer Hochzeit", v: " und noch einmal herzlichen Glückwunsch zu eurer Verlobung", x: "" };

  var el = function (id) { return document.getElementById(id); };
  var form = el("feedbackForm");
  var button = el("feedbackSubmit");
  var statusEl = el("feedbackStatus");
  var fehlerEl = el("feedbackFehler");
  var FALLBACK = "Das Absenden hat nicht geklappt. Eure Angaben stehen noch hier. Versucht es bitte noch einmal oder schreibt uns an info@ayfilms.de.";
  var token = "", anlass = "";

  // Namen und Datum stehen im Link. Ob der Link echt ist, prüft erst der Server beim Absenden.
  function readLink() {
    var teile = location.hash.slice(1).split("/");
    token = teile[0]; anlass = teile[1] || "";
    try {
      var bytes = Uint8Array.from(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), function (c) { return c.charCodeAt(0); });
      var parts = /^(.+)\|(\d{4})-(\d{2})-(\d{2})$/.exec(new TextDecoder().decode(bytes));
      if (!parts || token.split(".").length !== 3) return "";
      return parts[1] + ", " + parts[4] + "." + parts[3] + "." + parts[2];
    } catch (e) {
      return "";
    }
  }

  function show(id) {
    ["feedbackView", "feedbackThanks", "feedbackInvalid"].forEach(function (v) { el(v).hidden = v !== id; });
    window.scrollTo(0, 0);
  }

  function start() {
    var couple = readLink();
    el("feedbackPaar").textContent = couple;
    el("feedbackGlueck").textContent = GLUECK[anlass] === undefined ? "" : GLUECK[anlass];
    show(couple ? "feedbackView" : "feedbackInvalid");
  }

  function setBusy(busy) {
    button.disabled = busy;
    button.textContent = busy ? "Wird gesendet …" : "Feedback absenden";
  }

  // Ein zweites Tippen auf dieselbe Zahl nimmt sie wieder weg
  form.querySelectorAll('.noten input').forEach(function (r) {
    r.addEventListener("pointerdown", function () { r.war = r.checked; });
    r.addEventListener("click", function () { if (r.war) r.checked = false; r.war = false; fehlerEl.textContent = ""; });
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (button.disabled) return;
    statusEl.textContent = "";
    var f = form.elements;
    fehlerEl.textContent = f.gesamt.value ? "" : "Wählt bitte eine Zahl aus.";
    if (!f.gesamt.value) { f.gesamt[0].focus(); return; }
    setBusy(true);
    fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: token,
        antworten: {
          gesamt: f.gesamt.value, planung: f.planung.value, team: f.team.value, fotos: f.fotos.value, film: f.film.value,
          gefallen: f.gefallen.value, besser: f.besser.value, zitat: f.zitat.checked
        }
      })
    })
      .then(function (res) { return res.json(); })
      .then(function (answer) {
        setBusy(false);
        if (!answer.ok) { statusEl.textContent = answer.error || FALLBACK; return; }
        form.reset();
        show("feedbackThanks");
        el("feedbackThanks").querySelector("h1").focus();
      })
      .catch(function () {
        setBusy(false);
        statusEl.textContent = FALLBACK;
      });
  });

  if (GOOGLE_LINK) {
    el("feedbackGoogleLink").href = GOOGLE_LINK;
    el("feedbackGoogle").hidden = false;
  }
  window.addEventListener("hashchange", start);
  start();
})();
