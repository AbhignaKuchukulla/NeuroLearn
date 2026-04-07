(function () {
  "use strict";

  var FOCUS_LOG_URL = document.getElementById("focus-log-url") && document.getElementById("focus-log-url").value;
  var SESSION_END_URL = document.getElementById("session-end-url") && document.getElementById("session-end-url").value;
  var SESSION_ID = document.getElementById("session-id") && document.getElementById("session-id").value;

  if (!SESSION_ID) return;

  var focusLog = [];
  var lastActivity = Date.now();
  var idleThresholdMs = 60 * 1000;
  var tabSwitches = 0;
  var scrollEvents = [];
  var lastScrollTop = 0;
  var lastScrollTime = Date.now();

  function getCookie(name) {
    var match = document.cookie.match(new RegExp("(?:^|; )" + name.replace(/([.$?*|{}()[\]\\/+^])/g, "\\$1") + "=([^;]*)"));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function getCsrfOrSession() {
    return getCookie("session") || "";
  }

  function sendFocusLog() {
    if (!FOCUS_LOG_URL || focusLog.length === 0) return;
    var payload = {
      session_id: parseInt(SESSION_ID, 10),
      focus_log: focusLog.slice(-100),
      idle_seconds: (Date.now() - lastActivity) / 1000,
      tab_switches: tabSwitches
    };
    var xhr = new XMLHttpRequest();
    xhr.open("POST", FOCUS_LOG_URL);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    xhr.withCredentials = true;
    xhr.send(JSON.stringify(payload));
  }

  function recordFocus(visible, label) {
    focusLog.push({
      ts: new Date().toISOString(),
      visible: visible,
      label: label || (visible ? "focused" : "blurred")
    });
    if (focusLog.length > 200) focusLog = focusLog.slice(-150);
  }

  function onVisibilityChange() {
    var visible = document.visibilityState === "visible";
    if (!visible) {
      tabSwitches += 1;
      recordFocus(false, "tab_switch");
    } else {
      lastActivity = Date.now();
      recordFocus(true, "tab_focus");
    }
    sendFocusLog();
  }

  function onScroll() {
    var now = Date.now();
    var scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    var delta = scrollTop - lastScrollTop;
    var timeDelta = (now - lastScrollTime) / 1000;
    scrollEvents.push({
      ts: new Date().toISOString(),
      scrollTop: scrollTop,
      delta: delta,
      timeDelta: timeDelta
    });
    if (scrollEvents.length > 100) scrollEvents = scrollEvents.slice(-80);
    lastScrollTop = scrollTop;
    lastScrollTime = now;
    lastActivity = now;
  }

  function onActivity() {
    lastActivity = Date.now();
  }

  if (document.addEventListener) {
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mousemove", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("click", onActivity);
  }

  recordFocus(document.visibilityState === "visible", "session_start");

  setInterval(function () {
    if (document.visibilityState === "visible") sendFocusLog();
  }, 15000);

  window.__focusTracking = {
    getFocusLog: function () { return focusLog.slice(); },
    getIdleSeconds: function () { return (Date.now() - lastActivity) / 1000; },
    getTabSwitches: function () { return tabSwitches; },
    getScrollEvents: function () { return scrollEvents.slice(); },
    sendFocusLog: sendFocusLog
  };
})();
