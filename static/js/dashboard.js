/**
 * Dashboard: focus/session duration chart from dashboard-sessions-data.
 */
(function () {
  "use strict";

  function init() {
    var sessionsData = [];
    try {
      var el = document.getElementById("dashboard-sessions-data");
      if (el && el.textContent) {
        var parsed = JSON.parse(el.textContent);
        sessionsData = Array.isArray(parsed) ? parsed : [];
      }
    } catch (e) {}

    var canvas = document.getElementById("dashboard-focus-chart");
    var chartWrap = canvas ? canvas.closest(".chart-container") : null;
    var emptyEl = document.getElementById("dashboard-focus-empty");
    var cap = document.getElementById("dashboard-focus-caption");

    function sessionDurationMinutes(s) {
      var start = s.started_at ? new Date(s.started_at).getTime() : null;
      var end = s.ended_at ? new Date(s.ended_at).getTime() : null;
      if (!start || !end || end <= start) return 0;
      return Math.round((end - start) / 60000);
    }

    if (sessionsData.length && canvas && typeof Chart !== "undefined") {
      if (chartWrap) chartWrap.style.display = "";
      if (cap) cap.style.display = "";
      if (emptyEl) emptyEl.hidden = true;

      var labels = sessionsData.map(function (s, i) {
        return "Session " + (i + 1);
      });
      var durationData = sessionsData.map(sessionDurationMinutes);
      new Chart(canvas, {
        type: "bar",
        data: {
          labels: labels,
          datasets: [
            {
              label: "Time (min)",
              data: durationData,
              backgroundColor: "rgba(109, 40, 217, 0.7)",
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: true,
          aspectRatio: 2,
          plugins: { legend: { position: "bottom" } },
          scales: {
            x: { ticks: { maxRotation: 45 } },
            y: { beginAtZero: true, title: { display: true, text: "Minutes" } },
          },
        },
      });
    } else if (canvas && emptyEl) {
      if (chartWrap) chartWrap.style.display = "none";
      if (cap) cap.style.display = "none";
      emptyEl.hidden = false;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
