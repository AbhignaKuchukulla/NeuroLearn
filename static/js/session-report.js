/**
 * Session report: focus heatmap from focus-log-data.
 */
(function () {
  "use strict";

  function init() {
    var wrap = document.getElementById("focus-heatmap-wrap");
    var el = document.getElementById("focus-heatmap");
    if (!wrap || !el) return;

    var log = [];
    try {
      var scriptEl = document.getElementById("focus-log-data");
      if (scriptEl && scriptEl.textContent) log = JSON.parse(scriptEl.textContent);
    } catch (e) {}

    if (!Array.isArray(log) || log.length < 2) return;

    var segmentMs = 30000;
    var firstTs = new Date(log[0].ts).getTime();
    var lastTs = new Date(log[log.length - 1].ts).getTime();
    var durationMs = Math.max(lastTs - firstTs, 1);
    var numSegments = Math.min(Math.max(Math.ceil(durationMs / segmentMs), 2), 60);
    var step = durationMs / numSegments;

    for (var i = 0; i < numSegments; i++) {
      var segStart = firstTs + i * step;
      var segEnd = segStart + step;
      var focused = 0,
        blurred = 0;
      for (var j = 0; j < log.length; j++) {
        var t = new Date(log[j].ts).getTime();
        if (t >= segEnd) break;
        if (t >= segStart) {
          if (log[j].visible) focused++;
          else blurred++;
        }
      }
      var span = document.createElement("span");
      span.className = "focus-heatmap-segment " + (focused >= blurred ? "focused" : "blurred");
      span.title = (focused >= blurred ? "Focused" : "Tab away") + " in this segment";
      el.appendChild(span);
    }
    wrap.style.display = "block";
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
