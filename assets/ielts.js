/* NavoPrep full IELTS Academic mock: Listening (read aloud by the browser's English voices),
   Reading (passage beside the questions, like the computer-delivered test) and Writing (two tasks
   with word counts). Marks Listening and Reading, converts raw scores to bands and makes a PDF report. */
(function () {
  "use strict";
  var cfgEl = document.getElementById("ielts-data");
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);
  var STORE_KEY = "navoprep:results", STUDENT_KEY = "navoprep:student";
  var startBtn = document.getElementById("ix-start");
  var stage = document.getElementById("ix-stage");
  var bar = document.getElementById("ix-bar");
  var timerEl = document.getElementById("ix-timer");
  var titleEl = document.getElementById("ix-title");
  var progressEl = document.getElementById("ix-progress");
  var LET = "ABCDEFGHIJ";

  var css = ".ix-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 16px}.ix-tabs button{font:inherit;padding:8px 14px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer}" +
    ".ix-tabs button.on{background:var(--accent);color:var(--bg);border-color:var(--accent)}" +
    ".ix-split{display:grid;gap:20px}@media(min-width:960px){.ix-split{grid-template-columns:1fr 1fr}.ix-pass{position:sticky;top:120px;max-height:calc(100vh - 140px);overflow:auto}}" +
    ".ix-pass{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:18px 20px;line-height:1.65}.ix-pass h3{margin-top:0}" +
    ".ix-group{margin:0 0 22px}.ix-group h4{margin:0 0 4px}.ix-instr{color:var(--muted);margin:0 0 10px}" +
    ".ix-gap{font:inherit;width:150px;max-width:100%;padding:4px 8px;margin:2px 4px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2);color:var(--ink)}" +
    ".ix-gapn{font-weight:700;color:var(--accent);font-size:13px}" +
    ".ix-item{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 10px;scroll-margin-top:140px}" +
    ".ix-item .n{font-weight:700;color:var(--accent);margin-right:6px}.ix-row{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px}" +
    ".ix-row label{display:flex;gap:6px;align-items:center;cursor:pointer}.ix-item select{font:inherit;padding:6px 8px;border-radius:8px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);margin-top:8px;max-width:100%}" +
    ".ix-opts{background:var(--surface-2);border-radius:10px;padding:10px 14px;margin:0 0 12px}.ix-opts p{margin:2px 0}" +
    ".ix-write textarea{width:100%;min-height:340px;font:inherit;line-height:1.6;padding:14px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--ink);box-sizing:border-box}" +
    ".ix-chart{background:#fff;border-radius:10px;padding:10px;margin:10px 0}.ix-chart svg{width:100%;height:auto;display:block}" +
    ".ix-table{border-collapse:collapse;width:100%;margin:10px 0}.ix-table th,.ix-table td{border:1px solid var(--line);padding:6px 8px;text-align:left}" +
    ".ix-key{border-collapse:collapse;width:100%;font-size:15px}.ix-key td,.ix-key th{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left}.ix-ok{color:#3fb950}.ix-no{color:#f85149}" +
    ".ix-field{display:flex;flex-direction:column;gap:4px;flex:1 1 180px}.ix-field input,.ix-field select{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:inherit;font:inherit}" +
    ".ix-box{margin:24px 0;padding:20px;border:1px solid var(--line);border-radius:14px}.ix-bands{display:flex;flex-wrap:wrap;gap:12px;margin:10px 0}.ix-bands>div{flex:1 1 130px;background:var(--surface-2);border-radius:12px;padding:12px 14px}.ix-bands b{display:block;font-size:30px}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmt(s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = s % 60; return m + ":" + (r < 10 ? "0" : "") + r; }
  function words(t) { return (String(t || "").match(/[A-Za-z0-9À-ɏ'’-]+/g) || []).length; }
  function plain(h) { var d = document.createElement("div"); d.innerHTML = h; return d.textContent; }

  startBtn.disabled = true; startBtn.textContent = "Loading the test...";
  var sections = [];
  Promise.all(cfg.sections.map(function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }))
    .then(function (list) { sections = list; prepare(); startBtn.disabled = false; startBtn.textContent = "Start the test"; },
      function () { startBtn.textContent = "Could not load the test. Please reload the page."; });

  /* Every scored question gets an entry: {n, sec, part, group, kind, answer}. */
  var Q = [], answers = {}, picks = {}, essays = {};
  function prepare() {
    sections.forEach(function (s, si) {
      (s.parts || []).forEach(function (p, pi) {
        (p.groups || []).forEach(function (g, gi) {
          g.id = si + "-" + pi + "-" + gi;
          var add = function (n, kind, ans) { Q.push({ n: n, sec: si, part: pi, group: g, kind: kind, answer: ans }); };
          if (g.type === "gap") Object.keys(g.answers).forEach(function (n) { add(Number(n), "gap", g.answers[n]); });
          else if (g.type === "boxgap") Object.keys(g.answers).forEach(function (n) { add(Number(n), "match", g.answers[n]); });
          else if (g.type === "pick2") g.n.forEach(function (n) { add(n, "pick", g.a); });
          else g.items.forEach(function (it) { add(it.n, g.type, it.a); it.group = g; });
        });
      });
    });
  }
  function secQs(si) { return Q.filter(function (q) { return q.sec === si; }).sort(function (a, b) { return a.n - b.n; }); }

  /* ---------- Timer ---------- */
  var tick = null, inProgress = false, current = -1, curPart = 0;
  window.addEventListener("beforeunload", function (e) { if (inProgress) { e.preventDefault(); e.returnValue = ""; } });
  function startTimer(sec, onEnd) {
    clearInterval(tick); var left = sec; timerEl.textContent = fmt(left); timerEl.classList.remove("low");
    tick = setInterval(function () { left--; timerEl.textContent = fmt(left); if (left <= 300) timerEl.classList.add("low"); if (left <= 0) { clearInterval(tick); onEnd(); } }, 1000);
  }

  /* ---------- Speech ---------- */
  var voicesReady = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = function () { voicesReady = window.speechSynthesis.getVoices(); };
  var FEM = /female|samantha|victoria|karen|moira|tessa|fiona|serena|susan|hazel|libby|sonia|jenny|aria|zira|kate|emma|amy|olivia|natasha|catherine|allison|ava|nicky|sara|martha|joanna|salli|kimberly|ivy|kendra|maisie|mia|clara|leah|nova|ruth/i;
  var MAL = /\bmale|daniel|alex\b|fred|tom\b|oliver|arthur|george|ryan|guy|david|mark|james|rishi|aaron|lee\b|gordon|thomas|william|brian|matthew|joey|justin|russell|noah|eric|liam|ethan|andrew|christopher|roger/i;
  function enVoices() {
    var v = (voicesReady.length ? voicesReady : (window.speechSynthesis ? window.speechSynthesis.getVoices() : [])).filter(function (x) { return /^en/i.test(x.lang); });
    var rank = function (x) { return (/GB|AU|IE|NZ/i.test(x.lang) ? 0 : 1) + (x.localService ? 0 : -0.5); };
    return v.sort(function (a, b) { return rank(a) - rank(b); });
  }
  function castVoices(codes) {
    var vs = enVoices(), fem = vs.filter(function (v) { return FEM.test(v.name); }), mal = vs.filter(function (v) { return !FEM.test(v.name) && MAL.test(v.name); });
    var other = vs.filter(function (v) { return fem.indexOf(v) < 0 && mal.indexOf(v) < 0; });
    var cast = {}, fi = 0, mi = 0;
    codes.forEach(function (c) {
      var g = c.charAt(0), voice = null, pitch = 1;
      if (g === "F") { voice = fem[fi % Math.max(1, fem.length)] || other[0] || vs[0]; if (!fem.length || fi >= fem.length) pitch = 1.15 + 0.1 * (fi % 2); fi++; }
      else if (g === "M") { voice = mal[mi % Math.max(1, mal.length)] || other[0] || vs[0]; if (!mal.length || mi >= mal.length) pitch = 0.8 - 0.08 * (mi % 2); mi++; }
      else { voice = other[0] || fem[0] || mal[0] || vs[0]; }
      cast[c] = { voice: voice, pitch: pitch };
    });
    return cast;
  }
  var speaking = null;
  function playPart(p, pn, onProgress, onDone, onFail) {
    if (!window.speechSynthesis || !enVoices().length) return onFail("novoice");
    var lines = [["N", p.intro], ["P", 12]].concat(p.script).concat([["N", "That is the end of " + p.title + "."]]);
    var codes = []; lines.forEach(function (l) { if (l[0] !== "P" && codes.indexOf(l[0]) < 0) codes.push(l[0]); });
    var cast = castVoices(codes), queue = [];
    lines.forEach(function (l) {
      if (l[0] === "P") { queue.push({ pause: l[1] }); return; }
      (String(l[1]).match(/[^.!?]+[.!?]+["’”]?|[^.!?]+$/g) || []).forEach(function (t) { if (t.trim()) queue.push({ who: l[0], text: t.trim() }); });
      queue.push({ pause: 0.5 });
    });
    var i = 0, stopped = false;
    speaking = { stop: function () { stopped = true; window.speechSynthesis.cancel(); } };
    window.speechSynthesis.cancel();
    (function next() {
      if (stopped) return;
      if (i >= queue.length) { speaking = null; return onDone(); }
      var it = queue[i++]; onProgress(i / queue.length);
      if (it.pause !== undefined) return setTimeout(next, it.pause * 1000);
      var u = new SpeechSynthesisUtterance(it.text), c = cast[it.who] || cast.N;
      if (c && c.voice) { u.voice = c.voice; u.lang = c.voice.lang; } else u.lang = "en-GB";
      u.pitch = c ? c.pitch : 1; u.rate = it.who === "N" ? 0.92 : 0.95;
      var ok = false;
      u.onend = function () { if (!ok) { ok = true; setTimeout(next, 120); } };
      u.onerror = function (e) { if (ok || stopped) return; ok = true; if (e.error === "interrupted" || e.error === "canceled") return; speaking = null; onFail(e.error); };
      window.speechSynthesis.speak(u);
    })();
  }
  function stopSpeech() { if (speaking) { speaking.stop(); speaking = null; } }

  /* ---------- Charts for Writing Task 1 ---------- */
  var PAL = ["#2f6fdb", "#e0832b", "#2f9e6b", "#b84aa8", "#c9a227"];
  function chartSvg(c) {
    if (c.type === "table") {
      return '<table class="ix-table"><tr>' + c.head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>" +
        c.rows.map(function (r) { return "<tr>" + r.map(function (x) { return "<td>" + esc(x) + "</td>"; }).join("") + "</tr>"; }).join("") + "</table>";
    }
    var W = 640, H = 340, L = 56, R = 16, T = 40, B = 58, all = [];
    c.series.forEach(function (s) { all = all.concat(s.values); });
    var max = c.max || Math.ceil(Math.max.apply(null, all) / 10) * 10, steps = 5;
    var y = function (v) { return T + (H - T - B) * (1 - v / max); }, n = c.labels.length, cw = (W - L - R) / n;
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg" font-family="Arial,sans-serif" font-size="12" fill="#222">' +
      '<text x="' + W / 2 + '" y="18" text-anchor="middle" font-size="14" font-weight="bold">' + esc(c.title) + "</text>";
    for (var k = 0; k <= steps; k++) {
      var v = max * k / steps, yy = y(v);
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="#ddd"/><text x="' + (L - 6) + '" y="' + (yy + 4) + '" text-anchor="end">' + (Math.round(v * 10) / 10) + "</text>";
    }
    if (c.unit) s += '<text transform="translate(14,' + ((H - B + T) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(c.unit) + "</text>";
    c.labels.forEach(function (lb, i) { s += '<text x="' + (L + cw * i + cw / 2) + '" y="' + (H - B + 18) + '" text-anchor="middle">' + esc(lb) + "</text>"; });
    if (c.type === "bar") {
      var bw = cw * 0.7 / c.series.length;
      c.series.forEach(function (se, si) {
        se.values.forEach(function (v, i) {
          var x = L + cw * i + cw * 0.15 + bw * si;
          s += '<rect x="' + x + '" y="' + y(v) + '" width="' + (bw - 2) + '" height="' + (y(0) - y(v)) + '" fill="' + PAL[si] + '"/>';
        });
      });
    } else {
      c.series.forEach(function (se, si) {
        var pts = se.values.map(function (v, i) { return (L + cw * i + cw / 2) + "," + y(v); });
        s += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + PAL[si] + '" stroke-width="2.5"/>';
        pts.forEach(function (p) { var xy = p.split(","); s += '<circle cx="' + xy[0] + '" cy="' + xy[1] + '" r="3.5" fill="' + PAL[si] + '"/>'; });
      });
    }
    var lx = L;
    c.series.forEach(function (se, si) {
      s += '<rect x="' + lx + '" y="' + (H - 22) + '" width="12" height="12" fill="' + PAL[si] + '"/><text x="' + (lx + 16) + '" y="' + (H - 12) + '">' + esc(se.name) + "</text>";
      lx += 26 + se.name.length * 6.6;
    });
    return '<div class="ix-chart">' + s + "</svg></div>";
  }

  /* ---------- Rendering ---------- */
  function groupHtml(g) {
    var h = '<div class="ix-group">' + (g.head ? "<h4>" + esc(g.head) + "</h4>" : "") + (g.instr ? '<p class="ix-instr">' + g.instr + "</p>" : "");
    if (g.type === "gap") {
      h += '<div class="stim-text">' + g.html.replace(/\{\{(\d+)\}\}/g, function (m, n) {
        return '<span id="ixq' + n + '"><span class="ix-gapn">' + n + '</span><input class="ix-gap" type="text" data-q="' + n + '" autocomplete="off" spellcheck="false" aria-label="Question ' + n + '"></span>';
      }) + "</div>";
    } else if (g.type === "boxgap") {
      h += '<div class="ix-opts">' + g.options.map(function (o) { return "<p><b>" + esc(o[0]) + "</b> " + o[1] + "</p>"; }).join("") + "</div>" +
        '<div class="stim-text">' + g.html.replace(/\{\{(\d+)\}\}/g, function (m, n) {
          return '<span id="ixq' + n + '"><span class="ix-gapn">' + n + '</span><select class="ix-gap" style="width:auto" data-q="' + n + '" aria-label="Question ' + n + '"><option value=""></option>' +
            g.options.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[0]) + "</option>"; }).join("") + "</select></span>";
        }) + "</div>";
    } else if (g.type === "pick2") {
      h += '<div class="ix-item" id="ixq' + g.n[0] + '"><span class="n">' + g.n[0] + "–" + g.n[1] + "</span>" + g.stem + '<div class="opts" style="margin-top:8px">' +
        g.options.map(function (o, k) { return '<label class="opt"><input type="checkbox" data-pick="' + g.id + '" value="' + k + '"><span class="letter">' + LET[k] + "</span><span>" + o + "</span></label>"; }).join("") + "</div></div>";
    } else {
      if (g.type === "match") h += '<div class="ix-opts">' + g.options.map(function (o) { return "<p><b>" + esc(o[0]) + "</b> " + o[1] + "</p>"; }).join("") + "</div>";
      g.items.forEach(function (it) {
        h += '<div class="ix-item" id="ixq' + it.n + '"><span class="n">' + it.n + "</span>" + (it.stem || "");
        if (g.type === "mc") h += '<div class="opts" style="margin-top:8px">' + it.options.map(function (o, k) { return '<label class="opt"><input type="radio" name="ixr' + it.n + '" data-q="' + it.n + '" value="' + k + '"><span class="letter">' + LET[k] + "</span><span>" + o + "</span></label>"; }).join("") + "</div>";
        else if (g.type === "tfng" || g.type === "ynng") {
          var o = g.type === "tfng" ? [["T", "TRUE"], ["F", "FALSE"], ["NG", "NOT GIVEN"]] : [["Y", "YES"], ["N", "NO"], ["NG", "NOT GIVEN"]];
          h += '<div class="ix-row">' + o.map(function (x) { return '<label><input type="radio" name="ixr' + it.n + '" data-q="' + it.n + '" value="' + x[0] + '">' + x[1] + "</label>"; }).join("") + "</div>";
        } else if (g.type === "match") {
          h += '<div><select data-q="' + it.n + '" aria-label="Question ' + it.n + '"><option value="">Choose</option>' + g.options.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[0]) + "</option>"; }).join("") + "</select></div>";
        }
        h += "</div>";
      });
    }
    return h + "</div>";
  }

  function renderSection(si) {
    current = si; curPart = 0; inProgress = true;
    var s = sections[si];
    bar.hidden = false; titleEl.textContent = s.name;
    var h = '<div class="mock-nav" id="ix-nav"></div>';
    if (s.kind === "writing") {
      h += '<div class="ix-tabs" id="ix-tabs">' + s.tasks.map(function (t, i) { return '<button type="button" data-tab="' + i + '">' + esc(t.title) + "</button>"; }).join("") + "</div>";
      s.tasks.forEach(function (t, i) {
        h += '<div class="ix-part" data-part="' + i + '"><div class="ix-split"><div class="ix-pass"><h3>' + esc(t.title) + '</h3><p class="hint">Spend about ' + t.suggest + " minutes on this task. Write at least " + t.minWords + " words.</p>" + t.prompt + (t.chart ? chartSvg(t.chart) : "") + "</div>" +
          '<div class="ix-write"><textarea data-essay="' + i + '" spellcheck="false" aria-label="' + esc(t.title) + ' answer"></textarea><p class="hint" data-wc="' + i + '">0 words</p></div></div></div>';
      });
    } else {
      h += '<div class="ix-tabs" id="ix-tabs">' + s.parts.map(function (p, i) { return '<button type="button" data-tab="' + i + '">' + esc(p.title) + "</button>"; }).join("") + "</div>";
      s.parts.forEach(function (p, i) {
        var qs = p.groups.map(groupHtml).join("");
        h += '<div class="ix-part" data-part="' + i + '">';
        if (s.kind === "listening") {
          h += '<div class="audio-box" data-audio="' + i + '"><button type="button" class="btn play-btn">&#9654; Play ' + esc(p.title) + '</button><span class="audio-state">' +
            esc(p.intro) + ' You hear the recording once.</span><div class="audio-bar"><span></span></div></div>' + qs;
        } else {
          h += '<div class="ix-split"><div class="ix-pass">' + p.passage + "</div><div>" + qs + "</div></div>";
        }
        h += "</div>";
      });
    }
    var last = si === sections.length - 1;
    h += '<div class="submit-row" style="margin-top:20px"><button class="btn" id="ix-submit" type="button">' + (last ? "Finish the test" : "Submit " + esc(s.name)) + "</button></div>" +
      '<p class="hint">After you submit a section you cannot go back to it.</p>';
    stage.innerHTML = h;
    showPart(0);
    drawNav();
    document.getElementById("ix-submit").addEventListener("click", submitClick);
    stage.querySelectorAll("[data-audio]").forEach(setupAudio);
    startTimer(s.minutes * 60, function () { endSection(true); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showPart(i) {
    curPart = i;
    stage.querySelectorAll(".ix-part").forEach(function (el) { el.hidden = Number(el.getAttribute("data-part")) !== i; });
    stage.querySelectorAll("#ix-tabs button").forEach(function (b) { b.classList.toggle("on", Number(b.getAttribute("data-tab")) === i); });
  }

  var played = {};
  function setupAudio(box) {
    var i = Number(box.getAttribute("data-audio")), p = sections[current].parts[i], btn = box.querySelector("button"), state = box.querySelector(".audio-state"), fill = box.querySelector(".audio-bar span");
    var key = current + "-" + i;
    if (played[key]) { btn.disabled = true; btn.innerHTML = "&#10003; Played"; }
    btn.addEventListener("click", function () {
      if (played[key]) return;
      if (speaking) { state.textContent = "Another part is playing. Wait until it ends."; return; }
      played[key] = true; btn.disabled = true; btn.textContent = "Playing...";
      playPart(p, i, function (f) { fill.style.width = (f * 100) + "%"; }, function () {
        btn.innerHTML = "&#10003; Played"; state.textContent = "The recording has ended. Check your answers, then go to the next part.";
      }, function (why) {
        played[key] = false; btn.disabled = false; btn.innerHTML = "&#9654; Play " + esc(p.title);
        if (why === "novoice") {
          state.textContent = "Your browser has no English voice, so here is the recording as text. Read it once, then answer.";
          if (!box.nextElementSibling || !box.nextElementSibling.classList.contains("read-instead")) box.insertAdjacentHTML("afterend", '<div class="stim-text read-instead">' + transcriptHtml(p) + "</div>");
          btn.disabled = true;
        } else state.textContent = "The voice stopped. Press Play to try again.";
      });
    });
  }
  function transcriptHtml(p) {
    var names = p.names || {};
    return p.script.filter(function (l) { return l[0] !== "P"; }).map(function (l) { return "<p><b>" + esc(names[l[0]] || (l[0] === "N" ? "Narrator" : l[0])) + ":</b> " + esc(l[1]) + "</p>"; }).join("");
  }

  stage.addEventListener("click", function (e) {
    var t = e.target.closest("button");
    if (t && t.hasAttribute("data-tab")) return showPart(Number(t.getAttribute("data-tab")));
    var a = e.target.closest("a[data-go]");
    if (a) {
      e.preventDefault();
      var q = Q.filter(function (x) { return x.n === Number(a.getAttribute("data-go")) && x.sec === current; })[0];
      if (q) { showPart(q.part); var el = document.getElementById("ixq" + q.n); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }
    }
  });
  stage.addEventListener("input", onAnswer);
  stage.addEventListener("change", onAnswer);
  function onAnswer(e) {
    var t = e.target;
    if (t.hasAttribute("data-essay")) {
      var k = Number(t.getAttribute("data-essay")); essays[k] = t.value;
      stage.querySelector('[data-wc="' + k + '"]').textContent = words(t.value) + " words";
      return drawNav();
    }
    if (t.hasAttribute("data-pick")) {
      var gid = t.getAttribute("data-pick"), boxes = stage.querySelectorAll('[data-pick="' + gid + '"]:checked');
      if (boxes.length > 2) { t.checked = false; boxes = stage.querySelectorAll('[data-pick="' + gid + '"]:checked'); }
      picks[gid] = Array.prototype.map.call(boxes, function (b) { return Number(b.value); });
      return drawNav();
    }
    if (!t.hasAttribute("data-q")) return;
    var n = Number(t.getAttribute("data-q")), v = t.value;
    if (t.type === "radio" && /^\d+$/.test(v)) v = Number(v);
    answers[current + ":" + n] = (v === "" || v === null) ? null : v;
    drawNav();
  }
  function answered(q) {
    if (q.kind === "pick") { var p = picks[q.group.id] || []; return p.length > q.group.n.indexOf(q.n); }
    var v = answers[q.sec + ":" + q.n]; return v !== undefined && v !== null && String(v).trim() !== "";
  }
  function drawNav() {
    var nav = document.getElementById("ix-nav"); if (!nav) return;
    var s = sections[current];
    if (s.kind === "writing") {
      nav.innerHTML = s.tasks.map(function (t, i) { return '<span class="hint">' + esc(t.title) + ": " + words(essays[i]) + " words</span>"; }).join(" &middot; ");
      progressEl.textContent = "";
      return;
    }
    var qs = secQs(current), done = 0;
    nav.innerHTML = qs.map(function (q) { var a = answered(q); if (a) done++; return '<a href="#ixq' + q.n + '" data-go="' + q.n + '" class="' + (a ? "answered" : "") + '">' + q.n + "</a>"; }).join("");
    progressEl.textContent = done + " of " + qs.length + " answered";
  }

  function submitClick() {
    var btn = document.getElementById("ix-submit"), s = sections[current];
    var left = s.kind === "writing" ? s.tasks.filter(function (t, i) { return words(essays[i]) < t.minWords; }).length : secQs(current).filter(function (q) { return !answered(q); }).length;
    if (left && !btn.dataset.armed) {
      btn.dataset.armed = "1";
      btn.textContent = s.kind === "writing" ? left + (left === 1 ? " task is" : " tasks are") + " under the word count. Click again to submit" : left + " unanswered. Click again to submit";
      return;
    }
    endSection(false);
  }
  function endSection(timeUp) {
    clearInterval(tick); stopSpeech();
    var prev = current, next = current + 1;
    if (next >= sections.length) return showResults();
    var ns = sections[next];
    current = -1; titleEl.textContent = ns.name; progressEl.textContent = ""; timerEl.textContent = fmt(ns.minutes * 60);
    stage.innerHTML = '<div class="test-head">' + (timeUp ? "<p><b>Time is up for " + esc(sections[prev].name) + ".</b> Your answers were saved.</p>" : "") +
      "<h2>" + esc(sections[prev].name) + " is complete</h2><p>Next: " + esc(ns.name) + ", " + ns.minutes + " minutes. " + esc(ns.note || "") + " The timer starts when you press the button.</p>" +
      '<button class="btn" id="ix-next" type="button">Start ' + esc(ns.name) + "</button></div>";
    document.getElementById("ix-next").addEventListener("click", function () { renderSection(next); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- Marking ---------- */
  function normA(s) { return String(s).toLowerCase().replace(/[£$€,]/g, "").replace(/[’`]/g, "'").replace(/\s+/g, " ").replace(/\s*-\s*/g, "-").replace(/[.]$/, "").trim(); }
  function isRight(q) {
    if (q.kind === "pick") {
      var p = (picks[q.group.id] || []).filter(function (x) { return q.answer.indexOf(x) >= 0; }).length;
      return q.group.n.indexOf(q.n) < p;
    }
    var v = answers[q.sec + ":" + q.n];
    if (v === undefined || v === null) return false;
    if (q.kind === "gap") return q.answer.some(function (a) { return normA(a) === normA(v); });
    return String(v) === String(q.answer);
  }
  function shown(q, v) {
    if (q.kind === "pick") return v.map(function (k) { return LET[k]; }).join(", ");
    if (q.kind === "mc") return typeof v === "number" ? LET[v] : String(v);
    if (q.kind === "tfng") return { T: "TRUE", F: "FALSE", NG: "NOT GIVEN" }[v] || v;
    if (q.kind === "ynng") return { Y: "YES", N: "NO", NG: "NOT GIVEN" }[v] || v;
    return String(v);
  }
  function rightText(q) { return q.kind === "gap" ? q.answer[0] : shown(q, q.answer); }
  function yourText(q) {
    if (q.kind === "pick") { var p = picks[q.group.id] || []; return p.length ? shown(q, p) : ""; }
    var v = answers[q.sec + ":" + q.n]; return v === undefined || v === null ? "" : shown(q, v);
  }
  var BANDS = {
    listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [11, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1], [0, 0]],
    reading: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1], [0, 0]]
  };
  function band(kind, raw) { var t = BANDS[kind]; for (var i = 0; i < t.length; i++) if (raw >= t[i][0]) return t[i][1]; return 0; }
  function overall(list) {
    var a = list.reduce(function (s, x) { return s + x; }, 0) / list.length, f = Math.floor(a), r = a - f;
    return r < 0.25 ? f : r < 0.75 ? f + 0.5 : f + 1;
  }
  function b1(x) { return x == null ? "–" : (x % 1 ? x.toFixed(1) : x + ".0"); }

  var R = null, aiResult = null;
  function showResults() {
    inProgress = false; clearInterval(tick); stopSpeech(); bar.hidden = true;
    var secs = sections.map(function (s, si) {
      if (s.kind === "writing") return { kind: "writing", name: s.name, tasks: s.tasks.map(function (t, i) { return { title: t.title, min: t.minWords, words: words(essays[i]), text: essays[i] || "", prompt: plain(t.prompt) }; }) };
      var qs = secQs(si), c = qs.filter(isRight).length, types = {};
      qs.forEach(function (q) { var lb = q.group.label || q.kind; types[lb] = types[lb] || { c: 0, t: 0 }; types[lb].t++; if (isRight(q)) types[lb].c++; });
      var parts = s.parts.map(function (p, pi) { var pq = qs.filter(function (q) { return q.part === pi; }); return { title: p.title, c: pq.filter(isRight).length, t: pq.length }; });
      return { kind: s.kind, name: s.name, c: c, t: qs.length, band: band(s.kind, c), types: types, parts: parts,
        rows: qs.map(function (q) { return { n: q.n, type: q.group.label || q.kind, right: rightText(q), yours: yourText(q), ok: isRight(q), skip: !answered(q) }; }) };
    });
    R = { secs: secs, finished: new Date() };
    var L = secs.filter(function (s) { return s.kind === "listening"; })[0], Rd = secs.filter(function (s) { return s.kind === "reading"; })[0], Wr = secs.filter(function (s) { return s.kind === "writing"; })[0];
    try {
      var all = JSON.parse(localStorage.getItem(STORE_KEY)) || {}, prev = all[cfg.id] || {}, lr = overall([L.band, Rd.band]);
      all[cfg.id] = { scaled: true, last: lr, best: Math.max(prev.best || 0, lr), tries: (prev.tries || 0) + 1, date: new Date().toISOString().slice(0, 10) };
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) {}
    var stu = {}; try { stu = JSON.parse(localStorage.getItem(STUDENT_KEY)) || {}; } catch (e) {}
    var bandOpts = '<option value="">Not known</option>' + [9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3].map(function (b) { return '<option value="' + b + '">' + b1(b) + "</option>"; }).join("");
    function typeRows(s) {
      return Object.keys(s.types).map(function (k) { var x = s.types[k], pct = Math.round(100 * x.c / x.t);
        return '<div style="display:flex;align-items:center;gap:12px;margin:6px 0"><span style="flex:0 0 46%">' + esc(k) + '</span><span style="flex:1;height:8px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden"><span style="display:block;height:100%;width:' + pct + '%;background:var(--hi,#ae9357)"></span></span><span class="hint" style="min-width:64px;text-align:right">' + x.c + " of " + x.t + "</span></div>"; }).join("");
    }
    function keyTable(s) {
      return '<table class="ix-key"><tr><th>#</th><th>Correct answer</th><th>Your answer</th><th></th></tr>' + s.rows.map(function (r) {
        return "<tr><td>" + r.n + "</td><td><b>" + esc(r.right) + "</b></td><td>" + (r.skip ? '<span class="hint">no answer</span>' : esc(r.yours)) + '</td><td class="' + (r.ok ? "ix-ok" : "ix-no") + '">' + (r.ok ? "&#10003;" : "&#10007;") + "</td></tr>";
      }).join("") + "</table>";
    }
    var lsec = sections.filter(function (s) { return s.kind === "listening"; })[0];
    var aiOn = !!(window.NavoAI && window.NavoAI.enabled());
    var h = '<div class="result show" style="text-align:left"><p class="hint">Estimated bands</p><div class="ix-bands">' +
      "<div><span class=\"hint\">Listening</span><b>" + b1(L.band) + '</b><span class="hint">' + L.c + " of 40 correct</span></div>" +
      "<div><span class=\"hint\">Reading</span><b>" + b1(Rd.band) + '</b><span class="hint">' + Rd.c + " of 40 correct</span></div>" +
      '<div><span class="hint">Overall</span><b id="ix-overall">' + b1(overall([L.band, Rd.band])) + '</b><span class="hint" id="ix-overall-note">Listening and Reading only</span></div></div>' +
      '<p class="hint">Raw scores are converted with the usual IELTS Academic tables. Writing and Speaking are not marked automatically: add your bands below if you know them, for example from the AI check or a teacher, and the overall band includes them.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:12px;margin:10px 0"><label class="ix-field"><span class="hint">Writing band</span><select id="ix-wband">' + bandOpts + '</select></label><label class="ix-field"><span class="hint">Speaking band</span><select id="ix-sband">' + bandOpts + "</select></label></div>" +
      "<h3>Results by question type</h3><p class=\"hint\" style=\"margin:10px 0 4px\">Listening</p>" + typeRows(L) + '<p class="hint" style="margin:14px 0 4px">Reading</p>' + typeRows(Rd) +
      '<div class="ix-box"><h3 style="margin-top:0">Writing</h3>' + Wr.tasks.map(function (t) {
        return "<p><b>" + esc(t.title) + ":</b> " + t.words + " words" + (t.words < t.min ? ' <span class="ix-no">(under ' + t.min + ")</span>" : "") + "</p>";
      }).join("") +
      (aiOn ? '<p>The AI check marks Task 2 against the four IELTS criteria and gives a band. It uses one of your ' + window.NavoAI.limit + ' daily AI checks.</p><button class="btn" id="ix-ai" type="button">Check Task 2 with AI</button><div id="ix-ai-out"></div>' : "") +
      "<p class=\"hint\">For Task 1, check that you have an overview sentence, compare the biggest and smallest figures, and do not give opinions.</p></div>" +
      '<div class="ix-box"><h3 style="margin-top:0">Score report (PDF)</h3><p class="hint">Enter the student’s name. The PDF has the bands, raw scores, results by question type, the full answer key and both writing answers.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:12px;margin:12px 0"><label class="ix-field"><span class="hint">First name</span><input type="text" id="rep-first" value="' + esc(stu.first) + '" autocomplete="given-name"></label>' +
      '<label class="ix-field"><span class="hint">Last name</span><input type="text" id="rep-last" value="' + esc(stu.last) + '" autocomplete="family-name"></label>' +
      '<label class="ix-field"><span class="hint">School or learning center (optional)</span><input type="text" id="rep-school" value="' + esc(stu.school) + '" autocomplete="organization"></label></div>' +
      '<button class="btn" id="rep-pdf" type="button">Download PDF report</button> <span class="hint" id="rep-msg" role="status"></span></div>' +
      '<div class="btn-row"><a class="btn" href="#ix-review">Answer key</a><a class="btn secondary" href="' + esc(cfg.back) + '">More tests</a></div></div>' +
      '<div id="ix-review"><h2>Listening answer key</h2>' + keyTable(L) +
      lsec.parts.map(function (p) { return "<details class=\"q review\"><summary>" + esc(p.title) + " transcript</summary>" + transcriptHtml(p) + "</details>"; }).join("") +
      "<h2>Reading answer key</h2>" + keyTable(Rd) + "</div>";
    stage.innerHTML = h;
    function upd() {
      var list = [L.band, Rd.band], w = document.getElementById("ix-wband").value, sp = document.getElementById("ix-sband").value;
      if (w) list.push(Number(w)); if (sp) list.push(Number(sp));
      document.getElementById("ix-overall").textContent = b1(overall(list));
      document.getElementById("ix-overall-note").textContent = list.length === 4 ? "All four skills" : list.length === 3 ? "Three skills" : "Listening and Reading only";
      R.wband = w ? Number(w) : null; R.sband = sp ? Number(sp) : null; R.overall = overall(list); R.overallNote = document.getElementById("ix-overall-note").textContent;
    }
    document.getElementById("ix-wband").addEventListener("change", upd);
    document.getElementById("ix-sband").addEventListener("change", upd);
    upd();
    if (aiOn) document.getElementById("ix-ai").addEventListener("click", function () {
      var out = document.getElementById("ix-ai-out"), btn = this, t2 = Wr.tasks[1];
      if (t2.words < 120) { out.innerHTML = "<p>Task 2 is too short for the AI check. Write at least 250 words next time.</p>"; return; }
      if (window.NavoAI.left() <= 0) { out.innerHTML = "<p>You have used all AI checks for today on this device. They work again tomorrow.</p>"; return; }
      btn.disabled = true; btn.textContent = "Checking..."; out.innerHTML = window.NavoAI.loading("The AI is reading the essay. This usually takes 10 to 40 seconds.");
      window.NavoAI.post("/writing", JSON.stringify({ question: t2.prompt, essay: t2.text, lang: "en" }), "application/json", 90000).then(function (r) {
        window.NavoAI.countUse();
        aiResult = r;
        var c = r.criteria || {}, names = { task_response: "Task response", coherence_cohesion: "Coherence and cohesion", lexical_resource: "Lexical resource", grammar: "Grammatical range and accuracy" };
        out.innerHTML = "<p><b>AI estimate for Task 2: band " + b1(r.overall) + "</b></p><ul>" + Object.keys(names).map(function (k) { return c[k] ? "<li>" + names[k] + ": " + b1(c[k].band) + "</li>" : ""; }).join("") + "</ul>" +
          (r.next_step ? "<p>" + esc(r.next_step) + "</p>" : "") + '<p class="hint">Task 2 counts twice as much as Task 1 in the Writing band, so this is a rough guide to the Writing band.</p>';
        var sel = document.getElementById("ix-wband"); if (!sel.value && r.overall) { sel.value = String(r.overall); upd(); }
      }, function (err) { out.innerHTML = "<p>" + esc(err.message || "The AI check did not work. Try again later.") + "</p>"; })
        .then(function () { btn.disabled = false; btn.textContent = "Check Task 2 with AI"; });
    });
    wireReport();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- PDF report ---------- */
  var PDF_LIBS = ["https://cdn.jsdelivr.net/npm/pdfmake@0.2.20/build/pdfmake.min.js", "https://cdn.jsdelivr.net/npm/pdfmake@0.2.20/build/vfs_fonts.js"];
  function loadScript(src) { return new Promise(function (ok, bad) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
  function testName() { var h = document.querySelector("main h1"); return h ? h.textContent.trim() : "IELTS practice test"; }
  function wireReport() {
    document.getElementById("rep-pdf").addEventListener("click", function () {
      var btn = this, msg = document.getElementById("rep-msg");
      var stu = { first: document.getElementById("rep-first").value.trim(), last: document.getElementById("rep-last").value.trim(), school: document.getElementById("rep-school").value.trim() };
      if (!stu.first || !stu.last) { msg.textContent = "Please enter the first and last name."; return; }
      try { localStorage.setItem(STUDENT_KEY, JSON.stringify(stu)); } catch (e) {}
      btn.disabled = true; msg.textContent = "Preparing the PDF...";
      var ready = window.pdfMake && window.pdfMake.vfs ? Promise.resolve() : loadScript(PDF_LIBS[0]).then(function () { return loadScript(PDF_LIBS[1]); });
      ready.then(function () {
        var fix = function (t) { return String(t || "").replace(/[ʻʽ`]/g, "‘").replace(/[ʼʹ]/g, "’"); };
        stu = { first: fix(stu.first), last: fix(stu.last), school: fix(stu.school) };
        var name = stu.first + " " + stu.last;
        var file = ("NavoPrep " + testName() + " " + stu.last + " " + stu.first).replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "") + ".pdf";
        window.pdfMake.createPdf(reportDoc(stu, name)).download(file);
        msg.textContent = "Done. The report is saved as " + file + ".";
      }).catch(function () { msg.textContent = "Could not load the PDF tool. Check your internet connection and try again."; })
        .then(function () { btn.disabled = false; });
    });
  }
  function reportDoc(stu, name) {
    var GOLD = "#ae9357", INK = "#14141a", MUTED = "#6b6b75", LINE = "#d9d9de";
    var L = R.secs.filter(function (s) { return s.kind === "listening"; })[0], Rd = R.secs.filter(function (s) { return s.kind === "reading"; })[0], Wr = R.secs.filter(function (s) { return s.kind === "writing"; })[0];
    var d = R.finished, pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var when = d.toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    var reportId = "NP-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + "-I" + cfg.id.replace(/\D/g, "");
    function th(t) { return { text: t, bold: true, fontSize: 9, color: MUTED }; }
    function grid() { return { hLineWidth: function (i) { return i === 0 ? 0 : 0.5; }, vLineWidth: function () { return 0; }, hLineColor: function () { return LINE; }, paddingTop: function () { return 3; }, paddingBottom: function () { return 3; } }; }
    function barc(c, t, w) { return { canvas: [{ type: "rect", x: 0, y: 0, w: w, h: 7, r: 3.5, color: "#e8e8ec" }, { type: "rect", x: 0, y: 0, w: Math.max(7, w * c / t), h: 7, r: 3.5, color: GOLD }], margin: [0, 4, 0, 0] }; }
    function bandBox(label, val, sub) { return { stack: [{ text: label.toUpperCase(), fontSize: 8, color: MUTED, characterSpacing: 1 }, { text: b1(val), fontSize: 26, bold: true }, { text: sub, fontSize: 8, color: MUTED }] }; }
    var info = [["Student", name], ["Test", testName()], ["Date taken", when], ["Report ID", reportId]];
    if (stu.school) info.splice(1, 0, ["School or center", stu.school]);
    var content = [
      { text: "IELTS Academic Practice Report", fontSize: 22, bold: true, margin: [0, 0, 0, 2] },
      { text: "Full practice test: Listening, Reading and Writing", color: MUTED, margin: [0, 0, 0, 14] },
      { table: { widths: [110, "*"], body: info.map(function (r) { return [{ text: r[0], color: MUTED }, { text: r[1], bold: r[0] === "Student" }]; }) }, layout: "noBorders", margin: [0, 0, 0, 16] },
      { table: { widths: ["*"], body: [[{ stack: [{ text: "OVERALL BAND", fontSize: 9, color: "#c9c9d1", characterSpacing: 1.5 }, { text: b1(R.overall), fontSize: 44, bold: true, color: "#fff" }, { text: R.overallNote, fontSize: 9, color: "#c9c9d1" }], fillColor: INK, margin: [16, 12, 16, 12] }]] }, layout: "noBorders", margin: [0, 0, 0, 14] },
      { columns: [bandBox("Listening", L.band, L.c + " of 40 correct"), bandBox("Reading", Rd.band, Rd.c + " of 40 correct"), bandBox("Writing", R.wband, R.wband == null ? "not entered" : aiResult ? "AI estimate or entered" : "entered"), bandBox("Speaking", R.sband, R.sband == null ? "not entered" : "entered")], margin: [0, 0, 0, 16] },
      { text: "Listening by part", fontSize: 13, bold: true, margin: [0, 0, 0, 4] },
      { table: { widths: ["*", 80], body: L.parts.map(function (p) { return [p.title, p.c + " of " + p.t]; }) }, layout: grid(), margin: [0, 0, 0, 10] },
      { text: "Reading by passage", fontSize: 13, bold: true, margin: [0, 0, 0, 4] },
      { table: { widths: ["*", 80], body: Rd.parts.map(function (p) { return [p.title, p.c + " of " + p.t]; }) }, layout: grid(), margin: [0, 0, 0, 12] },
      { text: "This is a practice estimate made by NavoPrep, not an official IELTS result. NavoPrep is not connected with the British Council, IDP or Cambridge University Press & Assessment, who own IELTS. Listening and Reading bands use the usual Academic conversion tables; the real tables change slightly from test to test.", fontSize: 8, color: MUTED }
    ];
    content.push({ text: "Results by question type", fontSize: 18, bold: true, pageBreak: "before", margin: [0, 0, 0, 10] });
    [L, Rd].forEach(function (s) {
      content.push({ text: s.name.toUpperCase(), fontSize: 9, color: MUTED, characterSpacing: 1, margin: [0, 8, 0, 4] },
        { table: { widths: [210, "*", 60, 36], body: Object.keys(s.types).map(function (k) { var x = s.types[k]; return [{ text: k, bold: true }, barc(x.c, x.t, 150), { text: x.c + " of " + x.t, alignment: "right" }, { text: Math.round(100 * x.c / x.t) + "%", alignment: "right", color: MUTED }]; }) }, layout: grid() });
    });
    content.push({ text: "Practice tip: the lowest bar is the question type to practise first.", fontSize: 9, color: MUTED, margin: [0, 10, 0, 0] });
    [L, Rd].forEach(function (s) {
      content.push({ text: s.name + " answer key", fontSize: 14, bold: true, pageBreak: "before", margin: [0, 0, 0, 2] }, { text: s.c + " of 40 correct · band " + b1(s.band), color: MUTED, margin: [0, 0, 0, 6] },
        { table: { headerRows: 1, widths: [24, 120, "*", "*", 52], body: [[th("#"), th("Question type"), th("Correct answer"), th("Student’s answer"), th("Result")]].concat(s.rows.map(function (r) {
          return [String(r.n), { text: r.type, fontSize: 8 }, { text: r.right, bold: true, fontSize: 9 }, r.skip ? { text: "Omitted", color: MUTED, fontSize: 9 } : { text: r.yours, fontSize: 9 }, { text: r.ok ? "Correct" : r.skip ? "Omitted" : "Incorrect", color: r.ok ? "#1f7a3a" : r.skip ? MUTED : "#b3261e", bold: !r.skip, fontSize: 9 }];
        })) }, layout: { hLineWidth: function (i) { return i === 0 ? 0 : 0.5; }, vLineWidth: function () { return 0; }, hLineColor: function () { return LINE; }, paddingTop: function () { return 1.5; }, paddingBottom: function () { return 1.5; } }, fontSize: 9 });
    });
    Wr.tasks.forEach(function (t, i) {
      content.push({ text: "Writing " + t.title, fontSize: 14, bold: true, pageBreak: "before", margin: [0, 0, 0, 2] },
        { text: t.words + " words" + (t.words < t.min ? " (the task asks for at least " + t.min + ")" : ""), color: MUTED, margin: [0, 0, 0, 6] },
        { text: t.prompt, italics: true, fontSize: 9, color: MUTED, margin: [0, 0, 0, 8] });
      if (i === 1 && aiResult && aiResult.overall) {
        var c = aiResult.criteria || {};
        content.push({ text: "AI estimate: band " + b1(aiResult.overall) + " (Task response " + b1(c.task_response && c.task_response.band) + ", Coherence " + b1(c.coherence_cohesion && c.coherence_cohesion.band) + ", Vocabulary " + b1(c.lexical_resource && c.lexical_resource.band) + ", Grammar " + b1(c.grammar && c.grammar.band) + ")", bold: true, margin: [0, 0, 0, 8] });
      }
      content.push({ text: t.text ? t.text.replace(/[ʻʽ`]/g, "‘").replace(/[ʼʹ]/g, "’") : "(no answer)", lineHeight: 1.35 });
    });
    return {
      pageSize: "A4", pageMargins: [40, 64, 40, 48],
      info: { title: "IELTS practice report: " + name, author: "NavoPrep", subject: testName() },
      header: function () { return { columns: [{ text: [{ text: "Navo", bold: true, color: INK }, { text: "Prep", bold: true, color: GOLD }], fontSize: 15 }, { text: "navoprep.github.io", alignment: "right", fontSize: 9, color: MUTED, margin: [0, 4, 0, 0] }], margin: [40, 26, 40, 0] }; },
      footer: function (cur, count) { return { columns: [{ text: "NavoPrep · IELTS practice report · " + name, fontSize: 8, color: MUTED }, { text: "Page " + cur + " of " + count, alignment: "right", fontSize: 8, color: MUTED }], margin: [40, 16, 40, 0] }; },
      content: content, defaultStyle: { font: "Roboto", fontSize: 10, color: INK, lineHeight: 1.15 }
    };
  }

  startBtn.addEventListener("click", function () {
    document.getElementById("ix-intro").hidden = true;
    if (window.speechSynthesis) { var u = new SpeechSynthesisUtterance(" "); u.volume = 0; window.speechSynthesis.speak(u); }
    renderSection(0);
  });
})();
