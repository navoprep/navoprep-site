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
    var key = url.split("/").pop().replace(/\.json$/, "").replace(test.id + "-", "");
    loads.push(fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (j) { j.key = key; put(j); }));
  }
  /* Skill area of each question, one letter per question (see SKILLS below). Optional: the test works without it. */
  var domains = null;
  loads.push(fetch("../assets/data/sat-domains.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { domains = d && d[test.id] || null; }, function () {}));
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
        title: shown.title, minutes: shown.minutes, questions: shown.questions, key: shown.key });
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
    m.title = v.title; m.minutes = v.minutes; m.questions = v.questions; m.key = v.key;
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
    m.startedAt = Date.now();
    inProgress = true;
    bar.hidden = false;
    titleEl.textContent = m.title;
    struck[i] = struck[i] || m.questions.map(function () { return []; });
    var isMath = test.sections[m.section].name === "Math";
    if (window.NavoCalc) window.NavoCalc.attach(bar);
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
    var done = modules[current];
    if (done.startedAt) done.used = Math.min(done.minutes * 60, Math.round((Date.now() - done.startedAt) / 1000));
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
    var review = "", keyRows = [];
    modules.forEach(function (m, i) {
      var c = 0, rows = [];
      keyRows.push({ section: test.sections[m.section].name, slot: m.slot + 1, level: m.level, title: m.title, minutes: m.minutes, used: m.used, rows: rows });
      review += '<h2 class="group-title">' + esc(m.title) + (m.level ? " (" + m.level + ")" : "") + "</h2>";
      m.questions.forEach(function (q, j) {
        var v = answers[i][j], ok = isRight(q, v);
        if (ok) c++;
        rows.push({ n: j + 1, skill: domains && domains[m.key] ? domains[m.key].charAt(j) : "", right: q.type === "input" ? q.answer[0] : "ABCD"[q.answer], yours: v === null ? "" : (q.type === "input" ? String(v) : "ABCD"[v]), status: v === null ? "omitted" : ok ? "correct" : "incorrect" });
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
      keyRows[keyRows.length - 1].c = c;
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
    var skills = [];
    Object.keys(SKILLS).forEach(function (code) {
      var c = 0, t = 0;
      keyRows.forEach(function (m) { m.rows.forEach(function (r) { if (r.skill === code) { t++; if (r.status === "correct") c++; } }); });
      if (t) skills.push({ code: code, name: SKILLS[code][0], section: SKILLS[code][1], c: c, t: t });
    });
    var skillHtml = skills.length ? "<h3>Knowledge and skills</h3>" + test.sections.map(function (sec) {
      return '<p class="hint" style="margin:14px 0 6px">' + esc(sec.name) + "</p>" + skills.filter(function (k) { return k.section === sec.name; }).map(function (k) {
        var pct = Math.round(100 * k.c / k.t);
        return '<div style="display:flex;align-items:center;gap:12px;margin:6px 0;text-align:left"><span style="flex:0 0 46%">' + esc(k.name) + '</span>' +
          '<span style="flex:1;height:8px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden"><span style="display:block;height:100%;width:' + pct + '%;background:var(--hi,#ae9357)"></span></span>' +
          '<span class="hint" style="flex:0 0 auto;min-width:64px;text-align:right">' + k.c + " of " + k.t + "</span></div>";
      }).join("");
    }).join("") : "";
    try {
      var all = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
      var prev = all[test.id] || {};
      all[test.id] = { scaled: true, last: total, best: Math.max(prev.best || 0, total), tries: (prev.tries || 0) + 1, date: new Date().toISOString().slice(0, 10) };
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) {}
    stage.innerHTML =
      '<div class="result show"><p class="hint">Estimated total score</p><div class="score">' + total + '</div>' +
      '<div class="score-split">' + splitBox(0) + splitBox(1) + "</div>" + skillHtml +
      (adaptive ? "<h3>Which Module 2 you got</h3><ul class=\"route-notes\">" + routeNotes + "</ul>" +
        "<p>This is an estimate. Like the real digital SAT in Bluebook, this test is adaptive, but the College Board does not publish how many correct answers lead to the harder module or how much each question counts. NavoPrep uses approximate rules: about two-thirds right in Module 1 for the harder Module 2, and a highest section score of about 620 on the easier path.</p>" :
        "<p>This is a rough estimate. The College Board scales each test differently, so your official score can be higher or lower. Use it to track your progress from one practice test to the next.</p>") +
      reportBoxHtml() +
      '<div class="btn-row"><a class="btn" href="#review">Review answers</a><a class="btn secondary" href="' + test.back + '">More tests</a></div></div>' +
      '<div id="review"><h2>Answer review</h2><p class="hint">Open any question to see the correct answer and an explanation. Wrong answers are marked with &#10007;.</p>' + review + "</div>";
    window.scrollTo({ top: 0, behavior: "smooth" });
    var plainNotes = secRaw.map(function (r, si) {
      if (!r.level) return null;
      var s = test.sections[si];
      return s.name + ": " + r.firstCorrect + " of " + r.firstTotal + " correct in Module 1, so the " + r.level + " Module 2 (the harder one takes " + r.need + " or more).";
    }).filter(Boolean);
    lastReport = {
      total: total,
      sections: secRaw.map(function (r, si) { return { name: test.sections[si].name, score: scores[si], c: r.c, t: r.t, level: r.level }; }),
      modules: keyRows, notes: plainNotes, skills: skills, finished: new Date()
    };
    wireReport();
  }

  /* PDF score report in the spirit of the Bluebook practice score report, built in the browser with pdfmake. */
  var lastReport = null, STUDENT_KEY = "navoprep:student";
  var SKILLS = {
    I: ["Information and Ideas", "Reading and Writing"], C: ["Craft and Structure", "Reading and Writing"],
    E: ["Expression of Ideas", "Reading and Writing"], S: ["Standard English Conventions", "Reading and Writing"],
    A: ["Algebra", "Math"], M: ["Advanced Math", "Math"], P: ["Problem-Solving and Data Analysis", "Math"], G: ["Geometry and Trigonometry", "Math"]
  };
  var PDF_LIBS = ["https://cdn.jsdelivr.net/npm/pdfmake@0.2.20/build/pdfmake.min.js", "https://cdn.jsdelivr.net/npm/pdfmake@0.2.20/build/vfs_fonts.js"];
  function reportBoxHtml() {
    var st = {};
    try { st = JSON.parse(localStorage.getItem(STUDENT_KEY)) || {}; } catch (e) {}
    function f(id, label, val, ac) {
      return '<label style="display:flex;flex-direction:column;gap:4px;flex:1 1 180px;text-align:left"><span class="hint">' + label + '</span><input type="text" id="' + id + '" value="' + esc(val || "") + '" autocomplete="' + ac + '" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:inherit;font:inherit"></label>';
    }
    return '<div class="report-box" style="margin:28px 0 8px;padding:20px;border:1px solid var(--line,#333);border-radius:14px;text-align:left">' +
      "<h3 style=\"margin-top:0\">Score report (PDF)</h3>" +
      '<p class="hint">Enter the student’s name. The PDF has the scores, Module 1 and Module 2 results, time used, results by skill area and the full answer key, like the Bluebook score report.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:12px;margin:12px 0">' + f("rep-first", "First name", st.first, "given-name") + f("rep-last", "Last name", st.last, "family-name") +
      f("rep-school", "School or learning center (optional)", st.school, "organization") + "</div>" +
      '<button class="btn" id="rep-pdf" type="button">Download PDF report</button> <span class="hint" id="rep-msg" role="status"></span></div>';
  }
  function loadScript(src) {
    return new Promise(function (ok, bad) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  }
  function wireReport() {
    var btn = document.getElementById("rep-pdf");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var msg = document.getElementById("rep-msg");
      var st = { first: document.getElementById("rep-first").value.trim(), last: document.getElementById("rep-last").value.trim(), school: document.getElementById("rep-school").value.trim() };
      if (!st.first || !st.last) { msg.textContent = "Please enter the first and last name."; return; }
      try { localStorage.setItem(STUDENT_KEY, JSON.stringify(st)); } catch (e) {}
      btn.disabled = true; msg.textContent = "Preparing the PDF...";
      var ready = window.pdfMake && window.pdfMake.vfs ? Promise.resolve() : loadScript(PDF_LIBS[0]).then(function () { return loadScript(PDF_LIBS[1]); });
      ready.then(function () {
        /* Roboto has no ʻ/ʼ (Uzbek oʻ, gʻ): print them as typographic quotes. */
        var fix = function (t) { return t.replace(/[ʻʽ`]/g, "‘").replace(/[ʼʹ]/g, "’"); };
        st = { first: fix(st.first), last: fix(st.last), school: fix(st.school) };
        var name = st.first + " " + st.last;
        var file = ("NavoPrep " + testName() + " " + st.last + " " + st.first).replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "") + ".pdf";
        window.pdfMake.createPdf(reportDoc(st, name)).download(file);
        msg.textContent = "Done. The report is saved as " + file + ".";
      }).catch(function () { msg.textContent = "Could not load the PDF tool. Check your internet connection and try again."; })
        .then(function () { btn.disabled = false; });
    });
  }
  function testName() { var h = document.querySelector("main h1"); return h ? h.textContent.trim() : "SAT practice test"; }
  function mmss(s) { if (s == null) return "–"; var m = Math.floor(s / 60), r = s % 60; return m + ":" + (r < 10 ? "0" : "") + r; }
  function reportDoc(st, name) {
    var R = lastReport, GOLD = "#ae9357", INK = "#14141a", MUTED = "#6b6b75", LINE = "#d9d9de";
    var when = R.finished.toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    var d = R.finished, pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var reportId = "NP-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + "-" + (test.id || "sat").replace(/\D/g, "");
    function bar(score, lo, hi, w) {
      var x = w * (score - lo) / (hi - lo);
      return { canvas: [{ type: "rect", x: 0, y: 0, w: w, h: 7, r: 3.5, color: "#e8e8ec" }, { type: "rect", x: 0, y: 0, w: Math.max(7, x), h: 7, r: 3.5, color: GOLD }], margin: [0, 6, 0, 2] };
    }
    var info = [["Student", name], ["Test", testName()], ["Date taken", when], ["Report ID", reportId]];
    if (st.school) info.splice(1, 0, ["School or center", st.school]);
    var content = [
      { text: "SAT Practice Score Report", fontSize: 22, bold: true, color: INK, margin: [0, 0, 0, 2] },
      { text: "Full-length adaptive digital SAT practice test", color: MUTED, margin: [0, 0, 0, 14] },
      { table: { widths: [110, "*"], body: info.map(function (r) { return [{ text: r[0], color: MUTED }, { text: r[1], bold: r[0] === "Student" }]; }) }, layout: "noBorders", margin: [0, 0, 0, 16] },
      { table: { widths: ["*"], body: [[{ stack: [
        { text: "TOTAL SCORE", fontSize: 9, color: "#c9c9d1", characterSpacing: 1.5 },
        { text: String(R.total), fontSize: 44, bold: true, color: "#ffffff", margin: [0, 2, 0, 0] },
        { text: "400–1600", fontSize: 9, color: "#c9c9d1" }], fillColor: INK, margin: [16, 12, 16, 12] }]] }, layout: "noBorders", margin: [0, 0, 0, 14] },
      { columns: R.sections.map(function (s) {
        return { stack: [{ text: s.name.toUpperCase(), fontSize: 9, color: MUTED, characterSpacing: 1 }, { text: String(s.score), fontSize: 26, bold: true, color: INK },
          bar(s.score, 200, 800, 220), { columns: [{ text: "200", fontSize: 8, color: MUTED }, { text: "800", fontSize: 8, color: MUTED, alignment: "right", width: 220 - 30 }], width: 220 },
          { text: s.c + " of " + s.t + " questions correct", fontSize: 9, color: MUTED, margin: [0, 4, 0, 0] }] };
      }), columnGap: 30, margin: [0, 0, 0, 18] },
      { text: "Modules", fontSize: 13, bold: true, margin: [0, 0, 0, 6] },
      { table: { headerRows: 1, widths: ["*", 70, 70, 80], body: [[th("Module"), th("Version"), th("Correct"), th("Time used")]].concat(R.modules.map(function (m) {
        return [m.section + ", Module " + m.slot, m.level ? cap(m.level) : "Standard", m.c + " of " + m.rows.length, mmss(m.used) + " of " + m.minutes + ":00"];
      })) }, layout: grid(), margin: [0, 0, 0, 14] }
    ];
    if (R.notes.length) content.push({ text: "Which Module 2 the student got", fontSize: 13, bold: true, margin: [0, 0, 0, 4] }, { ul: R.notes, margin: [0, 0, 0, 14] });
    content.push({ text: "This is a practice estimate made by NavoPrep, not an official score. It is not from the College Board and is not endorsed by it. SAT is a trademark registered by the College Board. Real scores are scaled differently on each test, so an official score can be higher or lower.", fontSize: 8, color: MUTED });
    if (R.skills.length) {
      content.push({ text: "Knowledge and skills", fontSize: 18, bold: true, pageBreak: "before", margin: [0, 0, 0, 4] },
        { text: "How the student did in each skill area of the SAT. Each question belongs to one area.", color: MUTED, margin: [0, 0, 0, 12] });
      ["Reading and Writing", "Math"].forEach(function (sec) {
        var list = R.skills.filter(function (k) { return k.section === sec; });
        if (!list.length) return;
        content.push({ text: sec.toUpperCase(), fontSize: 9, color: MUTED, characterSpacing: 1, margin: [0, 8, 0, 4] },
          { table: { widths: [200, "*", 70, 40], body: list.map(function (k) {
            var pct = Math.round(100 * k.c / k.t);
            return [{ text: k.name, bold: true }, bar(k.c, 0, k.t, 160), { text: k.c + " of " + k.t, alignment: "right" }, { text: pct + "%", alignment: "right", color: MUTED }];
          }) }, layout: grid(), margin: [0, 0, 0, 6] });
      });
      content.push({ text: "Practice tip: spend the next study week on the lowest bar in each section, then take another full test.", fontSize: 9, color: MUTED, margin: [0, 10, 0, 0] });
    }
    R.modules.forEach(function (m, k) {
      content.push({ text: m.section + ": Module " + m.slot + (m.level ? " (" + m.level + ")" : ""), fontSize: 14, bold: true, pageBreak: "before", margin: [0, 0, 0, 2] },
        { text: m.c + " of " + m.rows.length + " correct", color: MUTED, margin: [0, 0, 0, 6] },
        { table: { headerRows: 1, widths: [44, "*", 62, 72, 60], body: [[th("Question"), th("Skill area"), th("Correct answer"), th("Student’s answer"), th("Result")]].concat(m.rows.map(function (r) {
          var col = r.status === "correct" ? "#1f7a3a" : r.status === "incorrect" ? "#b3261e" : MUTED;
          return [String(r.n), { text: r.skill && SKILLS[r.skill] ? SKILLS[r.skill][0] : "–", fontSize: 9 }, { text: r.right, bold: true }, r.yours || { text: "Omitted", color: MUTED }, { text: cap(r.status), color: col, bold: r.status !== "omitted" }];
        })) }, layout: grid() });
    });
    return {
      pageSize: "A4", pageMargins: [40, 64, 40, 48],
      info: { title: "SAT practice score report: " + name, author: "NavoPrep", subject: testName() },
      header: function () { return { columns: [{ text: [{ text: "Navo", bold: true, color: INK }, { text: "Prep", bold: true, color: GOLD }], fontSize: 15 }, { text: "navoprep.github.io", alignment: "right", fontSize: 9, color: MUTED, margin: [0, 4, 0, 0] }], margin: [40, 26, 40, 0] }; },
      footer: function (cur, count) { return { columns: [{ text: "NavoPrep · SAT practice score report · " + name, fontSize: 8, color: MUTED }, { text: "Page " + cur + " of " + count, alignment: "right", fontSize: 8, color: MUTED }], margin: [40, 16, 40, 0] }; },
      content: content,
      defaultStyle: { font: "Roboto", fontSize: 10, color: INK, lineHeight: 1.15 }
    };
    function th(t) { return { text: t, bold: true, fontSize: 9, color: MUTED }; }
    function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
    function grid() { return { hLineWidth: function (i) { return i === 0 ? 0 : 0.5; }, vLineWidth: function () { return 0; }, hLineColor: function () { return LINE; }, paddingTop: function () { return 4; }, paddingBottom: function () { return 4; } }; }
  }

  startBtn.addEventListener("click", function () {
    document.getElementById("mock-intro").hidden = true;
    renderModule(0);
  });
  }
})();
