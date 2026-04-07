/**
 * Learn page: tabs (Summary/Quiz) and quiz form submit with results modal.
 */
(function () {
  "use strict";

  function initTabs() {
    var tabs = document.querySelectorAll(".learn-tab");
    var panels = document.querySelectorAll(".learn-panel");
    function showPanel(tabId) {
      tabs.forEach(function (t) {
        var isActive = t.getAttribute("data-tab") === tabId;
        t.classList.toggle("active", isActive);
        t.setAttribute("aria-selected", isActive ? "true" : "false");
      });
      panels.forEach(function (p) {
        var match = p.id === "learn-panel-" + tabId;
        p.classList.toggle("active", match);
        p.hidden = !match;
      });
    }
    tabs.forEach(function (t) {
      t.addEventListener("click", function () {
        showPanel(t.getAttribute("data-tab"));
      });
    });
  }

  function initQuiz() {
    var dataEl = document.getElementById("learn-quiz-data");
    var form = document.getElementById("quiz-form");
    if (!dataEl || !form) return;

    var data = { contentId: 0, quizLength: 0 };
    try {
      if (dataEl.textContent) data = JSON.parse(dataEl.textContent);
    } catch (e) {}

    var total = data.quizLength || 0;
    var correctCount = 0;
    var contentId = data.contentId || 0;
    var apiUrl = "/api/quiz_answer";
    var submitted = false;

    function disableAllQuestions() {
      document.querySelectorAll(".quiz-question").forEach(function (qEl) {
        var radios = qEl.querySelectorAll("input[type='radio']");
        for (var i = 0; i < radios.length; i++) radios[i].disabled = true;
      });
    }

    var resultsByQuestion = {};
    function showFeedback(questionId, correct, correctAnswer) {
      resultsByQuestion[questionId] = { correct: correct, correctAnswer: correctAnswer };
      var el = document.getElementById("feedback-" + questionId);
      if (!el) return;
      el.textContent = "";
      if (correct) {
        el.className = "quiz-feedback quiz-feedback-correct";
        el.appendChild(document.createTextNode("\u2713 Correct!"));
      } else {
        el.className = "quiz-feedback quiz-feedback-incorrect";
        var msg = "Wrong. Correct answer: " + (correctAnswer || "");
        el.appendChild(document.createTextNode(msg));
      }
    }

    function updateScore() {
      var correctEl = document.getElementById("quiz-correct");
      if (correctEl) correctEl.textContent = correctCount;
    }

    function showQuizResultsModal(correct, totalQ) {
      var modal = document.getElementById("quiz-results-modal");
      var scoreEl = document.getElementById("quiz-results-score");
      var percentEl = document.getElementById("quiz-results-percent");
      var messageEl = document.getElementById("quiz-results-message");
      var summaryEl = document.getElementById("quiz-results-summary");
      var badgeEl = document.getElementById("quiz-results-badge");
      if (!modal || !scoreEl) return;
      var pct = totalQ > 0 ? Math.round((correct / totalQ) * 100) : 0;
      scoreEl.textContent = correct + " / " + totalQ + " correct";
      if (percentEl) percentEl.textContent = pct + "%";
      if (badgeEl) {
        badgeEl.classList.remove("badge-excellent", "badge-good", "badge-fair", "badge-poor");
        if (pct >= 90) badgeEl.classList.add("badge-excellent");
        else if (pct >= 70) badgeEl.classList.add("badge-good");
        else if (pct >= 50) badgeEl.classList.add("badge-fair");
        else badgeEl.classList.add("badge-poor");
      }
      if (pct >= 90) messageEl.textContent = "Excellent! You know this material well.";
      else if (pct >= 70) messageEl.textContent = "Great job! Keep reviewing to strengthen your understanding.";
      else if (pct >= 50) messageEl.textContent = "Good effort. Try the Summary tab and quiz again.";
      else messageEl.textContent = "Keep practicing. Review the content and try again.";
      summaryEl.innerHTML = "";
      var questions = document.querySelectorAll(".quiz-question");
      questions.forEach(function (qEl, idx) {
        var qId = qEl.getAttribute("data-question-id");
        var res = resultsByQuestion[qId];
        var item = document.createElement("div");
        item.className = "quiz-results-item " + (res && res.correct ? "correct" : "incorrect");
        item.innerHTML =
          "<span class=\"quiz-results-item-num\">Q" +
          (idx + 1) +
          "</span> " +
          (res && res.correct
            ? "<i class=\"fas fa-check-circle\"></i> Correct"
            : "<i class=\"fas fa-times-circle\"></i> Wrong" + (res && res.correctAnswer ? " — " + res.correctAnswer : ""));
        summaryEl.appendChild(item);
      });
      modal.hidden = false;
      modal.setAttribute("aria-hidden", "false");
      modal.classList.add("modal-open");
      document.body.classList.add("modal-open-body");
    }

    function closeQuizResultsModal() {
      var modal = document.getElementById("quiz-results-modal");
      if (!modal) return;
      modal.hidden = true;
      modal.setAttribute("aria-hidden", "true");
      modal.classList.remove("modal-open");
      document.body.classList.remove("modal-open-body");
    }

    var closeBtn = document.getElementById("quiz-results-close");
    var dismissBtn = document.getElementById("quiz-results-dismiss");
    var backdrop = document.getElementById("quiz-results-backdrop");
    if (closeBtn) closeBtn.addEventListener("click", closeQuizResultsModal);
    if (dismissBtn) dismissBtn.addEventListener("click", closeQuizResultsModal);
    if (backdrop) backdrop.addEventListener("click", closeQuizResultsModal);
    var modal = document.getElementById("quiz-results-modal");
    if (modal) {
      modal.addEventListener("keydown", function (e) {
        if (e.key === "Escape") closeQuizResultsModal();
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (submitted) return;
      var statusEl = document.getElementById("quiz-submit-status");
      var submitBtn = document.getElementById("quiz-submit");
      var questions = document.querySelectorAll(".quiz-question");
      var toSubmit = [];
      questions.forEach(function (qEl) {
        var questionId = qEl.getAttribute("data-question-id");
        var checked = qEl.querySelector("input[type='radio']:checked");
        if (checked) toSubmit.push({ questionId: questionId, selected: checked.value });
      });
      if (toSubmit.length === 0) {
        if (statusEl) statusEl.textContent = "Please select at least one answer.";
        return;
      }
      submitted = true;
      if (submitBtn) submitBtn.disabled = true;
      if (statusEl) statusEl.textContent = "Evaluating...";
      correctCount = 0;
      var pending = toSubmit.length;
      toSubmit.forEach(function (item) {
        var req = new XMLHttpRequest();
        req.open("POST", apiUrl);
        req.setRequestHeader("Content-Type", "application/json");
        req.setRequestHeader("X-Requested-With", "XMLHttpRequest");
        req.onload = function () {
          var res = {};
          try {
            res = JSON.parse(req.responseText || "{}");
          } catch (e) {}
          if (res.ok) {
            if (res.correct) correctCount++;
            showFeedback(item.questionId, res.correct, res.correct_answer);
          } else {
            showFeedback(item.questionId, false, "—");
          }
          pending--;
          if (pending === 0) {
            disableAllQuestions();
            updateScore();
            if (statusEl) statusEl.textContent = "Done. Score: " + correctCount + " / " + toSubmit.length;
            showQuizResultsModal(correctCount, toSubmit.length);
          }
        };
        req.onerror = function () {
          showFeedback(item.questionId, false, "—");
          pending--;
          if (pending === 0) {
            disableAllQuestions();
            updateScore();
            if (statusEl) statusEl.textContent = "Done.";
            showQuizResultsModal(correctCount, toSubmit.length);
          }
        };
        req.send(
          JSON.stringify({
            content_id: contentId,
            question_id: parseInt(item.questionId, 10),
            selected_answer: item.selected,
          })
        );
      });
    });
  }

  function init() {
    initTabs();
    initQuiz();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
  // expose for SPA clients to re-run initialization after dynamic renders
  window.NLInit = window.NLInit || {};
  window.NLInit.learn = init;
})();
