/* NavoPrep full-length SAT mock: four timed modules, a break, auto-marking and a 400-1600 score estimate.
   Adaptive like Bluebook: a section's Module 2 is the harder or the easier version, depending on
   how many Module 1 questions in that section were answered correctly (section "route" in the data). */
(function () {
  "use strict";
  var STORE_KEY = "navoprep:results";
  var dataEl = document.getElementById("mock-data");
  if (!dataEl) return;
  var test = JSON.parse(dataEl.textContent);
  var startBtn = document.getElementById("mock-start");
  startBtn.disabled = true;
  startBtn.textContent = "Loading questions...";
  var loads = [];
  function load(url, put) {
    loads.push(fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(put));
  }
  test.sections.forEach(function (s) {
    s.modules.forEach(function (m, k) {
      if (typeof m === "string") load(m, function (j) { s.modules[k] = j; });
      else if (m && m.easier && m.harder) {
        ["easier", "harder"].forEach(function (lv) { if (typeof m[lv] === "string") load(m[lv], function (j) { m[lv] = j; }); });
      }
    });
  });
  Promise.all(loads).then(init, function () { startBtn.textContent = "Could not load the test. Please reload the page."; });

  function init() {
  startBtn.disabled = false;
  startBtn.textContent = "Start the test";
  /* One entry per module slot. An adaptive slot holds both versions until Module 1 is marked. */
  var modules = [];
  test.sections.forEach(function (s, si) {
    s.modules.forEach(function (m, k) {
      var adaptive = !!(m.easier && m.harder);
      var shown = adaptive ? m.harder : m;
      modules.push({ section: si, slot: k, adaptive: adaptive, versions: adaptive ? m : null, level: null,
        title: shown.title, minutes: shown.minutes, questions: shown.questions });
    });
  });
  var answers = modules.map(function (m) { return m.questions.map(function () { return null; }); });
  var flags = modules.map(function (m) { return m.questions.map(function () { return false; }); });
  var current = -1, secondsLeft = 0, tick = null, inProgress = false;

  var stage = document.getElementById("mock-stage");
  var bar = document.getElementById("mock-bar");
  var timerEl = document.getElementById("mock-timer");
  var titleEl = document.getElementById("mock-title");

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmt(s) { s = Math.max(0, s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (r < 10 ? "0" : "") + r; }

  function norm(s) { return String(s).toLowerCase().trim().replace(/\s+/g, "").replace(/−/g, "-").replace(/^\+/, ""); }
  function sameAnswer(given, accepted) {
    var g = norm(given);
    if (!g) return false;
    function val(t) {
      if (/^-?\d+\/\d+$/.test(t)) { var p = t.split("/"); return Number(p[0]) / Number(p[1]); }
      var n = Number(t.replace(/,/g, "")); return isNaN(n) ? null : n;
    }
    return accepted.some(function (a) {
      var t = norm(a);
      if (g === t) return true;
      var gv = val(g), tv = val(t);
      return gv !== null && tv !== null && Math.abs(gv - tv) < 1e-6;
    });
  }

  window.addEventListener("beforeunload", function (e) { if (inProgress) { e.preventDefault(); e.returnValue = ""; } });

  function startTimer(seconds, onEnd) {
    clearInterval(tick);
    secondsLeft = seconds;
    timerEl.textContent = fmt(secondsLeft);
    timerEl.classList.remove("low");
    tick = setInterval(function () {
      secondsLeft--;
      timerEl.textContent = fmt(secondsLeft);
      if (secondsLeft <= 300) timerEl.classList.add("low");
      if (secondsLeft <= 0) { clearInterval(tick); onEnd(); }
    }, 1000);
  }

  /* Number of correct answers in Module 1 of a section. */
  function firstModuleCorrect(si) {
    var c = 0;
    modules.forEach(function (m, i) {
      if (m.section !== si || m.slot !== 0) return;
      m.questions.forEach(function (q, j) { if (isRight(q, answers[i][j])) c++; });
    });
    return c;
  }
  function routeNeed(si) {
    var s = test.sections[si];
    if (s.route) return s.route;
    var first = modules.filter(function (m) { return m.section === si && m.slot === 0; })[0];
    return Math.ceil(first.questions.length * 2 / 3);
  }
  /* Pick the harder or easier Module 2, like Bluebook does after Module 1. */
  function route(i) {
    var m = modules[i];
    if (!m || !m.adaptive || m.level) return;
    m.firstCorrect = firstModuleCorrect(m.section);
    m.need = routeNeed(m.section);
    m.level = m.firstCorrect >= m.need ? "harder" : "easier";
    var v = m.versions[m.level];
    m.title = v.title; m.minutes = v.minutes; m.questions = v.questions;
    answers[i] = v.questions.map(function () { return null; });
    flags[i] = v.questions.map(function () { return false; });
  }

  /* Bluebook-style view: one question at a time, Back / Next, a question navigator,
     Mark for Review and an answer eliminator (ABC). */
  var pos = 0, onReview = false, elimOn = false, struck = [];

  function renderModule(i) {
    route(i);
    current = i;
    var m = modules[i];
    inProgress = true;
    bar.hidden = false;
    titleEl.textContent = m.title;
    struck[i] = struck[i] || m.questions.map(function () { return []; });
    var isMath = test.sections[m.section].name === "Math";
    if (window.NavoCalc) { if (isMath) window.NavoCalc.attach(bar); else window.NavoCalc.detach(); }
    var html = '<div class="bb">';
    if (isMath) {
      html += '<details class="refsheet"><summary>Math reference sheet</summary><ul>' +
        "<li>Circle: A = &pi;r&sup2;, C = 2&pi;r. A circle has 360&deg; (2&pi; radians).</li>" +
        "<li>Rectangle: A = lw. Triangle: A = &frac12;bh. Pythagorean theorem: c&sup2; = a&sup2; + b&sup2;.</li>" +
        "<li>Special right triangles: 30&deg;-60&deg;-90&deg; sides x, x&radic;3, 2x. 45&deg;-45&deg;-90&deg; sides s, s, s&radic;2.</li>" +
        "<li>Box: V = lwh. Cylinder: V = &pi;r&sup2;h. Sphere: V = (4/3)&pi;r&sup3;. Cone: V = (1/3)&pi;r&sup2;h. Pyramid: V = (1/3)lwh.</li>" +
        "<li>The angles of a triangle add up to 180&deg;.</li></ul>" +
        '<p>A calculator is allowed on every Math question. Press Calculator in the bar at the top to open the Desmos graphing calculator, the same one the digital SAT uses.</p></details>';
    }
    html += '<div class="bb-q" id="bb-q"></div>' +
      '<div class="bb-pop" id="bb-pop" hidden></div>' +
      '<div class="bb-foot"><button class="btn secondary" id="bb-back" type="button">Back</button>' +
      '<button class="bb-navbtn" id="bb-navbtn" type="button" aria-expanded="false" aria-controls="bb-pop"></button>' +
      '<button class="btn" id="bb-next" type="button">Next</button></div></div>';
    stage.innerHTML = html;
    stage.addEventListener("input", onAnswer);
    stage.addEventListener("change", onAnswer);
    stage.addEventListener("click", onClick);
    showQuestion(0);
    startTimer(m.minutes * 60, function () { endModule(true); });
  }

  function showQuestion(j) {
    var m = modules[current], q = m.questions[j], isMath = test.sections[m.section].name === "Math";
    pos = j; onReview = false;
    var split = q.context && !isMath;
    var a = answers[current][j], s = struck[current][j];
    var h = '<div class="bb-layout' + (split ? " split" : "") + '">';
    if (split) h += '<div class="bb-pass">' + q.context + "</div>";
    h += '<div class="bb-main q" id="mq' + j + '"><div class="bb-head"><span class="bb-num">' + (j + 1) + "</span>" +
      '<label class="bb-flag"><input type="checkbox" data-flag="' + j + '"' + (flags[current][j] ? " checked" : "") + "> Mark for Review</label>" +
      (q.type === "input" ? "" : '<button type="button" class="bb-elim' + (elimOn ? " on" : "") + '" aria-pressed="' + elimOn + '" title="Cross out answer choices">ABC</button>') + "</div>";
    if (q.context && !split) h += '<div class="context">' + q.context + "</div>";
    h += '<div class="stem">' + q.stem + "</div>";
    if (q.type === "input") {
      h += '<input type="text" data-q="' + j + '" autocomplete="off" value="' + (a === null ? "" : esc(a)) + '" aria-label="Your answer to question ' + (j + 1) + '"><p class="hint">Type a number. Fractions like 7/2 and decimals like 3.5 are both fine. Use - for negative numbers.</p>';
    } else {
      h += '<div class="opts' + (elimOn ? " elim" : "") + '">';
      q.options.forEach(function (o, k) {
        var off = s.indexOf(k) >= 0;
        h += '<div class="bb-opt' + (off ? " struck" : "") + '"><label class="opt"><input type="radio" name="mq' + j + '" data-q="' + j + '" value="' + k + '"' + (a === k ? " checked" : "") + '><span class="letter">' + "ABCD"[k] + "</span><span>" + o + "</span></label>" +
          '<button type="button" class="bb-x" data-x="' + k + '" aria-label="' + (off ? "Undo cross-out of " : "Cross out ") + "ABCD"[k] + '">' + (off ? "Undo" : "ABCD"[k]) + "</button></div>";
      });
      h += "</div>";
    }
    h += "</div></div>";
    document.getElementById("bb-q").innerHTML = h;
    document.getElementById("bb-back").disabled = j === 0;
    document.getElementById("bb-next").textContent = "Next";
    closePop();
    drawNav();
    window.scrollTo({ top: 0 });
  }

  function showReview() {
    var m = modules[current], left = 0, flagged = 0;
    onReview = true;
    answers[current].forEach(function (v, j) { if (v === null) left++; if (flags[current][j]) flagged++; });
    document.getElementById("bb-q").innerHTML = '<div class="bb-review"><h2>Check your work</h2>' +
      "<p>You can still go back to any question in this module before you move on. Choose a question below to open it.</p>" +
      '<p class="hint">' + (left ? left + " unanswered" : "Every question is answered") + (flagged ? ", " + flagged + " marked for review" : "") + ".</p>" +
      gridHtml() + "</div>";
    document.getElementById("bb-back").disabled = false;
    document.getElementById("bb-next").textContent = current === modules.length - 1 ? "Finish the test" : "Submit this module";
    closePop();
    drawNav();
    window.scrollTo({ top: 0 });
  }

  function gridHtml() {
    var h = '<div class="mock-nav bb-grid">';
    answers[current].forEach(function (v, j) {
      h += '<button type="button" data-go="' + j + '" class="' + (v !== null ? "answered" : "") + (flags[current][j] ? " flagged" : "") + (!onReview && j === pos ? " here" : "") + '">' + (j + 1) + "</button>";
    });
    return h + '</div><p class="hint bb-key"><span class="k answered"></span> answered <span class="k"></span> unanswered <span class="k flagged"></span> marked for review</p>';
  }

  function closePop() {
    var p = document.getElementById("bb-pop"), b = document.getElementById("bb-navbtn");
    if (p) p.hidden = true;
    if (b) b.setAttribute("aria-expanded", "false");
  }

  function onClick(e) {
    var t = e.target.closest("button");
    if (!t || !stage.contains(t)) return;
    if (t.id === "bb-next") {
      if (onReview) return endModule(false);
      if (pos < modules[current].questions.length - 1) showQuestion(pos + 1); else showReview();
    } else if (t.id === "bb-back") {
      if (onReview) showQuestion(modules[current].questions.length - 1); else if (pos > 0) showQuestion(pos - 1);
    } else if (t.id === "bb-navbtn") {
      var p = document.getElementById("bb-pop"), open = p.hidden;
      if (open) p.innerHTML = '<div class="bb-pop-head"><b>' + esc(modules[current].title) + '</b><button type="button" class="bb-close" aria-label="Close">&times;</button></div>' + gridHtml() +
        '<button type="button" class="btn secondary bb-toreview">Go to review page</button>';
      p.hidden = !open;
      t.setAttribute("aria-expanded", String(open));
    } else if (t.classList.contains("bb-close")) {
      closePop();
    } else if (t.classList.contains("bb-toreview")) {
      showReview();
    } else if (t.hasAttribute("data-go")) {
      showQuestion(Number(t.getAttribute("data-go")));
    } else if (t.classList.contains("bb-elim")) {
      elimOn = !elimOn;
      showQuestion(pos);
    } else if (t.hasAttribute("data-x")) {
      var k = Number(t.getAttribute("data-x")), s = struck[current][pos], at = s.indexOf(k);
      if (at >= 0) s.splice(at, 1); else { s.push(k); if (answers[current][pos] === k) answers[current][pos] = null; }
      showQuestion(pos);
    }
  }

  function onAnswer(e) {
    var t = e.target;
    if (t.hasAttribute("data-flag")) { flags[current][Number(t.getAttribute("data-flag"))] = t.checked; drawNav(); return; }
    if (!t.hasAttribute("data-q")) return;
    var j = Number(t.getAttribute("data-q"));
    if (t.type === "radio") {
      var k = Number(t.value), s = struck[current][j], at = s.indexOf(k);
      answers[current][j] = k;
      if (at >= 0) { s.splice(at, 1); showQuestion(j); return; }
    } else answers[current][j] = t.value.trim() || null;
    drawNav();
  }

  function drawNav() {
    var a = answers[current], done = 0;
    a.forEach(function (v) { if (v !== null) done++; });
    var b = document.getElementById("bb-navbtn");
    if (b) b.innerHTML = (onReview ? "Review page" : "Question " + (pos + 1) + " of " + a.length) + ' <span aria-hidden="true">&#9662;</span>';
    document.getElementById("mock-progress").textContent = done + " of " + a.length + " answered";
  }

  document.addEventListener("keydown", function (e) {
    if (!inProgress || !document.getElementById("bb-q") || e.altKey || e.ctrlKey || e.metaKey) return;
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" && e.target.type === "text" || tag === "textarea") return;
    if (e.key === "ArrowRight") { e.preventDefault(); document.getElementById("bb-next").click(); }
    if (e.key === "ArrowLeft" && !document.getElementById("bb-back").disabled) { e.preventDefault(); document.getElementById("bb-back").click(); }
  });

  function endModule(timeUp) {
    clearInterval(tick);
    stage.removeEventListener("input", onAnswer);
    stage.removeEventListener("change", onAnswer);
    stage.removeEventListener("click", onClick);
    var next = current + 1;
    if (next >= modules.length) return showResults();
    route(next);
    var switchingSection = modules[next].section !== modules[current].section;
    var msg = timeUp ? "<p><b>Time is up</b> for " + esc(modules[current].title) + ". Your answers were saved.</p>" : "";
    if (switchingSection) {
      titleEl.textContent = "Break";
      document.getElementById("mock-progress").textContent = "";
      stage.innerHTML = '<div class="test-head">' + msg + "<h2>Take a " + test.breakMinutes + "-minute break</h2>" +
        "<p>The Reading and Writing section is finished. Stand up, drink some water, and come back for the Math section. Math starts automatically when the break ends, or you can start it now.</p>" +
        '<button class="btn" id="next-btn" type="button">Start Math now</button></div>';
      startTimer(test.breakMinutes * 60, function () { renderModule(next); });
    } else {
      clearInterval(tick);
      timerEl.textContent = fmt(modules[next].minutes * 60);
      titleEl.textContent = modules[next].title;
      document.getElementById("mock-progress").textContent = "";
      stage.innerHTML = '<div class="test-head">' + msg + "<h2>" + esc(modules[current].title) + " is complete</h2>" +
        "<p>Next: " + esc(modules[next].title) + ", " + modules[next].questions.length + " questions in " + modules[next].minutes + " minutes. The timer starts when you press the button.</p>" +
        '<button class="btn" id="next-btn" type="button">Start ' + esc(modules[next].title) + "</button></div>";
    }
    document.getElementById("next-btn").addEventListener("click", function () { renderModule(next); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* Section score from the path's table (raw correct in both modules -> 200-800), or the fallback below. */
  function fromTable(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) { var a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
    }
    return pts[pts.length - 1][1];
  }
  function sectionScore(si, correct, total, level) {
    var s = test.sections[si];
    if (level && s.scale && s.scale[level]) return Math.round(fromTable(s.scale[level], correct) / 10) * 10;
    return scaled(correct, total);
  }

  /* Fallback for tests without score tables: rough section score from the share of questions answered correctly. */
  function scaled(correct, total) {
    var pts = [[0, 200], [0.1, 290], [0.2, 360], [0.3, 410], [0.4, 460], [0.5, 510], [0.6, 560], [0.7, 610], [0.8, 660], [0.9, 720], [0.95, 760], [1, 800]];
    var f = correct / total;
    for (var i = 1; i < pts.length; i++) {
      if (f <= pts[i][0]) {
        var a = pts[i - 1], b = pts[i];
        return Math.round((a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0])) / 10) * 10;
      }
    }
    return 800;
  }

  function isRight(q, v) {
    if (v === null) return false;
    return q.type === "input" ? sameAnswer(v, q.answer) : v === q.answer;
  }

  function showResults() {
    inProgress = false;
    clearInterval(tick);
    bar.hidden = true;
    if (window.NavoCalc) window.NavoCalc.detach();
    var secRaw = test.sections.map(function () { return { c: 0, t: 0, parts: [], level: null }; });
    var review = "";
    modules.forEach(function (m, i) {
      var c = 0;
      review += '<h2 class="group-title">' + esc(m.title) + (m.level ? " (" + m.level + ")" : "") + "</h2>";
      m.questions.forEach(function (q, j) {
        var v = answers[i][j], ok = isRight(q, v);
        if (ok) c++;
        var yours = v === null ? "no answer" : (q.type === "input" ? esc(v) : "ABCD"[v] + ". " + q.options[v]);
        var right = q.type === "input" ? esc(q.answer[0]) : "ABCD"[q.answer] + ". " + q.options[q.answer];
        review += '<details class="q review ' + (ok ? "ok" : "no") + '"><summary><span class="mark">' + (ok ? "&#10003;" : "&#10007;") + "</span> Question " + (j + 1) +
          (ok ? "" : ' <span class="hint">(your answer: ' + yours + ")</span>") + "</summary>" +
          (q.context ? '<div class="context">' + q.context + "</div>" : "") + '<div class="stem">' + q.stem + "</div>" +
          "<p><b>Correct answer:</b> " + right + "</p><p>" + q.explain + "</p></details>";
      });
      var sr = secRaw[m.section];
      sr.c += c;
      sr.t += m.questions.length;
      sr.parts.push({ name: "Module " + (m.slot + 1) + (m.level ? " (" + m.level + ")" : ""), c: c, t: m.questions.length });
      if (m.level) { sr.level = m.level; sr.firstCorrect = m.firstCorrect; sr.need = m.need; sr.firstTotal = modules.filter(function (x) { return x.section === m.section && x.slot === 0; })[0].questions.length; }
    });
    var scores = secRaw.map(function (r, si) { return sectionScore(si, r.c, r.t, r.level); });
    var rw = scores[0], ma = scores[1], total = rw + ma;
    function splitBox(si) {
      var r = secRaw[si];
      return "<div><span class=\"hint\">" + esc(test.sections[si].name) + "</span><b>" + scores[si] + "</b><span class=\"hint\">" +
        r.parts.map(function (p) { return p.name + ": " + p.c + " of " + p.t; }).join("<br>") + "</span></div>";
    }
    var routeNotes = secRaw.map(function (r, si) {
      if (!r.level) return "";
      var s = test.sections[si];
      var cap = s.scale && s.scale.easier ? s.scale.easier[s.scale.easier.length - 1][1] : null;
      return "<li><b>" + esc(s.name) + ":</b> you answered " + r.firstCorrect + " of " + r.firstTotal + " questions correctly in Module 1, so you got the " +
        (r.level === "harder" ? "harder Module 2 (it takes " + r.need + " or more)." :
          "easier Module 2 (the harder one takes " + r.need + " or more)." + (cap ? " On this path the section score stops at about " + cap + "." : "")) + "</li>";
    }).join("");
    var adaptive = secRaw.some(function (r) { return r.level; });
    try {
      var all = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
      var prev = all[test.id] || {};
      all[test.id] = { scaled: true, last: total, best: Math.max(prev.best || 0, total), tries: (prev.tries || 0) + 1, date: new Date().toISOString().slice(0, 10) };
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) {}
    stage.innerHTML =
      '<div class="result show"><p class="hint">Estimated total score</p><div class="score">' + total + '</div>' +
      '<div class="score-split">' + splitBox(0) + splitBox(1) + "</div>" +
      (adaptive ? "<h3>Which Module 2 you got</h3><ul class=\"route-notes\">" + routeNotes + "</ul>" +
        "<p>This is an estimate. Like the real digital SAT in Bluebook, this test is adaptive, but the College Board does not publish how many correct answers lead to the harder module or how much each question counts. NavoPrep uses approximate rules: about two-thirds right in Module 1 for the harder Module 2, and a highest section score of about 620 on the easier path.</p>" :
        "<p>This is a rough estimate. The College Board scales each test differently, so your official score can be higher or lower. Use it to track your progress from one practice test to the next.</p>") +
      '<div class="btn-row"><a class="btn" href="#review">Review answers</a><a class="btn secondary" href="' + test.back + '">More tests</a></div></div>' +
      '<div id="review"><h2>Answer review</h2><p class="hint">Open any question to see the correct answer and an explanation. Wrong answers are marked with &#10007;.</p>' + review + "</div>";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  startBtn.addEventListener("click", function () {
    document.getElementById("mock-intro").hidden = true;
    renderModule(0);
  });
  }
})();
