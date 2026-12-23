(function () {
  "use strict";

  var form = document.getElementById("bookingForm");
  var button = document.getElementById("bookingSubmit");
  var statusEl = document.getElementById("bookingStatus");
  var FALLBACK = "Das Absenden hat nicht geklappt. Eure Angaben stehen noch hier. Versucht es bitte noch einmal oder schreibt uns an info@ayfilms.de.";

  // Bleibt beim erneuten Absenden gleich, damit derselbe Termin nicht doppelt im Kalender landet
  var bytes = crypto.getRandomValues(new Uint8Array(16));
  var bookingId = Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");

  var now = new Date();
  form.elements.datum.min = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");

  function value(name) { return form.elements[name].value.trim(); }

  function collect() {
    return {
      id: bookingId,
      pruef_leer: value("pruef_leer"),
      braut: value("braut"),
      braeutigam: value("braeutigam"),
      email: value("email"),
      email2: value("email2"),
      telefon: value("telefon"),
      instagramBraut: value("instagramBraut"),
      instagramBraeutigam: value("instagramBraeutigam"),
      strasse: value("strasse"),
      ort: value("ort"),
      anlass: form.elements.anlass.value,
      datum: value("datum"),
      location: value("location"),
      paket: form.elements.paket.value,
      extras: Array.prototype.filter.call(form.elements.extras, function (el) { return el.checked; }).map(function (el) { return el.value; }),
      summe: value("summe"),
      sonstiges: value("sonstiges"),
      datenschutz: form.elements.datenschutz.checked,
      feedback: form.elements.feedback.checked
    };
  }

  function showErrors(errors) {
    form.querySelectorAll(".field-error").forEach(function (p) {
      var name = p.id.slice(2);
      p.textContent = errors[name] || "";
      form.querySelectorAll('[name="' + name + '"]').forEach(function (el) {
        if (errors[name]) el.setAttribute("aria-invalid", "true");
        else el.removeAttribute("aria-invalid");
      });
    });
    var first = form.querySelector('[aria-invalid="true"]');
    if (first) first.focus();
    statusEl.textContent = errors.id || (first ? "Bitte prüft die markierten Felder." : "");
  }

  function setBusy(busy) {
    button.disabled = busy;
    button.textContent = busy ? "Wird gesendet …" : "Buchung absenden";
  }

  function showThanks(data, confirmationSent) {
    var date = data.datum.split("-").reverse().join(".");
    var addresses = data.email2 && data.email2 !== data.email ? data.email + " und " + data.email2 : data.email;
    document.getElementById("bookingThanksText").textContent =
      "Eure Buchung für den " + date + " ist bei uns angekommen. " +
      (confirmationSent
        ? "Ihr bekommt gleich eine E-Mail mit allen Angaben an " + addresses + ". Keine E-Mail bekommen? Schaut bitte auch im Spam-Ordner nach."
        : "Die E-Mail mit euren Angaben konnten wir leider nicht verschicken. Wir melden uns bei euch.");
    document.getElementById("bookingView").hidden = true;
    var thanks = document.getElementById("bookingThanks");
    thanks.hidden = false;
    window.scrollTo(0, 0);
    thanks.querySelector("h1").focus();
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (button.disabled) return;
    var data = collect();
    showErrors({});
    setBusy(true);

    fetch("/api/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    })
      .then(function (res) {
        return res.json().then(function (answer) {
          setBusy(false);
          if (res.ok && answer.ok) showThanks(data, answer.confirmationSent === true);
          else if (answer.errors) showErrors(answer.errors);
          else statusEl.textContent = FALLBACK + (answer.detail ? " (Test: " + answer.detail + ")" : "");
        });
      })
      .catch(function () {
        setBusy(false);
        statusEl.textContent = FALLBACK;
      });
  });
})();
