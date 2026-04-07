/**
 * Assessment page: timer (active time only when tab visible and not idle), finish button.
 */
(function () {
  "use strict";

  function init() {
    var timerEl = document.getElementById("timer");
    var btnFinish = document.getElementById("btn-finish");
    var statusEl = document.getElementById("status");
    var startTime = Date.now();
    var activeMs = 0;
    var lastActive = Date.now();
    var idleThresholdMs = 2000;
    var tabVisible = true;
    var tabSwitches = 0;
    var timerInterval;

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") tabSwitches += 1;
      tabVisible = document.visibilityState === "visible";
      if (!tabVisible) lastActive = Date.now();
    });

    function updateTimerDisplay() {
      if (!timerEl) return;
      var secs = Math.floor(activeMs / 1000);
      var m = Math.floor(secs / 60);
      var s = secs % 60;
      timerEl.textContent = m + ":" + (s < 10 ? "0" : "") + s;
    }

    function tick() {
      var now = Date.now();
      if (tabVisible && now - lastActive < idleThresholdMs) {
        activeMs += now - lastActive;
      }
      lastActive = now;
      updateTimerDisplay();
    }

    window.addEventListener("focus", function () {
      lastActive = Date.now();
    });
    window.addEventListener("mousemove", function () {
      lastActive = Date.now();
    });
    window.addEventListener("keydown", function () {
      lastActive = Date.now();
    });
    window.addEventListener("click", function () {
      lastActive = Date.now();
    });

    timerInterval = setInterval(tick, 1000);

    if (btnFinish) {
      btnFinish.addEventListener("click", function () {
        btnFinish.disabled = true;
        if (statusEl) statusEl.textContent = "Saving…";
        clearInterval(timerInterval);
        var activeSeconds = activeMs / 1000;
        var totalSeconds = (Date.now() - startTime) / 1000;
        var idleSeconds = Math.max(0, totalSeconds - activeSeconds);
        var payload = {
          active_reading_seconds: activeSeconds,
          idle_seconds: idleSeconds,
          tab_switches: tabSwitches,
        };
        var xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/assessment_complete");
        xhr.setRequestHeader("Content-Type", "application/json");
        xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
        xhr.withCredentials = true;
        xhr.onload = function () {
          var res = {};
          try {
            res = JSON.parse(xhr.responseText || "{}");
          } catch (e) {}
          if (res.ok && res.redirect) {
            window.location.href = res.redirect;
          } else {
            if (statusEl) statusEl.textContent = res.error || "Something went wrong.";
            btnFinish.disabled = false;
          }
        };
        xhr.onerror = function () {
          if (statusEl) statusEl.textContent = "Network error. Try again.";
          btnFinish.disabled = false;
        };
        xhr.send(JSON.stringify(payload));
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
