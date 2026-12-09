/* NavoPrep: test runner, timer, auto-marking and saved results (stored only in this browser). */
(function () {
  "use strict";

  /* Dark browser bar on phones, to match the dark theme */
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute("content", "#040406");

  var STORE_KEY = "navoprep:results";

  function loadResults() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  function saveResult(id, correct, total) {
    try {
      var all = loadResults();
      var prev = all[id] || {};
      all[id] = {
        last: correct,
        total: total,
        best: Math.max(prev.best || 0, correct),
        tries: (prev.tries || 0) + 1,
        date: new Date().toISOString().slice(0, 10)
      };
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) { /* storage blocked: the result is still shown on screen */ }
  }

  /* Best scores on list pages */
  function showBestScores() {
    var results = loadResults();
    document.querySelectorAll("[data-best]").forEach(function (el) {
      var r = results[el.getAttribute("data-best")];
      if (r && r.scaled) el.textContent = "Your best: " + r.best + (r.max ? "/" + r.max : "") + " (" + r.tries + (r.tries === 1 ? " try" : " tries") + ")";
      else if (r) el.textContent = "Your best: " + r.best + "/" + r.total + " (" + r.tries + (r.tries === 1 ? " try" : " tries") + ")";
    });
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  function norm(s) {
    return String(s).toLowerCase().trim().replace(/\s+/g, " ").replace(/^\$/, "").replace(/[.,]$/, "");
  }
  function sameAnswer(given, accepted) {
    var g = norm(given);
    if (!g) return false;
    return accepted.some(function (a) {
      var t = norm(a);
      if (g === t) return true;
      var gn = Number(g.replace(/,/g, "")), tn = Number(t.replace(/,/g, ""));
      if (!isNaN(gn) && !isNaN(tn) && g !== "" ) return Math.abs(gn - tn) < 1e-9;
      if (/^-?\d+\/\d+$/.test(g)) {
        var p = g.split("/"), v = Number(p[0]) / Number(p[1]);
        if (!isNaN(tn)) return Math.abs(v - tn) < 1e-9;
      }
      return false;
    });
  }

  /* Rough IELTS Academic Reading band, scaled to a 40-question paper */
  function ieltsBand(correct, total) {
    var raw = Math.round(correct / total * 40);
    var table = [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]];
    for (var i = 0; i < table.length; i++) if (raw >= table[i][0]) return table[i][1];
    return 2;
  }

  function runTest() {
    var dataEl = document.getElementById("test-data");
    if (!dataEl) return;
    var test = JSON.parse(dataEl.textContent);
    var root = document.getElementById("test-root");
    var startBtn = document.getElementById("start-btn");
    var all = [];
    test.groups.forEach(function (g) { g.questions.forEach(function (q) { all.push(q); }); });

    var html = "";
    var n = 0;
    if (test.passage) html += '<div class="split has-passage"><article class="passage">' + test.passage + "</article><div>";
    else html += '<div class="split"><div>';
    test.groups.forEach(function (g) {
      if (g.title) html += '<h2 class="group-title">' + esc(g.title) + "</h2>";
      if (g.note) html += '<p class="group-note">' + esc(g.note) + "</p>";
      g.questions.forEach(function (q) {
        var i = n++;
        html += '<div class="q" id="q' + i + '"><div class="num">Question ' + (i + 1) + "</div>";
        if (q.context) html += '<div class="context">' + q.context + "</div>";
        html += '<div class="stem">' + q.stem + "</div>";
        if (q.type === "input") {
          html += '<input type="text" name="q' + i + '" autocomplete="off" aria-label="Your answer to question ' + (i + 1) + '">';
        } else {
          html += '<div class="opts">';
          q.options.forEach(function (o, j) {
            html += '<label class="opt" data-j="' + j + '"><input type="radio" name="q' + i + '" value="' + j + '"><span>' + o + "</span></label>";
          });
          html += "</div>";
        }
        html += '<div class="feedback"></div></div>';
      });
    });
    html += '<div class="submit-row"><button class="btn" id="submit-btn" type="button">Check my answers</button></div>';
    html += '<div class="result" id="result"></div></div></div>';
    root.innerHTML = html;

    var bar = document.getElementById("test-bar");
    var timerEl = document.getElementById("timer");
    var progressEl = document.getElementById("progress");
    var secondsLeft = test.minutes * 60;
    var tick = null;
    var finished = false;

    function fmt(s) { var m = Math.floor(s / 60), r = s % 60; return m + ":" + (r < 10 ? "0" : "") + r; }
    function answeredCount() {
      var c = 0;
      all.forEach(function (q, i) {
        if (q.type === "input") { if (root.querySelector('input[name="q' + i + '"]').value.trim()) c++; }
        else if (root.querySelector('input[name="q' + i + '"]:checked')) c++;
      });
      return c;
    }
    function updateProgress() { progressEl.textContent = answeredCount() + " of " + all.length + " answered"; }
    root.addEventListener("input", updateProgress);
    root.addEventListener("change", updateProgress);

    startBtn.addEventListener("click", function () {
      startBtn.closest(".start-box").hidden = true;
      root.hidden = false;
      bar.hidden = false;
      if (test.calculator && window.NavoCalc) window.NavoCalc.attach(bar);
      timerEl.textContent = fmt(secondsLeft);
      updateProgress();
      tick = setInterval(function () {
        secondsLeft--;
        timerEl.textContent = fmt(Math.max(secondsLeft, 0));
        if (secondsLeft <= 60) timerEl.classList.add("low");
        if (secondsLeft <= 0) { clearInterval(tick); finish(true); }
      }, 1000);
      root.querySelector(".q").scrollIntoView({ behavior: "smooth", block: "center" });
    });

    document.getElementById("submit-btn").addEventListener("click", function () {
      var left = all.length - answeredCount();
      if (left > 0 && !confirmUnanswered(left)) return;
      finish(false);
    });

    function confirmUnanswered(left) {
      var btn = document.getElementById("submit-btn");
      if (btn.dataset.armed) return true;
      btn.dataset.armed = "1";
      btn.textContent = left + " unanswered. Click again to check anyway";
      return false;
    }

    function finish(timeUp) {
      if (finished) return;
      finished = true;
      clearInterval(tick);
      var correct = 0;
      all.forEach(function (q, i) {
        var box = document.getElementById("q" + i);
        var ok, rightText;
        if (q.type === "input") {
          var inp = box.querySelector("input");
          ok = sameAnswer(inp.value, q.answer);
          inp.classList.add(ok ? "correct" : "wrong");
          inp.readOnly = true;
          rightText = q.answer[0];
        } else {
          var picked = box.querySelector("input:checked");
          ok = picked && Number(picked.value) === q.answer;
          box.querySelectorAll(".opt").forEach(function (l) {
            var j = Number(l.getAttribute("data-j"));
            if (j === q.answer) l.classList.add("correct");
            else if (picked && j === Number(picked.value)) l.classList.add("wrong");
            l.querySelector("input").disabled = true;
          });
          rightText = q.options[q.answer];
        }
        if (ok) correct++;
        box.classList.add("done");
        box.querySelector(".feedback").innerHTML =
          '<span class="verdict ' + (ok ? "ok" : "no") + '">' + (ok ? "Correct." : "Not quite. Correct answer: " + rightText) + "</span>" +
          (q.explain ? "<div>" + q.explain + "</div>" : "");
      });
      saveResult(test.id, correct, all.length);
      var pct = Math.round(correct / all.length * 100);
      var extra = "";
      if (test.kind === "ielts") extra = "<p>Rough band estimate: <b>" + ieltsBand(correct, all.length) + "</b>. This is scaled from a short practice set, so treat it as a guide only.</p>";
      else extra = "<p>" + (pct >= 80 ? "Strong result. Try the next set or time yourself more strictly." : pct >= 50 ? "Good base. Read the explanations for the ones you missed, then try again tomorrow." : "Read every explanation below, then retry this set before moving on.") + "</p>";
      var res = document.getElementById("result");
      res.innerHTML = (timeUp ? "<p><b>Time is up.</b> Your answers were checked automatically.</p>" : "") +
        '<div class="score">' + correct + " / " + all.length + "</div><p>" + pct + "% correct</p>" + extra +
        '<div class="btn-row"><a class="btn" href="">Try again</a><a class="btn secondary" href="' + test.back + '">More tests</a></div>';
      res.classList.add("show");
      document.getElementById("submit-btn").hidden = true;
      timerEl.textContent = "Finished";
      res.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  /* IELTS Writing practice: word count, timer, saved draft */
  function runWriting() {
    var area = document.getElementById("essay");
    if (!area) return;
    var countEl = document.getElementById("word-count");
    var timerEl = document.getElementById("w-timer");
    var promptSel = document.getElementById("prompt-select");
    var promptBox = document.getElementById("prompt-box");
    var DRAFT = "navoprep:essay";
    try { area.value = localStorage.getItem(DRAFT) || ""; } catch (e) {}
    function count() {
      var w = area.value.trim() ? area.value.trim().split(/\s+/).length : 0;
      countEl.textContent = w + " words" + (w < 250 ? " (aim for at least 250)" : "");
      try { localStorage.setItem(DRAFT, area.value); } catch (e) {}
    }
    area.addEventListener("input", count);
    count();
    promptSel.addEventListener("change", function () { promptBox.textContent = promptSel.value; });
    promptBox.textContent = promptSel.value;
    var left = 40 * 60, t = null;
    document.getElementById("w-start").addEventListener("click", function () {
      if (t) return;
      t = setInterval(function () {
        left--;
        var m = Math.floor(left / 60), s = left % 60;
        timerEl.textContent = m + ":" + (s < 10 ? "0" : "") + s;
        if (left <= 300) timerEl.classList.add("low");
        if (left <= 0) { clearInterval(t); timerEl.textContent = "Time is up"; }
      }, 1000);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    showBestScores();
    runTest();
    runWriting();
    var y = document.getElementById("year");
    if (y) y.textContent = new Date().getFullYear();
  });
})();
