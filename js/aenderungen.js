(function () {
  "use strict";

  var el = function (id) { return document.getElementById(id); };
  var form = el("wunschForm");
  var liste = el("wunschListe");
  var button = el("wunschSubmit");
  var statusEl = el("wunschStatus");
  var FALLBACK = "Das Absenden hat nicht geklappt. Eure Wünsche stehen noch hier. Versucht es bitte noch einmal oder schreibt uns an info@ayfilms.de.";
  var WERKE = ["Highlightfilm", "Hochzeitsfilm", "Fotogalerie", "Album", "Etwas anderes"]; // wie in lib/aenderungen.js
  var HOECHSTENS = 40;
  var STELLE = {
    Fotogalerie: ["Welches Foto?", "Nummer oder kurze Beschreibung"],
    Album: ["Welche Seite?", "Seitenzahl oder kurze Beschreibung"],
    "Etwas anderes": ["Was meint ihr?", "Zum Beispiel der Teaser"]
  };
  var token = "";
  var frist = ""; // letzter Tag, z. B. "2027-01-20", leer bei den ersten Links
  var offen = false; // allgemeiner Link: Das Paar trägt Namen und Datum selbst ein
  var wuensche = [];

  function deutsch(tag) { return tag.split("-").reverse().join("."); }
  function vorbei() { return !!frist && new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()) > frist; }

  // Namen, Datum und Frist stehen im Link. Ob der Link echt ist, prüft erst der Server beim Absenden.
  function readLink() {
    token = location.hash.slice(1);
    frist = "";
    offen = /^offen\.[\w-]{22}$/.test(token);
    if (offen) return "";
    try {
      var bytes = Uint8Array.from(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), function (c) { return c.charCodeAt(0); });
      var parts = /^(.+?)\|(\d{4}-\d{2}-\d{2})(?:\|(\d{4}-\d{2}-\d{2}))?$/.exec(new TextDecoder().decode(bytes));
      if (!parts || token.split(".").length !== 3) return "";
      frist = parts[3] || "";
      return parts[1] + ", " + deutsch(parts[2]);
    } catch (e) {
      return "";
    }
  }

  function show(id) {
    ["wunschView", "wunschThanks", "wunschVorbei", "wunschInvalid"].forEach(function (v) { el(v).hidden = v !== id; });
    window.scrollTo(0, 0);
  }

  // Entwurf nur in diesem Browser. Ohne Speicher geht alles andere trotzdem.
  function key() { return "ayfilms-aenderungen-" + token.split(".")[0]; }
  function save() { try { localStorage.setItem(key(), JSON.stringify(wuensche)); } catch (e) { /* kein Speicher */ } }
  function forget() { try { localStorage.removeItem(key()); } catch (e) { /* kein Speicher */ } }
  function load() {
    var alt = null;
    try { alt = JSON.parse(localStorage.getItem(key())); } catch (e) { /* kein Speicher */ }
    alt = (Array.isArray(alt) ? alt : []).slice(0, HOECHSTENS).map(function (w) {
      return { werk: WERKE.indexOf(w && w.werk) < 0 ? "" : w.werk, stelle: String((w && w.stelle) || ""), text: String((w && w.text) || "") };
    });
    wuensche = alt.length ? alt : [leer()];
  }

  function leer() { return { werk: "", stelle: "", text: "" }; }
  function istLeer(w) { return !w.werk && !w.stelle.trim() && !w.text.trim(); }
  function fehler(w) {
    if (!w.werk) return "Wählt bitte aus, worum es geht.";
    return w.text.trim() ? "" : "Beschreibt bitte kurz, was wir ändern sollen.";
  }

  function draw() {
    liste.textContent = "";
    wuensche.forEach(function (w, i) {
      var box = el("wunschVorlage").content.cloneNode(true).firstElementChild;
      var q = function (s) { return box.querySelector(s); };
      q("h2").textContent = (i + 1) + ". Wunsch";
      q(".wunsch-weg").hidden = wuensche.length < 2;
      q(".wunsch-weg").setAttribute("aria-label", (i + 1) + ". Wunsch entfernen");
      q(".wunsch-weg").addEventListener("click", function () { wuensche.splice(i, 1); save(); draw(); el("wunschMehr").focus(); });

      var stelle = q(".stelle"), text = q(".text");
      stelle.id = "stelle" + i; q(".stelle-label").htmlFor = stelle.id;
      text.id = "text" + i; q(".text-label").htmlFor = text.id;
      stelle.value = w.stelle; text.value = w.text;
      function beschriften() {
        var s = STELLE[w.werk] || ["An welcher Stelle?", "Minute und Sekunde, z. B. 03:25"];
        q(".stelle-label").textContent = s[0]; stelle.placeholder = s[1];
      }
      WERKE.forEach(function (name) {
        var label = document.createElement("label"), radio = document.createElement("input"), span = document.createElement("span");
        radio.type = "radio"; radio.name = "werk" + i; radio.value = name; radio.checked = w.werk === name;
        radio.addEventListener("change", function () { w.werk = name; beschriften(); save(); });
        span.textContent = name;
        label.appendChild(radio); label.appendChild(span); q(".choice-grid").appendChild(label);
      });
      beschriften();
      stelle.addEventListener("input", function () { w.stelle = stelle.value; save(); });
      text.addEventListener("input", function () { w.text = text.value; save(); });
      liste.appendChild(box);
    });
    el("wunschMehr").hidden = wuensche.length >= HOECHSTENS;
  }

  function start() {
    var couple = readLink();
    el("wunschPaar").textContent = couple;
    statusEl.textContent = "";
    el("wunschPaar").hidden = offen;
    el("wunschWer").hidden = !offen;
    el("wunschErlaubnis").hidden = offen; // Die Erlaubnis gehört zu einem Projekt, das hier noch nicht feststeht
    if (couple || offen) { load(); draw(); }
    el("wunschFrist").textContent = frist ? ", spätestens bis zum " + deutsch(frist) : "";
    el("wunschVorbeiTag").textContent = frist ? deutsch(frist) : "";
    show(!couple && !offen ? "wunschInvalid" : vorbei() ? "wunschVorbei" : "wunschView");
  }

  function setBusy(busy) {
    button.disabled = busy;
    button.textContent = busy ? "Wird gesendet …" : "Änderungswünsche absenden";
  }

  el("wunschMehr").addEventListener("click", function () {
    wuensche.push(leer()); save(); draw();
    form.querySelector('[name="werk' + (wuensche.length - 1) + '"]').focus();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (button.disabled) return;
    statusEl.textContent = "";
    // Leere Blöcke zählen nicht, einer bleibt immer stehen
    var voll = wuensche.filter(function (w) { return !istLeer(w); });
    wuensche = voll.length ? voll : [wuensche[0]];
    draw();
    var erster = -1;
    wuensche.forEach(function (w, i) {
      var f = fehler(w);
      liste.children[i].querySelector(".field-error").textContent = f;
      if (f && erster < 0) erster = i;
    });
    if (offen) {
      var namen = el("w-namen"), datum = el("w-datum");
      el("e-namen").textContent = namen.value.trim() ? "" : "Tragt bitte eure Vornamen ein.";
      el("e-datum").textContent = datum.value ? "" : "Tragt bitte das Datum ein.";
      if (!namen.value.trim() || !datum.value) { (namen.value.trim() ? datum : namen).focus(); return; }
    }
    if (erster >= 0) {
      (wuensche[erster].werk ? el("text" + erster) : form.querySelector('[name="werk' + erster + '"]')).focus();
      return;
    }
    setBusy(true);
    fetch("/api/aenderungen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token, wuensche: wuensche, namen: offen ? el("w-namen").value : "", datum: offen ? el("w-datum").value : "", feedback: !offen && el("w-feedback").checked })
    })
      .then(function (res) { return res.json(); })
      .then(function (answer) {
        setBusy(false);
        if (!answer.ok) { statusEl.textContent = answer.error || FALLBACK; return; }
        forget();
        wuensche = [leer()]; draw();
        show("wunschThanks");
        el("wunschThanks").querySelector("h1").focus();
      })
      .catch(function () {
        setBusy(false);
        statusEl.textContent = FALLBACK;
      });
  });

  window.addEventListener("hashchange", start);
  start();
})();
