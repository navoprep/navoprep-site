/* NavoPrep exam runner for the CSCA and HSK mock tests: timed sections, a question map,
   recordings that play once, automatic marking, self-checked writing and a full answer review. */
(function () {
  "use strict";
  var dataEl = document.getElementById("exam-data");
  if (!dataEl) return;
  var exam = JSON.parse(dataEl.textContent);
  var STORE_KEY = "navoprep:results";
  var LANG = exam.lang === "zh" ? "zh" : "en";
  var TXT = {
    en: {
      q: function (n) { return "Question " + n; },
      mark: "Mark for review",
      answered: function (d, t) { return d + " of " + t + " answered"; },
      submit: "Submit this section", finish: "Finish the test",
      armed: function (left, fl) { return (left ? left + " unanswered" : "") + (left && fl ? ", " : "") + (fl ? fl + " marked for review" : "") + ". Click again to submit"; },
      noBack: "After you submit a section you cannot go back to it.",
      timeUp: function (s) { return "Time is up for " + s + ". Your answers were saved."; },
      done: function (s) { return s + " is complete"; },
      next: function (s, q, m) { return "Next: " + s + ", " + q + " questions in " + m + " minutes. The timer starts when you press the button."; },
      startX: function (s) { return "Start " + s; },
      play: "Play the recording", loadingAudio: "Loading...", playing: "Playing...", played: "Played", again: "Play again",
      once: "You can play it once, as on the real test.", replayOk: "Practice mode: you can play it again.",
      audioErr: "The recording did not load. Check your internet connection and press Play again.",
      wait: "Another recording is playing.",
      useVoice: "Your device's Chinese voice will read this recording.",
      pressAgain: "Press Play again: your device's Chinese voice will read the recording.",
      noVoice: "Your device has no Chinese voice and the recording could not be loaded, so here is the text to read instead.",
      chars: function (n) { return n + " Chinese characters"; },
      yourAnswer: "Your answer", noAnswer: "no answer", correctAnswer: "Correct answer",
      review: "Answer review", reviewHint: "Open any question to see the correct answer and an explanation. Wrong answers are marked with &#10007;.",
      reviewBtn: "Review answers", more: "More tests", again2: "Take it again",
      transcript: "What you heard",
      score: "Your score", of: function (c, t) { return c + " of " + t + " correct"; },
      byTopic: "Results by topic"
    },
    zh: {
      q: function (n) { return "第 " + n + " 题"; },
      mark: "标记此题",
      answered: function (d, t) { return "已答 " + d + " / " + t; },
      submit: "提交本部分", finish: "交卷",
      armed: function (left, fl) { return (left ? "还有 " + left + " 题未答" : "") + (left && fl ? "，" : "") + (fl ? fl + " 题已标记" : "") + "。再点一次交卷"; },
      noBack: "交卷以后不能再修改答案。",
      timeUp: function (s) { return s + "时间到，答案已自动保存。"; },
      done: function (s) { return s + "已完成"; },
      next: function (s, q, m) { return "下一部分：" + s + "，共 " + q + " 题，" + m + " 分钟。点击按钮后开始计时。"; },
      startX: function (s) { return "开始" + s; },
      play: "播放录音", loadingAudio: "加载中……", playing: "正在播放……", played: "已播放", again: "再听一遍",
      once: "和正式考试一样，录音只播放一遍。", replayOk: "练习模式：可以再听一遍。",
      audioErr: "录音没有加载成功，请检查网络后再点播放。", wait: "另一段录音正在播放。",
      useVoice: "本段录音将由设备的中文语音朗读。", pressAgain: "请再点一次播放，由设备的中文语音朗读。",
      noVoice: "设备没有中文语音，录音也没有加载成功，请阅读下面的文字。",
      chars: function (n) { return n + " 个汉字"; },
      yourAnswer: "你的答案", noAnswer: "未作答", correctAnswer: "正确答案",
      review: "答案解析", reviewHint: "点开题目可以看到正确答案和解析。答错的题目标有 &#10007;。",
      reviewBtn: "查看解析", more: "更多练习", again2: "再做一次",
      transcript: "录音文本",
      score: "你的分数", of: function (c, t) { return "答对 " + c + " / " + t + " 题"; },
      byTopic: "各部分得分"
    }
  }[LANG];
  var LETTERS = "ABCDEFGH";

  var startBtn = document.getElementById("exam-start");
  var stage = document.getElementById("exam-stage");
  var bar = document.getElementById("exam-bar");
  var timerEl = document.getElementById("exam-timer");
  var titleEl = document.getElementById("exam-title");
  var progressEl = document.getElementById("exam-progress");
  var replayBox = document.getElementById("allow-replay");

  /* Number every question across the whole test, as on the real paper. */
  var questions = [];
  exam.sections.forEach(function (s, si) {
    s.parts.forEach(function (p) {
      p.items.forEach(function (it) {
        it.questions.forEach(function (q) {
          q.n = questions.length + 1;
          q.section = si;
          q.item = it;
          questions.push(q);
        });
      });
    });
  });
  var answers = {}, flags = {}, ratings = {};
  var current = -1, secondsLeft = 0, tick = null, inProgress = false, allowReplay = false;
  var playingAudio = null;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmt(s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = s % 60; return m + ":" + (r < 10 ? "0" : "") + r; }
  function hanzi(t) { var m = String(t || "").match(/[一-鿿]/g); return m ? m.length : 0; }
  function sectionQs(si) { return questions.filter(function (q) { return q.section === si; }); }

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

  /* ---------- Rendering a section ---------- */
  function optionsHtml(q, name) {
    var h = '<div class="opts">';
    q.options.forEach(function (o, k) {
      h += '<label class="opt"><input type="radio" name="' + name + '" data-q="' + q.n + '" value="' + k + '"><span class="letter">' + LETTERS[k] + "</span><span>" + o + "</span></label>";
    });
    return h + "</div>";
  }

  function questionHtml(q) {
    var h = '<div class="q" id="xq' + q.n + '"><div class="q-top"><span class="num">' + TXT.q(q.n) + "</span>" +
      '<label class="flag"><input type="checkbox" data-flag="' + q.n + '"> ' + TXT.mark + "</label></div>";
    if (q.stem) h += '<div class="stem">' + q.stem + "</div>";
    if (q.type === "write") {
      h += '<div class="write-word">' + esc(q.word) + "</div>" +
        '<textarea class="zh-input" rows="2" data-q="' + q.n + '" lang="zh" autocomplete="off" spellcheck="false" aria-label="' + esc(TXT.q(q.n)) + '"></textarea>' +
        '<p class="hint char-count" data-count="' + q.n + '">' + TXT.chars(0) + "</p>";
    } else if (q.type === "essay") {
      h += '<textarea class="zh-input essay-zh" rows="7" data-q="' + q.n + '" lang="zh" autocomplete="off" spellcheck="false" aria-label="' + esc(TXT.q(q.n)) + '"></textarea>' +
        '<p class="hint char-count" data-count="' + q.n + '">' + TXT.chars(0) + (q.minChars ? " / " + q.minChars : "") + "</p>";
    } else {
      h += optionsHtml(q, "xq" + q.n);
    }
    return h + "</div>";
  }

  var speakItems = [];
  function audioHtml(it) {
    var k = speakItems.push(it) - 1;
    return '<div class="audio-box" data-say="' + k + '" data-src="' + esc(it.audio) + '"><button type="button" class="btn play-btn">&#9654; ' + TXT.play + "</button>" +
      '<span class="audio-state">' + (allowReplay ? TXT.replayOk : TXT.once) + '</span><div class="audio-bar"><span></span></div></div>';
  }

  function renderSection(si) {
    current = si;
    var s = exam.sections[si];
    inProgress = true;
    bar.hidden = false;
    titleEl.textContent = s.name;
    var h = '<div class="mock-nav" id="mock-nav" aria-label="Question map"></div>';
    if (s.intro) h += '<div class="refsheet">' + s.intro + "</div>";
    s.parts.forEach(function (p) {
      h += '<h2 class="group-title">' + p.title + "</h2>";
      if (p.note) h += '<p class="group-note">' + p.note + "</p>";
      p.items.forEach(function (it) {
        var boxed = it.audio || it.html;
        if (boxed) {
          h += '<div class="stim-group">';
          if (it.audio) h += audioHtml(it);
          if (it.html) h += '<div class="stim-text">' + it.html + "</div>";
        }
        it.questions.forEach(function (q) { h += questionHtml(q); });
        if (boxed) h += "</div>";
      });
    });
    var last = si === exam.sections.length - 1;
    h += '<div class="submit-row"><button class="btn" id="sec-submit" type="button">' + (last ? TXT.finish : TXT.submit) + "</button></div>" +
      '<p class="hint">' + TXT.noBack + "</p>";
    stage.innerHTML = h;
    restoreAnswers(si);
    drawNav();
    stage.querySelectorAll(".audio-box").forEach(function (b) { setupAudio(b, true); });
    document.getElementById("sec-submit").addEventListener("click", submitClick);
    startTimer(s.minutes * 60, function () { endSection(true); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function restoreAnswers(si) {
    sectionQs(si).forEach(function (q) {
      var v = answers[q.n];
      if (v === undefined || v === null) return;
      if (q.type === "write" || q.type === "essay") {
        var ta = stage.querySelector('textarea[data-q="' + q.n + '"]');
        if (ta) { ta.value = v; countChars(q, ta); }
      } else {
        var r = stage.querySelector('input[name="xq' + q.n + '"][value="' + v + '"]');
        if (r) r.checked = true;
      }
    });
  }

  function countChars(q, ta) {
    var el = stage.querySelector('[data-count="' + q.n + '"]');
    if (el) el.textContent = TXT.chars(hanzi(ta.value)) + (q.minChars ? " / " + q.minChars : "");
  }

  stage.addEventListener("input", onAnswer);
  stage.addEventListener("change", onAnswer);
  function onAnswer(e) {
    if (current < 0) return;
    var t = e.target;
    if (t.hasAttribute("data-flag")) { flags[t.getAttribute("data-flag")] = t.checked; drawNav(); return; }
    if (!t.hasAttribute("data-q")) return;
    var n = Number(t.getAttribute("data-q"));
    var q = questions[n - 1];
    if (t.type === "radio") answers[n] = Number(t.value);
    else { answers[n] = t.value.trim() ? t.value : null; countChars(q, t); }
    drawNav();
  }

  function drawNav() {
    var nav = document.getElementById("mock-nav");
    if (!nav) return;
    var qs = sectionQs(current), done = 0, h = "";
    qs.forEach(function (q) {
      var a = answers[q.n] !== undefined && answers[q.n] !== null;
      if (a) done++;
      h += '<a href="#xq' + q.n + '" class="' + (a ? "answered" : "") + (flags[q.n] ? " flagged" : "") + '">' + q.n + "</a>";
    });
    nav.innerHTML = h;
    progressEl.textContent = TXT.answered(done, qs.length);
  }

  /* ---------- Recordings ---------- */
  /* Each recording counts as played once it starts. On the test it then locks, unless practice mode is on.
     If the MP3 file cannot be loaded, the device's Chinese voice reads the same text instead. */
  function zhVoices() {
    if (!window.speechSynthesis) return [];
    var all = window.speechSynthesis.getVoices().filter(function (v) { return /^zh|^cmn/i.test(v.lang); });
    var cn = all.filter(function (v) { return /CN|Hans/i.test(v.lang); });
    return cn.concat(all.filter(function (v) { return cn.indexOf(v) < 0; }));
  }
  if (window.speechSynthesis) window.speechSynthesis.getVoices();

  function speakLines(lines, progress, done, fail) {
    var vs = zhVoices();
    if (!vs.length) return fail("novoice");
    var male = vs.filter(function (v) { return /(^|[^e])male|男|yun|kangkang|zhiwei|liang/i.test(v.name); });
    var female = vs.filter(function (v) { return male.indexOf(v) < 0; });
    var two = male.length > 0 && female.length > 0;
    var voice = { M: male[0] || vs[0], F: female[0] || vs[0], A: female[1] || female[0] || vs[0] };
    var pitch = { M: two ? 1 : 0.75, F: two ? 1 : 1.2, A: 1 };
    var parts = [];
    lines.forEach(function (l) {
      (String(l[1]).match(/[^。！？；]+[。！？；]?/g) || []).forEach(function (t) { parts.push([l[0], t]); });
    });
    window.speechSynthesis.cancel();
    var said = 0, over = false;
    parts.forEach(function (p, i) {
      var u = new SpeechSynthesisUtterance(p[1]);
      u.lang = "zh-CN";
      u.voice = voice[p[0]] || vs[0];
      u.pitch = pitch[p[0]] || 1;
      u.rate = 0.9;
      u.onend = function () { said++; progress(said / parts.length); if (i === parts.length - 1 && !over) { over = true; done(); } };
      u.onerror = function (e) { if (!over && e.error !== "interrupted" && e.error !== "canceled") { over = true; fail(e.error || "error"); } };
      window.speechSynthesis.speak(u);
    });
  }

  function setupAudio(box, preload) {
    var src = box.getAttribute("data-src"), key = box.getAttribute("data-say");
    var item = key === "sc" ? null : speakItems[Number(key)];
    var lines = key === "sc" ? exam.soundcheck : (item && item.say);
    var btn = box.querySelector(".play-btn"), state = box.querySelector(".audio-state"), fill = box.querySelector(".audio-bar span");
    var plays = exam.plays = exam.plays || {};
    var free = box.hasAttribute("data-free");
    var a = new Audio(), speech = false, counted = false;
    var me = { stop: function () { try { a.pause(); } catch (e) { /* ignore */ } if (speech && window.speechSynthesis) window.speechSynthesis.cancel(); } };
    a.preload = preload ? "auto" : "none";
    a.src = src;
    function lock() {
      if (plays[src] && !allowReplay && !free) { btn.disabled = true; btn.innerHTML = "&#10003; " + TXT.played; }
      else { btn.disabled = false; btn.innerHTML = "&#9654; " + (plays[src] ? TXT.again : TXT.play); }
    }
    function finished() {
      if (playingAudio === me) playingAudio = null;
      counted = false;
      fill.style.width = "100%";
      lock();
      if (!free) state.textContent = allowReplay ? TXT.replayOk : TXT.once;
    }
    function failed(msg) {
      if (playingAudio === me) playingAudio = null;
      if (counted) { plays[src]--; counted = false; }
      lock();
      state.textContent = msg || TXT.audioErr;
    }
    function showText() {
      if (!item || !item.transcript || box.nextElementSibling && box.nextElementSibling.classList.contains("read-instead")) return;
      box.insertAdjacentHTML("afterend", '<div class="stim-text zh read-instead">' + item.transcript + "</div>");
    }
    lock();
    a.addEventListener("playing", function () {
      btn.textContent = TXT.playing;
      if (!counted) { counted = true; plays[src] = (plays[src] || 0) + 1; }
    });
    a.addEventListener("timeupdate", function () { if (a.duration) fill.style.width = (a.currentTime / a.duration * 100) + "%"; });
    a.addEventListener("ended", finished);
    a.addEventListener("error", function () {
      var wasPlaying = playingAudio === me;
      if (lines && window.speechSynthesis) {
        speech = true;
        if (wasPlaying) failed(TXT.pressAgain); else state.textContent = TXT.useVoice;
      } else if (wasPlaying) failed();
    });
    btn.addEventListener("click", function () {
      if (playingAudio && playingAudio !== me) { state.textContent = TXT.wait; return; }
      if (playingAudio === me || (plays[src] && !allowReplay && !free)) return;
      playingAudio = me;
      btn.disabled = true;
      if (speech) {
        btn.textContent = TXT.playing;
        counted = true;
        plays[src] = (plays[src] || 0) + 1;
        fill.style.width = "0";
        speakLines(lines, function (f) { fill.style.width = (f * 100) + "%"; }, finished, function (why) {
          if (why === "novoice") { failed(TXT.noVoice); showText(); } else failed();
        });
        return;
      }
      if (a.error) { a.src = src; a.load(); }
      btn.textContent = TXT.loadingAudio;
      try { a.currentTime = 0; } catch (e) { /* not loaded yet */ }
      var p = a.play();
      if (p && p.catch) p.catch(function () { if (!speech) failed(); });
    });
  }

  function stopAudio() { if (playingAudio) { playingAudio.stop(); playingAudio = null; } }

  /* ---------- Moving between sections ---------- */
  function submitClick() {
    var btn = document.getElementById("sec-submit");
    var qs = sectionQs(current);
    var left = qs.filter(function (q) { return answers[q.n] === undefined || answers[q.n] === null; }).length;
    var fl = qs.filter(function (q) { return flags[q.n]; }).length;
    if ((left || fl) && !btn.dataset.armed) { btn.dataset.armed = "1"; btn.textContent = TXT.armed(left, fl); return; }
    endSection(false);
  }

  function endSection(timeUp) {
    clearInterval(tick);
    stopAudio();
    var next = current + 1;
    var name = exam.sections[current].name;
    if (next >= exam.sections.length) return showResults();
    var ns = exam.sections[next];
    titleEl.textContent = ns.name;
    progressEl.textContent = "";
    timerEl.textContent = fmt(ns.minutes * 60);
    timerEl.classList.remove("low");
    var prev = current;
    current = -1;
    stage.innerHTML = '<div class="test-head">' + (timeUp ? "<p><b>" + esc(TXT.timeUp(name)) + "</b></p>" : "") +
      "<h2>" + esc(TXT.done(exam.sections[prev].name)) + "</h2><p>" + esc(TXT.next(ns.name, sectionQs(next).length, ns.minutes)) + "</p>" +
      '<button class="btn" id="next-btn" type="button">' + esc(TXT.startX(ns.name)) + "</button></div>";
    document.getElementById("next-btn").addEventListener("click", function () { renderSection(next); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- Marking ---------- */
  function isRight(q) { return answers[q.n] !== undefined && answers[q.n] !== null && answers[q.n] === q.answer; }

  /* Writing answers: hard checks first (the word is used, the text is long enough), then the student's own rating. */
  function autoCheck(q) {
    var v = answers[q.n] || "", n = hanzi(v), checks = [];
    if (q.type === "write") {
      var used = v.indexOf(q.word) >= 0;
      checks.push({ ok: used, text: used ? "Uses " + q.word : "Does not use " + q.word });
      checks.push({ ok: n >= 6, text: n >= 6 ? "Long enough to be a full sentence" : "Too short for a full sentence (" + n + " characters)" });
      var end = /[。？！?!.]\s*$/.test(v.trim());
      checks.push({ ok: end, soft: true, text: end ? "Ends with a full stop or question mark" : "Add 。 or ？ at the end" });
    } else {
      checks.push({ ok: n >= q.minChars, text: n >= q.minChars ? n + " characters, enough" : "Only " + n + " characters, the task asks for at least " + q.minChars });
    }
    var hardFail = checks.some(function (c) { return !c.ok && !c.soft; });
    return { checks: checks, fail: hardFail || !v.trim() };
  }

  function sectionScore(si) {
    var s = exam.sections[si], qs = sectionQs(si), c = 0, t = qs.length, pts = 0, unrated = 0;
    qs.forEach(function (q) {
      if (q.type === "write" || q.type === "essay") {
        var a = autoCheck(q);
        if (a.fail) return;
        if (ratings[q.n] === undefined) unrated++;
        else pts += ratings[q.n];
      } else if (isRight(q)) c++;
    });
    if (s.scoring === "points") return { score: pts, max: 100, c: null, t: t, unrated: unrated };
    return { score: Math.round(c / t * 100), max: 100, c: c, t: t };
  }

  function saveBest(total, max) {
    try {
      var all = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
      var prev = all[exam.id] || {};
      var first = !exam._saved;
      all[exam.id] = {
        scaled: true, last: total, max: max,
        best: Math.max(first ? (prev.best || 0) : (exam._prevBest || 0), total),
        tries: (prev.tries || 0) + (first ? 1 : 0),
        date: new Date().toISOString().slice(0, 10)
      };
      if (first) exam._prevBest = prev.best || 0;
      exam._saved = true;
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) { /* storage blocked: the score is still on screen */ }
  }

  function summaryHtml() {
    var parts = exam.sections.map(function (s, si) { return sectionScore(si); });
    var total = parts.reduce(function (a, p) { return a + p.score; }, 0);
    var max = parts.reduce(function (a, p) { return a + p.max; }, 0);
    saveBest(total, max);
    var h = '<p class="hint">' + TXT.score + '</p><div class="score">' + total + " / " + max + "</div>";
    if (exam.sections.length > 1) {
      h += '<div class="score-split">';
      exam.sections.forEach(function (s, si) {
        var p = parts[si];
        h += '<div><span class="hint">' + esc(s.name) + "</span><b>" + p.score + " / " + p.max + "</b><span class=\"hint\">" +
          (p.c !== null ? TXT.of(p.c, p.t) : (p.unrated ? "Rate " + p.unrated + " more answer" + (p.unrated > 1 ? "s" : "") + " below" : "Self-checked")) + "</span></div>";
      });
      h += "</div>";
    } else {
      h += "<p>" + TXT.of(parts[0].c, parts[0].t) + "</p>";
    }
    if (exam.topics) {
      var tally = {};
      questions.forEach(function (q) {
        if (!q.topic) return;
        var k = exam.topicOf[q.topic] || q.topic;
        tally[k] = tally[k] || { c: 0, t: 0 };
        tally[k].t++;
        if (isRight(q)) tally[k].c++;
      });
      h += "<h3>" + TXT.byTopic + '</h3><div class="topic-list">';
      exam.topics.forEach(function (tp) {
        var r = tally[tp.key] || { c: 0, t: 0 };
        var pct = r.t ? Math.round(r.c / r.t * 100) : 0;
        h += '<div class="topic-row"><span>' + esc(tp.name) + "</span><b>" + r.c + " / " + r.t + '</b><span class="band-scale"><span style="width:' + pct + '%"></span></span></div>';
      });
      h += "</div>";
    }
    if (exam.resultNote) h += "<p>" + exam.resultNote + "</p>";
    return h;
  }

  function reviewItemHtml(q) {
    var it = q.item, ok, h;
    if (q.type === "write" || q.type === "essay") {
      var a = autoCheck(q), v = answers[q.n];
      h = '<details class="q review write-review" open><summary><span class="mark">&#9998;</span> ' + TXT.q(q.n) + "</summary>";
      if (q.stem) h += '<div class="stem">' + q.stem + "</div>";
      if (q.type === "write") h += '<div class="write-word">' + esc(q.word) + "</div>";
      h += "<p><b>" + TXT.yourAnswer + ":</b> " + (v ? '<span class="zh-answer">' + esc(v) + "</span>" : TXT.noAnswer) + "</p><ul class=\"checks\">";
      a.checks.forEach(function (c) { h += '<li class="' + (c.ok ? "ok" : (c.soft ? "soft" : "no")) + '">' + esc(c.text) + "</li>"; });
      h += "</ul><p><b>Sample answer:</b> <span class=\"zh-answer\">" + esc(q.sample) + "</span></p>";
      if (a.fail) {
        h += '<p class="hint">0 points: this answer does not meet the basic requirements of the task.</p>';
      } else {
        h += '<fieldset class="self-rate"><legend>Compare your answer with the sample, then rate it honestly:</legend>';
        q.rubric.forEach(function (r) {
          h += '<label><input type="radio" name="rate' + q.n + '" data-rate="' + q.n + '" value="' + r[0] + '"' + (ratings[q.n] === r[0] ? " checked" : "") + "> " + esc(r[1]) + " (" + r[0] + " points)</label>";
        });
        h += "</fieldset>";
      }
      return h + "</details>";
    }
    ok = isRight(q);
    var v2 = answers[q.n];
    var yours = (v2 === undefined || v2 === null) ? TXT.noAnswer : LETTERS[v2] + ". " + q.options[v2];
    h = '<details class="q review ' + (ok ? "ok" : "no") + '"><summary><span class="mark">' + (ok ? "&#10003;" : "&#10007;") + "</span> " + TXT.q(q.n) +
      (ok ? "" : ' <span class="hint">(' + TXT.yourAnswer.toLowerCase() + ": " + yours + ")</span>") + "</summary>";
    if (q.stem) h += '<div class="stem">' + q.stem + "</div>";
    if (!q.stem && q.heard) h += '<div class="stem">' + q.heard + "</div>";
    h += optionsReview(q) + "<p><b>" + TXT.correctAnswer + ":</b> " + LETTERS[q.answer] + ". " + q.options[q.answer] + "</p>";
    if (q.explain) h += "<p>" + q.explain + "</p>";
    return h + "</details>";
  }

  function optionsReview(q) {
    var h = '<div class="opts">';
    q.options.forEach(function (o, k) {
      var cls = k === q.answer ? " correct" : (answers[q.n] === k ? " wrong" : "");
      h += '<div class="opt' + cls + '"><span class="letter">' + LETTERS[k] + "</span><span>" + o + "</span></div>";
    });
    return h + "</div>";
  }

  function reviewHtml() {
    var h = "";
    exam.sections.forEach(function (s, si) {
      h += '<h2 class="group-title">' + esc(s.name) + "</h2>";
      s.parts.forEach(function (p) {
        h += '<h3 class="part-title">' + p.title + "</h3>";
        p.items.forEach(function (it) {
          var boxed = it.audio || it.html || it.transcript;
          if (boxed) {
            h += '<div class="stim-group">';
            if (it.audio) h += '<div class="audio-box review-audio" data-say="' + (speakItems.push(it) - 1) + '" data-src="' + esc(it.audio) + '"><button type="button" class="btn secondary play-btn">&#9654; ' + TXT.again + '</button><span class="audio-state"></span><div class="audio-bar"><span></span></div></div>';
            if (it.transcript) h += '<details class="transcript-box" open><summary>' + TXT.transcript + '</summary><div class="transcript zh">' + it.transcript + "</div></details>";
            if (it.html) h += '<div class="stim-text">' + it.html + "</div>";
          }
          it.questions.forEach(function (q) { h += reviewItemHtml(q); });
          if (boxed) h += "</div>";
        });
      });
    });
    return h;
  }

  function showResults() {
    inProgress = false;
    clearInterval(tick);
    stopAudio();
    bar.hidden = true;
    current = -1;
    allowReplay = true;
    stage.innerHTML = '<div class="result show" id="exam-summary"></div>' +
      '<div class="btn-row result-actions"><a class="btn" href="#review">' + TXT.reviewBtn + '</a><a class="btn secondary" href="">' + TXT.again2 + '</a><a class="btn secondary" href="' + exam.back + '">' + TXT.more + "</a></div>" +
      '<div id="review"><h2>' + TXT.review + '</h2><p class="hint">' + TXT.reviewHint + "</p>" + reviewHtml() + "</div>";
    document.getElementById("exam-summary").innerHTML = summaryHtml();
    stage.querySelectorAll(".review-audio").forEach(function (b) { setupAudio(b, false); });
    stage.addEventListener("change", function (e) {
      var t = e.target;
      if (!t.hasAttribute("data-rate")) return;
      ratings[t.getAttribute("data-rate")] = Number(t.value);
      document.getElementById("exam-summary").innerHTML = summaryHtml();
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- Start ---------- */
  document.querySelectorAll("#exam-intro .audio-box").forEach(function (b) { setupAudio(b, true); });
  startBtn.addEventListener("click", function () {
    stopAudio();
    allowReplay = !!(replayBox && replayBox.checked);
    document.getElementById("exam-intro").hidden = true;
    renderSection(0);
  });
})();
