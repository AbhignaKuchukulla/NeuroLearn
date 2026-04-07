(function () {
  "use strict";

  var sessionIdEl = document.getElementById("session-id");
  var sessionReportUrlEl = document.getElementById("session-report-url");
  var pomodoroEl = document.getElementById("pomodoro");
  var focusDotEl = document.getElementById("focus-dot");
  var focusLabelEl = document.getElementById("focus-label");
  var readingPanel = document.getElementById("reading-panel");
  var studyReadingWrap = document.getElementById("study-reading-wrap");
  var fontStyleSelect = document.getElementById("font-style");
  var btnEndSession = document.getElementById("btn-end-session");
  var btnTts = document.getElementById("btn-tts");
  var currentTtsAudio = null;
  var ttsRunning = false;

  var sessionId = sessionIdEl ? parseInt(sessionIdEl.value, 10) : null;
  var sessionReportUrl = sessionReportUrlEl ? sessionReportUrlEl.value : "";
  var focusLogUrl = document.getElementById("focus-log-url") && document.getElementById("focus-log-url").value;
  var sessionEndUrl = document.getElementById("session-end-url") && document.getElementById("session-end-url").value;

  var pomodoroMinutes = 25;
  var pomodoroSeconds = 0;
  var pomodoroInterval;

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function updatePomodoroDisplay() {
    if (!pomodoroEl) return;
    pomodoroEl.textContent = pad(pomodoroMinutes) + ":" + pad(pomodoroSeconds);
    if (pomodoroMinutes === 0 && pomodoroSeconds === 0) {
      clearInterval(pomodoroInterval);
      pomodoroEl.textContent = "Break";
    } else if (pomodoroSeconds === 0) {
      pomodoroMinutes -= 1;
      pomodoroSeconds = 59;
    } else {
      pomodoroSeconds -= 1;
    }
  }

  if (pomodoroEl) {
    updatePomodoroDisplay();
    pomodoroInterval = setInterval(updatePomodoroDisplay, 1000);
  }

  var contentFontPrefix = "content-font-";
  var fontOptions = ["default", "georgia", "verdana", "arial", "comic-sans", "lexend", "opendyslexic"];

  function applyStudyFont(fontKey) {
    if (!studyReadingWrap) return;
    fontOptions.forEach(function (key) {
      studyReadingWrap.classList.remove(contentFontPrefix + key);
    });
    studyReadingWrap.classList.add(contentFontPrefix + (fontKey || "default"));
  }

  if (fontStyleSelect && studyReadingWrap) {
    fontStyleSelect.addEventListener("change", function () {
      applyStudyFont(fontStyleSelect.value || "default");
    });
    applyStudyFont(fontStyleSelect.value || "default");
  }

  var langSelect = document.getElementById("lang-select");
  var translateUrl = "/api/translate";
  var originalChunkTexts = [];
  var originalSummaryTexts = [];
  try {
    var jsonEl = document.getElementById("original-chunk-texts");
    if (jsonEl && jsonEl.textContent) {
      originalChunkTexts = JSON.parse(jsonEl.textContent);
    }
  } catch (e) {}
  try {
    var summaryJsonEl = document.getElementById("original-summary-texts");
    if (summaryJsonEl && summaryJsonEl.textContent) {
      originalSummaryTexts = JSON.parse(summaryJsonEl.textContent);
    }
  } catch (e) {}

  function getChunkTextElements() {
    var panel = document.getElementById("reading-panel");
    return panel ? panel.querySelectorAll(".chunk .chunk-text") : [];
  }

  function getSummaryTextElements() {
    var panel = document.getElementById("study-panel-summary");
    return panel ? panel.querySelectorAll(".summary-page-block .chunk-text") : [];
  }

  function applyTranslations(translations) {
    var chunkEls = getChunkTextElements();
    var summaryEls = getSummaryTextElements();
    var idx = 0;
    for (var i = 0; i < chunkEls.length && idx < translations.length; i++, idx++) {
      chunkEls[i].textContent = translations[idx] || chunkEls[i].textContent;
    }
    for (var j = 0; j < summaryEls.length && idx < translations.length; j++, idx++) {
      summaryEls[j].textContent = translations[idx] || summaryEls[j].textContent;
    }
  }

  function restoreOriginalTexts() {
    var chunkEls = getChunkTextElements();
    var summaryEls = getSummaryTextElements();
    for (var i = 0; i < chunkEls.length && i < originalChunkTexts.length; i++) {
      chunkEls[i].textContent = originalChunkTexts[i] || "";
    }
    for (var j = 0; j < summaryEls.length && j < originalSummaryTexts.length; j++) {
      summaryEls[j].textContent = originalSummaryTexts[j] || "";
    }
  }

  function langToTarget(langValue) {
    if (!langValue) return "en";
    if (langValue.indexOf("hi") !== -1) return "hi";
    if (langValue.indexOf("te") !== -1) return "te";
    return "en";
  }

  function onLanguageChange() {
    var target = langToTarget(langSelect ? langSelect.value : "en-US");
    if (target === "en") {
      restoreOriginalTexts();
      return;
    }
    var texts = [];
    if (originalChunkTexts.length) {
      texts = originalChunkTexts.slice();
    } else {
      var chunkEls = getChunkTextElements();
      for (var j = 0; j < chunkEls.length; j++) {
        texts.push(chunkEls[j].textContent || "");
      }
    }
    if (originalSummaryTexts.length) {
      texts = texts.concat(originalSummaryTexts);
    } else {
      var summaryEls = getSummaryTextElements();
      for (var k = 0; k < summaryEls.length; k++) {
        texts.push(summaryEls[k].textContent || "");
      }
    }
    if (texts.length === 0) return;
    if (langSelect) langSelect.disabled = true;
    var statusEl = document.getElementById("translate-status");
    if (statusEl) statusEl.textContent = "Translating…";
    var xhr = new XMLHttpRequest();
    xhr.open("POST", translateUrl);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    xhr.withCredentials = true;
    xhr.onload = function () {
      if (langSelect) langSelect.disabled = false;
      if (statusEl) statusEl.textContent = "";
      var res = {};
      try {
        res = JSON.parse(xhr.responseText || "{}");
      } catch (e) {}
      if (res.ok && res.translations && res.translations.length) {
        applyTranslations(res.translations);
      } else if (res.error && statusEl) {
        statusEl.textContent = res.error;
      }
    };
    xhr.onerror = function () {
      if (langSelect) langSelect.disabled = false;
      if (statusEl) statusEl.textContent = "Translation failed.";
    };
    xhr.send(JSON.stringify({ texts: texts, target: target }));
  }

  if (langSelect) {
    langSelect.addEventListener("change", function () {
      onLanguageChange();
    });
  }

  if (window.__focusTracking && focusDotEl && focusLabelEl) {
    setInterval(function () {
      var idle = window.__focusTracking.getIdleSeconds();
      var visible = document.visibilityState === "visible";
      if (!visible) {
        focusDotEl.classList.add("lost");
        focusLabelEl.textContent = "Tab in background";
      } else if (idle > 60) {
        focusDotEl.classList.add("lost");
        focusLabelEl.textContent = "Idle " + Math.floor(idle) + "s";
      } else {
        focusDotEl.classList.remove("lost");
        focusLabelEl.textContent = "Tracking focus";
      }
    }, 2000);
  }

  function endSession() {
    if (!sessionId || !sessionEndUrl) {
      if (sessionReportUrl) window.location.href = sessionReportUrl;
      return;
    }
    var payload = {
      session_id: sessionId,
      focus_log: window.__focusTracking ? window.__focusTracking.getFocusLog() : [],
      idle_seconds: window.__focusTracking ? window.__focusTracking.getIdleSeconds() : 0,
      tab_switches: window.__focusTracking ? window.__focusTracking.getTabSwitches() : 0
    };
    var xhr = new XMLHttpRequest();
    xhr.open("POST", sessionEndUrl);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    xhr.withCredentials = true;
    xhr.onload = function () {
      var res = {};
      try {
        res = JSON.parse(xhr.responseText || "{}");
      } catch (e) {}
      if (res.redirect) {
        window.location.href = res.redirect;
      } else if (sessionReportUrl) {
        window.location.href = sessionReportUrl;
      }
    };
    xhr.onerror = function () {
      if (sessionReportUrl) window.location.href = sessionReportUrl;
    };
    xhr.send(JSON.stringify(payload));
  }

  if (btnEndSession) {
    btnEndSession.addEventListener("click", endSession);
  }

  function getVoiceForLang(lang) {
    var voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    var langLower = (lang || "").toLowerCase();
    var primary = langLower.split("-")[0];
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      var vLang = (v.lang || "").toLowerCase();
      if (vLang === langLower || vLang.indexOf(primary) === 0) return v;
    }
    return null;
  }

  function langToTtsCode(langValue) {
    if (!langValue) return "en";
    if (langValue.indexOf("te") !== -1) return "te";
    if (langValue.indexOf("hi") !== -1) return "hi";
    return "en";
  }

  function setTtsButtonStop() {
    ttsRunning = true;
    if (!btnTts) return;
    btnTts.setAttribute("aria-label", "Stop read aloud");
    var icon = btnTts.querySelector(".icon-left, i");
    if (icon) {
      icon.className = "fas fa-stop icon-left";
    }
    btnTts.innerHTML = "<i class=\"fas fa-stop icon-left\"></i> Stop";
  }

  function setTtsButtonStart() {
    ttsRunning = false;
    currentTtsAudio = null;
    if (!btnTts) return;
    btnTts.setAttribute("aria-label", "Start read aloud");
    btnTts.innerHTML = "<i class=\"fas fa-play icon-left\"></i> Start";
  }

  function stopTtsPlayback() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (currentTtsAudio) {
      try {
        currentTtsAudio.pause();
        currentTtsAudio.currentTime = 0;
      } catch (e) {}
      currentTtsAudio = null;
    }
    setTtsButtonStart();
  }

  function getVisibleContentText() {
    var activePanel = document.querySelector(".study-content-panel.active");
    if (activePanel) {
      var content = activePanel.querySelector(".reading-panel");
      return content ? content.innerText : activePanel.innerText || "";
    }
    var panel = document.getElementById("reading-panel");
    return panel ? panel.innerText : "";
  }

  function getVisibleTextBlocks() {
    var activePanel = document.querySelector(".study-content-panel.active");
    if (!activePanel) return [];
    return activePanel.querySelectorAll(".chunk .chunk-text, .summary-page-block .chunk-text");
  }

  if (btnTts) {
    btnTts.addEventListener("click", function () {
      if (ttsRunning) {
        stopTtsPlayback();
        return;
      }
      var text = getVisibleContentText();
      if (!text) return;
      var langSelect = document.getElementById("lang-select");
      var lang = (langSelect && langSelect.value) ? langSelect.value : "en-US";
      var ttsCode = langToTtsCode(lang);
      var statusEl = document.getElementById("translate-status");

      if (ttsCode === "te" || ttsCode === "hi") {
        statusEl.textContent = "Loading…";
        var xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/tts");
        xhr.setRequestHeader("Content-Type", "application/json");
        xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
        xhr.withCredentials = true;
        xhr.responseType = "blob";
        xhr.onload = function () {
          if (statusEl) statusEl.textContent = "";
          if (xhr.status !== 200) {
            var msg = "Read aloud failed.";
            if (xhr.response && xhr.response instanceof Blob) {
              var reader = new FileReader();
              reader.onload = function () {
                try {
                  var j = JSON.parse(reader.result);
                  if (j && j.error) msg = j.error;
                } catch (e) {}
                if (statusEl) {
                  statusEl.textContent = msg;
                  setTimeout(function () { statusEl.textContent = ""; }, 6000);
                }
              };
              reader.readAsText(xhr.response);
            } else if (statusEl) {
              statusEl.textContent = msg;
              setTimeout(function () { statusEl.textContent = ""; }, 6000);
            }
            return;
          }
          var blob = xhr.response;
          if (!blob || blob.size < 100) {
            if (statusEl) {
              statusEl.textContent = "No audio received. Try again.";
              setTimeout(function () { statusEl.textContent = ""; }, 5000);
            }
            return;
          }
          var url = URL.createObjectURL(blob);
          currentTtsAudio = new Audio(url);
          currentTtsAudio.onended = function () {
            URL.revokeObjectURL(url);
            setTtsButtonStart();
          };
          currentTtsAudio.onerror = function () {
            URL.revokeObjectURL(url);
            setTtsButtonStart();
            if (statusEl) {
              statusEl.textContent = "Playback failed. Try another browser.";
              setTimeout(function () { statusEl.textContent = ""; }, 5000);
            }
          };
          setTtsButtonStop();
          currentTtsAudio.play();
        };
        xhr.onerror = function () {
          if (statusEl) {
            statusEl.textContent = "Network error. Check your connection and try again.";
            setTimeout(function () { statusEl.textContent = ""; }, 5000);
          }
        };
        xhr.send(JSON.stringify({ text: text.slice(0, 5000), lang: ttsCode }));
        return;
      }

      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        var blocks = getVisibleTextBlocks();
        var fullTextFromBlocks = "";
        for (var bi = 0; bi < blocks.length; bi++) {
          if (bi > 0) fullTextFromBlocks += "\n";
          fullTextFromBlocks += (blocks[bi].textContent || "");
        }
        var spokenText = fullTextFromBlocks.slice(0, 3000);
        var u = new SpeechSynthesisUtterance(spokenText);
        var ttsSpeedEl = document.getElementById("tts-speed");
        u.rate = ttsSpeedEl ? (parseFloat(ttsSpeedEl.value) || 0.9) : 0.9;
        u.pitch = 1;
        u.lang = lang;
        var voice = getVoiceForLang(lang);
        if (voice) u.voice = voice;
        setTtsButtonStop();
        u.onend = setTtsButtonStart;
        u.onerror = function () {
          setTtsButtonStart();
          if (statusEl) {
            statusEl.textContent = "Read aloud failed.";
            setTimeout(function () { statusEl.textContent = ""; }, 5000);
          }
        };
        window.speechSynthesis.speak(u);
      } else {
        alert("Text-to-speech is not supported in this browser.");
      }
    });
  }

  if ("speechSynthesis" in window) {
    if (window.speechSynthesis.getVoices().length) {
      window.speechSynthesis.getVoices();
    }
    document.addEventListener("voiceschanged", function () {
      window.speechSynthesis.getVoices();
    });
  }
})();
