/**
 * Study page: tabs, chunk navigation, chunk complete, rechunk, quiz forms, ADHD idle modal, focus audio (static files only).
 */
(function () {
  "use strict";

  function init() {
    var tabs = document.querySelectorAll(".study-tab");
    var panels = document.querySelectorAll(".study-content-panel");
    function showPanel(tabId) {
      tabs.forEach(function (t) {
        var isActive = t.getAttribute("data-tab") === tabId;
        t.classList.toggle("active", isActive);
        t.setAttribute("aria-selected", isActive ? "true" : "false");
      });
      panels.forEach(function (p) {
        var match = p.id === "study-panel-" + tabId;
        p.classList.toggle("active", match);
        p.hidden = !match;
      });
    }
    tabs.forEach(function (t) {
      t.addEventListener("click", function () {
        showPanel(t.getAttribute("data-tab"));
      });
    });

    var chunkArticles = document.querySelectorAll("#reading-panel .chunk");
    var totalChunks = chunkArticles.length;
    var currentChunkIdx = 0;
    var chunkStartTime = Date.now();
    var progressCurrent = document.getElementById("chunk-current");
    var progressTotal = document.getElementById("chunk-total");
    var wordCountEl = document.getElementById("chunk-word-count");
    var btnPrev = document.getElementById("btn-prev-chunk");
    var btnNext = document.getElementById("btn-next-chunk");
    var contentIdEl = document.getElementById("content-id");
    var sessionIdEl = document.getElementById("session-id");

    function updateChunkVisibility() {
      chunkStartTime = Date.now();
      chunkArticles.forEach(function (el, i) {
        el.hidden = i !== currentChunkIdx;
      });
      if (progressCurrent) progressCurrent.textContent = currentChunkIdx + 1;
      if (progressTotal) progressTotal.textContent = totalChunks;
      var wc =
        chunkArticles[currentChunkIdx] &&
        chunkArticles[currentChunkIdx].getAttribute("data-word-count");
      if (wordCountEl) wordCountEl.textContent = wc ? "(" + wc + " words)" : "";
      if (btnPrev) btnPrev.style.display = currentChunkIdx > 0 ? "" : "none";
      if (btnNext)
        btnNext.textContent =
          currentChunkIdx < totalChunks - 1 ? "Next chunk" : "Finish reading";
    }

    function sendChunkComplete(doneCb) {
      if (!contentIdEl || !contentIdEl.value) {
        if (doneCb) doneCb(false);
        return;
      }
      var activeSeconds = (Date.now() - chunkStartTime) / 1000;
      var payload = {
        content_id: parseInt(contentIdEl.value, 10),
        chunk_index: currentChunkIdx,
        active_seconds: activeSeconds,
      };
      if (sessionIdEl && sessionIdEl.value)
        payload.session_id = parseInt(sessionIdEl.value, 10);
      var xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/chunk_complete");
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.withCredentials = true;
      xhr.onload = function () {
        var ok = xhr.status >= 200 && xhr.status < 300;
        if (doneCb) doneCb(ok);
      };
      xhr.onerror = function () {
        if (doneCb) doneCb(false);
      };
      xhr.send(JSON.stringify(payload));
    }

    if (btnPrev)
      btnPrev.addEventListener("click", function () {
        if (currentChunkIdx > 0) {
          currentChunkIdx--;
          updateChunkVisibility();
        }
      });
    if (btnNext)
      btnNext.addEventListener("click", function () {
        if (currentChunkIdx < totalChunks - 1) {
          sendChunkComplete(function (ok) {
            if (ok) {
              currentChunkIdx++;
              updateChunkVisibility();
            }
          });
        } else {
          sendChunkComplete(function (ok) {
            if (ok) {
              window.location.reload();
            } else {
              var endBtn = document.getElementById("btn-end-session");
              if (endBtn) endBtn.focus();
            }
          });
        }
      });

    var btnRechunk = document.getElementById("btn-rechunk");
    if (btnRechunk && contentIdEl) {
      btnRechunk.addEventListener("click", function () {
        var payload = {
          content_id: parseInt(contentIdEl.value, 10),
          chunk_index: currentChunkIdx,
        };
        if (sessionIdEl && sessionIdEl.value)
          payload.session_id = parseInt(sessionIdEl.value, 10);
        var xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/rechunk");
        xhr.setRequestHeader("Content-Type", "application/json");
        xhr.withCredentials = true;
        xhr.onload = function () {
          var res = {};
          try {
            res = JSON.parse(xhr.responseText || "{}");
          } catch (e) {}
          if (res.ok) {
            alert(res.message || "Chunk simplified. Refreshing…");
            window.location.reload();
          } else if (res.error) alert(res.error);
        };
        xhr.send(JSON.stringify(payload));
      });
    }
    updateChunkVisibility();

    var quizTab = document.getElementById("study-tab-quiz");
    var quizStartTime = null;
    if (quizTab) {
      quizTab.addEventListener("click", function () {
        quizStartTime = Date.now();
      });
    }
    document.querySelectorAll(".study-quiz-form").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var contentId = form.getAttribute("data-content-id");
        var questions = form.querySelectorAll(".quiz-question");
        var statusEl = form.querySelector(".quiz-submit-status");
        if (statusEl) statusEl.textContent = "Submitting…";
        var quizTimeSec = quizStartTime
          ? (Date.now() - quizStartTime) / 1000
          : null;
        var sessionIdVal = sessionIdEl ? sessionIdEl.value : null;
        var correctCount = 0;
        var total = questions.length;
        function sendNext(i) {
          if (i >= total) {
            if (statusEl)
              statusEl.textContent =
                "Done. " + correctCount + "/" + total + " correct.";
            return;
          }
          var total = questions.length;
          var qEl = questions[i];
          var qId = qEl.getAttribute("data-question-id");
          var radio = form.querySelector('input[name="q-' + qId + '"]:checked');
          var selected = radio ? radio.value : "";
          var payload = {
            content_id: parseInt(contentId, 10),
            question_id: parseInt(qId, 10),
            selected_answer: selected,
          };
          if (sessionIdVal)
            payload.session_id = parseInt(sessionIdVal, 10);
          if (i === 0 && quizTimeSec != null)
            payload.quiz_time_seconds = quizTimeSec;
          var xhr = new XMLHttpRequest();
          xhr.open("POST", "/api/quiz_answer");
          xhr.setRequestHeader("Content-Type", "application/json");
          xhr.withCredentials = true;
          xhr.onload = function () {
            var res = {};
            try {
              res = JSON.parse(xhr.responseText || "{}");
            } catch (err) {}
            if (res.correct) correctCount++;
            var fb = document.getElementById("study-feedback-" + qId);
            if (fb) {
              fb.textContent = res.correct
                ? "Correct"
                : "Incorrect. Answer: " + (res.correct_answer || "");
              fb.className =
                "quiz-feedback " +
                (res.correct ? "quiz-feedback-correct" : "quiz-feedback-incorrect");
            }
            sendNext(i + 1);
          };
          xhr.onerror = function () {
            sendNext(i + 1);
          };
          xhr.send(JSON.stringify(payload));
        }
        sendNext(0);
      });
    });

    var adhdModal = document.getElementById("adhd-idle-modal");
    var adhdList = document.getElementById("adhd-flashcard-list");
    var adhdResume = document.getElementById("adhd-idle-resume");
    var adhdShown = false;
    function showAdhdIdleModal() {
      if (adhdShown || !adhdModal || !adhdList) return;
      var jsonEl = document.getElementById("original-summary-texts");
      var texts = [];
      try {
        if (jsonEl) texts = JSON.parse(jsonEl.textContent || "[]");
      } catch (e) {}
      var summary = texts[currentChunkIdx];
      if (summary && typeof summary === "string") {
        var bullets = summary
          .split(/\n|•\s*/)
          .map(function (s) {
            return s.trim();
          })
          .filter(Boolean)
          .slice(0, 5);
        adhdList.innerHTML = bullets
          .map(function (b) {
            return "<li>" + b + "</li>";
          })
          .join("");
      } else {
        adhdList.innerHTML =
          "<li>Take a short break, then continue reading.</li>";
      }
      adhdModal.hidden = false;
      adhdModal.style.display = "flex";
      adhdShown = true;
    }
    if (adhdResume)
      adhdResume.addEventListener("click", function () {
        if (adhdModal) {
          adhdModal.hidden = true;
          adhdModal.style.display = "none";
          adhdShown = false;
        }
      });
    setInterval(function () {
      if (adhdShown) return;
      if (
        window.__focusTracking &&
        window.__focusTracking.getIdleSeconds &&
        window.__focusTracking.getIdleSeconds() > 60
      ) {
        showAdhdIdleModal();
      }
    }, 15000);

    var focusAudioSelect = document.getElementById("focus-audio");
    var focusAudioVolume = document.getElementById("focus-audio-volume");
    var focusAudioEl = null;
    var focusAudioBase = "/static/audio/";
    var focusAudioExts = ["mp3", "ogg"];

    function stopFocusAudio() {
      if (focusAudioEl) {
        focusAudioEl.pause();
        focusAudioEl.currentTime = 0;
        focusAudioEl.src = "";
        focusAudioEl = null;
      }
    }

    function setFocusVolume() {
      var vol = 0.5;
      if (focusAudioVolume && focusAudioVolume.value)
        vol = Math.max(0, Math.min(1, focusAudioVolume.value / 100));
      if (focusAudioEl) focusAudioEl.volume = vol;
    }

    function startFocusAudio(type) {
      stopFocusAudio();
      if (type === "off") return;

      var fileNames = { white: "white-noise", rain: "rain", ambient: "ambient" };
      var name = fileNames[type] || "ambient";
      var tried = 0;

      function tryNextExt() {
        if (tried >= focusAudioExts.length) return;
        var ext = focusAudioExts[tried++];
        var url = focusAudioBase + name + "." + ext;
        var audio = new Audio();
        audio.loop = true;
        audio.volume =
          focusAudioVolume && focusAudioVolume.value
            ? focusAudioVolume.value / 100
            : 0.5;
        audio.onerror = function () {
          tryNextExt();
        };
        audio.oncanplaythrough = function () {
          focusAudioEl = audio;
          setFocusVolume();
          audio.play().catch(function () {});
        };
        audio.src = url;
      }
      tryNextExt();
    }

    if (focusAudioSelect) {
      focusAudioSelect.addEventListener("change", function () {
        startFocusAudio(focusAudioSelect.value);
      });
    }
    if (focusAudioVolume) {
      focusAudioVolume.addEventListener("input", function () {
        setFocusVolume();
      });
    }
    var btnFocusPlay = document.getElementById("btn-focus-play");
    var btnFocusPause = document.getElementById("btn-focus-pause");
    if (btnFocusPlay) {
      btnFocusPlay.addEventListener("click", function () {
        startFocusAudio(focusAudioSelect ? focusAudioSelect.value : "off");
      });
    }
    if (btnFocusPause) {
      btnFocusPause.addEventListener("click", function () {
        stopFocusAudio();
      });
    }
  }
  // expose for SPA clients to re-run initialization after dynamic renders
  window.NLInit = window.NLInit || {};
  window.NLInit.studyPage = init;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
