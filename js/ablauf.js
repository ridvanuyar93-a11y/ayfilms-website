(function () {
  "use strict";

  var el = function (id) { return document.getElementById(id); };
  var form = el("ablaufForm");
  var button = el("ablaufSubmit");
  var statusEl = el("ablaufStatus");
  var FALLBACK = "Das Absenden hat nicht geklappt. Eure Angaben stehen noch hier. Versucht es bitte noch einmal oder schreibt uns an info@ayfilms.de.";
  var token = "";

  // Namen und Datum stehen im Link. Ob der Link echt ist, prüft erst der Server beim Absenden.
  function readLink() {
    token = location.hash.slice(1);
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
    ["ablaufView", "ablaufThanks", "ablaufInvalid"].forEach(function (v) { el(v).hidden = v !== id; });
    window.scrollTo(0, 0);
  }

  function start() {
    var couple = readLink();
    el("ablaufPaar").textContent = couple;
    show(couple ? "ablaufView" : "ablaufInvalid");
  }

  function collect() {
    var data = { programm: [] };
    Array.prototype.forEach.call(form.elements, function (f) {
      if (!f.name) return;
      if (f.type !== "checkbox") data[f.name] = f.value.trim();
      else if (f.checked) data[f.name].push(f.value);
    });
    return data;
  }

  function setBusy(busy) {
    button.disabled = busy;
    button.textContent = busy ? "Wird gesendet …" : "Ablauf absenden";
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (button.disabled) return;
    statusEl.textContent = "";
    setBusy(true);
    fetch("/api/ablauf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token, antworten: collect(), feedback: el("a-feedback").checked })
    })
      .then(function (res) { return res.json(); })
      .then(function (answer) {
        setBusy(false);
        if (!answer.ok) { statusEl.textContent = answer.error || FALLBACK; return; }
        show("ablaufThanks");
        el("ablaufThanks").querySelector("h1").focus();
      })
      .catch(function () {
        setBusy(false);
        statusEl.textContent = FALLBACK;
      });
  });

  el("ablaufNochmal").addEventListener("click", function () { show("ablaufView"); });
  window.addEventListener("hashchange", start);
  start();
})();
