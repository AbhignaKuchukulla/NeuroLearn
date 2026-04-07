/**
 * Progress page: charts from chart-sessions-data and chart-performance-data.
 */
(function () {
  "use strict";

  function init() {
    var sessionsData = [];
    var performanceData = [];
    try {
      var el = document.getElementById("chart-sessions-data");
      if (el && el.textContent) sessionsData = JSON.parse(el.textContent);
    } catch (e) {}
    try {
      var el2 = document.getElementById("chart-performance-data");
      if (el2 && el2.textContent) performanceData = JSON.parse(el2.textContent);
    } catch (e) {}

    var chartOptions = {
      responsive: true,
      maintainAspectRatio: true,
      aspectRatio: 2,
      plugins: { legend: { position: "bottom" } },
      scales: {
        x: { ticks: { maxRotation: 45 } },
        y: { beginAtZero: true },
      },
    };

    if (performanceData.length && document.getElementById("chart-quiz-performance")) {
      var rev = performanceData.slice().reverse();
      new Chart(document.getElementById("chart-quiz-performance"), {
        type: "line",
        data: {
          labels: rev.map(function (p, i) {
            return "#" + (i + 1);
          }),
          datasets: [
            {
              label: "Score",
              data: rev.map(function (p) {
                return Number(p.score) || 0;
              }),
              borderColor: "rgb(13, 148, 136)",
              backgroundColor: "rgba(13, 148, 136, 0.1)",
              fill: true,
              tension: 0.2,
            },
          ],
        },
        options: chartOptions,
      });
    } else {
      var c1 = document.getElementById("chart-quiz-performance");
      if (c1) c1.parentNode.innerHTML = "<p class=\"text-muted text-center py-3\">Complete quizzes to see your performance trend.</p>";
    }

    if (sessionsData.length && document.getElementById("chart-focus")) {
      var labels = sessionsData.slice(0, 10).map(function (s, i) {
        return "Session " + (i + 1);
      });
      new Chart(document.getElementById("chart-focus"), {
        type: "bar",
        data: {
          labels: labels,
          datasets: [
            {
              label: "Idle (s)",
              data: sessionsData.slice(0, 10).map(function (s) {
                return Number(s.idle_seconds) || 0;
              }),
              backgroundColor: "rgba(245, 158, 11, 0.7)",
            },
            {
              label: "Tab switches",
              data: sessionsData.slice(0, 10).map(function (s) {
                return Number(s.tab_switches) || 0;
              }),
              backgroundColor: "rgba(13, 148, 136, 0.7)",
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
            y: { beginAtZero: true },
          },
        },
      });
    } else {
      var c2 = document.getElementById("chart-focus");
      if (c2) c2.parentNode.innerHTML = "<p class=\"text-muted text-center py-3\">Start study sessions to see focus data.</p>";
    }

    if (sessionsData.length && document.getElementById("chart-sessions")) {
      var byDay = {};
      sessionsData.forEach(function (s) {
        var d = (s.started_at || "").slice(0, 10);
        if (d) byDay[d] = (byDay[d] || 0) + 1;
      });
      var days = Object.keys(byDay).sort().slice(-7);
      if (days.length === 0) days = ["No data"];
      new Chart(document.getElementById("chart-sessions"), {
        type: "bar",
        data: {
          labels: days,
          datasets: [
            {
              label: "Sessions",
              data: days.map(function (d) {
                return byDay[d] || 0;
              }),
              backgroundColor: "rgba(13, 148, 136, 0.7)",
            },
          ],
        },
        options: chartOptions,
      });
    } else {
      var c3 = document.getElementById("chart-sessions");
      if (c3) c3.parentNode.innerHTML = "<p class=\"text-muted text-center py-3\">No session data yet.</p>";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
