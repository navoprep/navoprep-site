/* NavoPrep: IELTS Speaking practice. Records an answer in the browser, converts it to
   16 kHz mono WAV and sends it to the AI checker set up in assets/ai.js. */
(function () {
  "use strict";

  var QUESTIONS = {
    1: [
      "Do you work, or are you a student? What do you enjoy about it?",
      "Where is your hometown? What do you like most about it?",
      "How do you usually spend your weekends?",
      "Do you prefer reading books or watching films? Why?",
      "How often do you use public transport? Why?",
      "What kind of music do you like? Has your taste changed since you were a child?",
      "Do you like cooking? What was the last meal you made?",
      "Is it easy to make new friends where you live? Why or why not?"
    ],
    2: [
      { t: "Describe a teacher who helped you a lot.", b: ["who this teacher was", "what subject they taught", "how they helped you"], e: "and explain why you remember this teacher." },
      { t: "Describe a place in your country that you would like to visit.", b: ["where it is", "how you know about it", "what you would do there"], e: "and explain why you want to go there." },
      { t: "Describe a skill that took you a long time to learn.", b: ["what the skill is", "when and how you learned it", "what was difficult about it"], e: "and explain how you feel about this skill now." },
      { t: "Describe a time when you helped someone.", b: ["who you helped", "what the situation was", "how you helped"], e: "and explain how you felt afterwards." },
      { t: "Describe a useful app or website that you often use.", b: ["what it is", "how you found it", "what you use it for"], e: "and explain why it is useful to you." }
    ],
    3: [
      "Why do some adults find it hard to learn new skills?",
      "Should schools teach practical skills, such as cooking or managing money? Why?",
      "How has technology changed the way people learn?",
      "Do people help their neighbours less than they did in the past? Why?",
      "What are the advantages and disadvantages of living in a big city?",
      "Is tourism always good for the people who live in popular places? Why or why not?"
    ]
  };
  var LIMIT = { 1: 60, 2: 120, 3: 90 };
  var GUIDE = {
    1: "Part 1: answer in 2 to 4 sentences. Give a direct answer, then a reason or an example. Recording stops after 1 minute.",
    2: "Part 2: you have 1 minute to prepare and make notes, then speak for up to 2 minutes. Try to keep going for at least 1 minute 30 seconds and cover every point on the card.",
    3: "Part 3: give your opinion, explain why and add an example. Recording stops after 1 minute 30 seconds."
  };
  var PREP_SECONDS = 60;
  var MIN_SECONDS = 5;
  var TARGET_RATE = 16000;

  var $ = function (id) { return document.getElementById(id); };
  var partSel = $("part-select"), qSel = $("question-select"), promptBox = $("sp-prompt"), guide = $("sp-guide");
  var notesBox = $("notes-box"), startBtn = $("rec-start"), speakNowBtn = $("rec-speak-now"), stopBtn = $("rec-stop");
  var dot = $("rec-dot"), label = $("rec-label"), timerEl = $("rec-timer"), levelBar = $("level-bar");
  var playback = $("playback"), audioEl = $("sp-audio"), checkBtn = $("sp-check"), againBtn = $("sp-again");
  var langSel = $("sp-lang"), privacy = $("sp-privacy"), out = $("sp-result"), msg = $("sp-msg");
  if (!partSel || !startBtn) return;

  var A = window.NavoAI;
  var esc = A ? A.esc : function (s) { return String(s); };
  var stream = null, recorder = null, chunks = [], blob = null, wav = null, audioUrl = "", mime = "";
  var tick = null, secondsLeft = 0, startedAt = 0, phase = "idle";
  var meterCtx = null, meterRaf = 0, busy = false, gen = 0;

  function fmt(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60); }
  function part() { return Number(partSel.value); }
  function questionText() {
    var q = QUESTIONS[part()][Number(qSel.value) || 0];
    if (typeof q === "string") return q;
    return q.t + " You should say: " + q.b.join("; ") + "; " + q.e;
  }
  function say(text) { msg.textContent = text || ""; }

  /* ---------- Questions ---------- */
  function fillQuestions() {
    var list = QUESTIONS[part()];
    qSel.innerHTML = list.map(function (q, i) {
      var t = typeof q === "string" ? q : q.t;
      return '<option value="' + i + '">' + (i + 1) + ". " + esc(t.length > 60 ? t.slice(0, 57) + "..." : t) + "</option>";
    }).join("");
    showPrompt();
  }
  function showPrompt() {
    var q = QUESTIONS[part()][Number(qSel.value) || 0];
    if (typeof q === "string") promptBox.textContent = q;
    else promptBox.innerHTML = '<div class="cue"><p>' + esc(q.t) + "</p><p>You should say:</p><ul>" + q.b.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul><p>" + esc(q.e) + "</p></div>";
    guide.textContent = GUIDE[part()];
    notesBox.hidden = part() !== 2;
    startBtn.textContent = part() === 2 ? "Start 1-minute preparation" : "Start recording";
    timerEl.textContent = fmt(part() === 2 ? PREP_SECONDS : LIMIT[part()]);
  }
  partSel.addEventListener("change", function () { reset(); fillQuestions(); });
  qSel.addEventListener("change", function () { reset(); showPrompt(); });

  /* ---------- Microphone and recording ---------- */
  function supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }
  function pickMime() {
    var options = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/aac"];
    for (var i = 0; i < options.length; i++) {
      try { if (MediaRecorder.isTypeSupported(options[i])) return options[i]; } catch (e) { /* keep looking */ }
    }
    return "";
  }
  function getMic() {
    if (stream) return Promise.resolve(stream);
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
      .then(function (s) { stream = s; startMeter(s); return s; });
  }
  function releaseMic() {
    stopMeter();
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
  }
  function micError(err) {
    var name = err && err.name;
    if (name === "NotAllowedError" || name === "SecurityError") say("The browser blocked the microphone. Allow microphone access for this site (the lock icon next to the address), then try again.");
    else if (name === "NotFoundError") say("No microphone was found. Connect one or use your phone, then try again.");
    else say("The microphone could not start. Close other apps that use it and try again.");
    reset();
  }

  function startMeter(s) {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      meterCtx = new Ctx();
      if (meterCtx.resume) meterCtx.resume();
      var an = meterCtx.createAnalyser();
      an.fftSize = 512;
      meterCtx.createMediaStreamSource(s).connect(an);
      var data = new Uint8Array(an.fftSize);
      (function loop() {
        an.getByteTimeDomainData(data);
        var sum = 0;
        for (var i = 0; i < data.length; i++) { var v = (data[i] - 128) / 128; sum += v * v; }
        levelBar.style.width = Math.min(100, Math.sqrt(sum / data.length) * 400) + "%";
        meterRaf = requestAnimationFrame(loop);
      })();
    } catch (e) { /* the level meter is only a helper */ }
  }
  function stopMeter() {
    if (meterRaf) cancelAnimationFrame(meterRaf);
    meterRaf = 0;
    levelBar.style.width = "0";
    if (meterCtx && meterCtx.close) meterCtx.close().catch(function () {});
    meterCtx = null;
  }

  function setPhase(p) {
    phase = p;
    dot.className = "rec-dot" + (p === "rec" ? " on" : p === "prep" ? " prep" : "");
    label.textContent = p === "rec" ? "Recording" : p === "prep" ? "Preparation: make notes" : p === "done" ? "Answer recorded" : "Ready";
    startBtn.hidden = p === "rec" || p === "prep" || p === "done";
    speakNowBtn.hidden = p !== "prep";
    stopBtn.hidden = p !== "rec";
    partSel.disabled = qSel.disabled = p === "rec" || p === "prep";
  }

  function countdown(seconds, onEnd) {
    clearInterval(tick);
    secondsLeft = seconds;
    timerEl.textContent = fmt(secondsLeft);
    timerEl.classList.remove("low");
    tick = setInterval(function () {
      secondsLeft--;
      timerEl.textContent = fmt(secondsLeft);
      if (secondsLeft <= 10) timerEl.classList.add("low");
      if (secondsLeft <= 0) { clearInterval(tick); onEnd(); }
    }, 1000);
  }

  startBtn.addEventListener("click", function () {
    if (!supported()) { say("This browser cannot record audio. Open the page in Chrome, Edge, Firefox or Safari (iPhone with iOS 14.5 or newer)."); return; }
    say("");
    out.classList.remove("show");
    if (part() === 2) {
      setPhase("prep");
      getMic().catch(micError);
      countdown(PREP_SECONDS, startRecording);
    } else {
      startRecording();
    }
  });
  speakNowBtn.addEventListener("click", function () { clearInterval(tick); startRecording(); });
  stopBtn.addEventListener("click", function () { stopRecording(); });

  function startRecording() {
    getMic().then(function (s) {
      chunks = [];
      mime = pickMime();
      try { recorder = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s); }
      catch (e) { recorder = new MediaRecorder(s); }
      recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = finishRecording;
      recorder.start(1000);
      startedAt = Date.now();
      setPhase("rec");
      countdown(LIMIT[part()], stopRecording);
    }).catch(micError);
  }

  function stopRecording() {
    clearInterval(tick);
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  function finishRecording() {
    var seconds = (Date.now() - startedAt) / 1000;
    releaseMic();
    blob = new Blob(chunks, { type: (recorder && recorder.mimeType) || mime || "audio/webm" });
    recorder = null;
    if (seconds < MIN_SECONDS || !blob.size) {
      setPhase("idle");
      showPrompt();
      say("That recording was too short. Press the button and answer for at least 20 seconds.");
      return;
    }
    setPhase("done");
    label.textContent = "Preparing your recording...";
    timerEl.textContent = fmt(seconds);
    timerEl.classList.remove("low");
    /* Convert at once: the WAV plays with a proper length bar and is what the checker receives. */
    var mine = gen;
    prepareWav(blob).then(function (w) {
      if (mine !== gen) return;
      wav = w;
      if (w.seconds < MIN_SECONDS) { reset(); say("That recording was too short. Press the button and answer for at least 20 seconds."); return; }
      showPlayback(URL.createObjectURL(w));
    }, function () {
      if (mine !== gen) return;
      wav = null;
      showPlayback(URL.createObjectURL(blob));
    });
  }

  function showPlayback(url) {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = url;
    audioEl.src = url;
    label.textContent = "Answer recorded";
    playback.hidden = false;
    var on = !!(A && A.enabled());
    checkBtn.hidden = !on;
    privacy.textContent = on
      ? "Listen to your answer first if you like. The AI check sends the recording to the NavoPrep checker on Cloudflare, where it is turned into text and marked. NavoPrep does not keep a copy."
      : "The AI check for Speaking is being set up and will appear here soon. For now, listen to your answer and use the checklist below.";
    playback.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function reset() {
    gen++;
    clearInterval(tick);
    if (recorder && recorder.state !== "inactive") { recorder.onstop = null; recorder.stop(); }
    recorder = null;
    releaseMic();
    blob = null;
    wav = null;
    if (audioUrl) { audioEl.removeAttribute("src"); URL.revokeObjectURL(audioUrl); audioUrl = ""; }
    playback.hidden = true;
    out.classList.remove("show");
    setPhase("idle");
    timerEl.classList.remove("low");
    timerEl.textContent = fmt(part() === 2 ? PREP_SECONDS : LIMIT[part()]);
  }
  againBtn.addEventListener("click", function () { say(""); reset(); });

  /* ---------- Convert to 16 kHz mono WAV, then base64 ---------- */
  function readBuffer(b) {
    if (b.arrayBuffer) return b.arrayBuffer();
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsArrayBuffer(b); });
  }
  function decode(buf) {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    var ctx = new Ctx();
    return new Promise(function (res, rej) {
      var p = ctx.decodeAudioData(buf, res, rej);
      if (p && p.then) p.then(res, rej);
    }).then(function (audio) {
      if (ctx.close) ctx.close().catch(function () {});
      return audio;
    }, function (err) {
      if (ctx.close) ctx.close().catch(function () {});
      throw err;
    });
  }
  function toMono16k(audio) {
    var chs = audio.numberOfChannels, len = audio.length, rate = audio.sampleRate;
    var mono = new Float32Array(len);
    for (var c = 0; c < chs; c++) {
      var d = audio.getChannelData(c);
      for (var i = 0; i < len; i++) mono[i] += d[i] / chs;
    }
    var out16 = mono;
    if (rate !== TARGET_RATE) {
      var ratio = rate / TARGET_RATE, n = Math.floor(len / ratio);
      out16 = new Float32Array(n);
      for (var j = 0; j < n; j++) {
        var a = Math.floor(j * ratio), b = Math.max(a + 1, Math.min(len, Math.floor((j + 1) * ratio)));
        var sum = 0;
        for (var k = a; k < b; k++) sum += mono[k];
        out16[j] = sum / (b - a);
      }
    }
    var peak = 0;
    for (var m = 0; m < out16.length; m++) { var v = Math.abs(out16[m]); if (v > peak) peak = v; }
    if (peak > 0.001 && peak < 0.5) {
      var gain = Math.min(8, 0.5 / peak);
      for (var g = 0; g < out16.length; g++) out16[g] *= gain;
    }
    return out16;
  }
  function wavBlob(samples, rate) {
    var buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, "data"); v.setUint32(40, samples.length * 2, true);
    for (var i = 0; i < samples.length; i++) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return new Blob([buf], { type: "audio/wav" });
  }
  function toBase64(b) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); res(s.slice(s.indexOf(",") + 1)); };
      r.onerror = rej;
      r.readAsDataURL(b);
    });
  }
  function prepareWav(b) {
    return readBuffer(b).then(decode).then(function (audio) {
      var w = wavBlob(toMono16k(audio), TARGET_RATE);
      w.seconds = audio.duration;
      return w;
    });
  }

  /* ---------- AI check ---------- */
  checkBtn.addEventListener("click", function () {
    if (busy || !blob || !A || !A.enabled()) return;
    if (!wav) { say("Your browser could not prepare this recording for the check. Record again, or open the page in Chrome."); return; }
    if (A.left() <= 0) { say("You have used all " + A.limit + " AI checks for today on this device. Come back tomorrow, or listen to your recording and use the checklist below."); return; }
    busy = true;
    checkBtn.disabled = againBtn.disabled = true;
    checkBtn.textContent = "Checking...";
    say("");
    showResult(A.loading("Sending your recording..."));
    toBase64(wav).then(function (b64) {
      showResult(A.loading("The AI is listening to your answer and marking it. This usually takes 15 to 60 seconds."));
      var qs = "?part=" + part() + "&q=" + encodeURIComponent(questionText()) + "&lang=" + encodeURIComponent(langSel ? langSel.value : "en");
      return A.post("/speaking" + qs, b64, "text/plain", 120000);
    }).then(function (r) {
      A.countUse();
      renderResult(r);
    }, function (err) {
      var text = err && err.message && err.code ? err.message : "Your browser could not send the recording. Try again, or use Chrome.";
      showResult("<p>" + esc(text) + "</p>");
    }).then(function () {
      busy = false;
      checkBtn.disabled = againBtn.disabled = false;
      checkBtn.textContent = "Check my answer";
    });
  });

  function showResult(html) {
    out.innerHTML = html;
    out.classList.add("show");
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderResult(r) {
    var c = r.criteria, s = r.stats || {};
    var mins = Math.floor((s.seconds || 0) / 60), secs = Math.round((s.seconds || 0) % 60);
    var spoke = (mins ? mins + " min " : "") + secs + " s";
    var h = A.scoreHead(r.overall, "Estimated band for fluency, vocabulary and grammar (IELTS scale 0 to 9)") +
      "<p>You spoke for " + spoke + ": " + s.words + " words, about " + s.wpm + " words per minute, " + s.long_pauses + " pause" + (s.long_pauses === 1 ? "" : "s") + " longer than 1 second.</p>" +
      '<div class="crit-grid">' +
      A.critCard("Fluency and Coherence", "Do you keep talking smoothly and link your ideas clearly?", c.fluency_coherence) +
      A.critCard("Lexical Resource", "How wide and precise is your vocabulary?", c.lexical_resource) +
      A.critCard("Grammatical Range and Accuracy", "Do you use a mix of structures, and how accurate are they?", c.grammar) +
      '<div class="crit off"><div class="crit-head"><span>Pronunciation</span><b>&ndash;</b></div><p class="crit-what">How clear is your speech: sounds, word stress, intonation?</p>' +
      "<p>Not marked. The AI works from a transcript, so it cannot judge your accent. Listen to your recording: are word endings and stressed syllables clear?</p></div>" +
      "</div>" +
      '<details class="heard" open><summary>What the AI heard</summary><p class="transcript">' + esc(r.transcript) + "</p></details>";
    if (r.fixes && r.fixes.length) h += "<h3>Fix these first</h3>" + A.fixList(r.fixes);
    if (r.strengths) h += "<p><b>What works:</b> " + esc(r.strengths) + "</p>";
    if (r.next_step) h += "<p><b>Next step:</b> " + esc(r.next_step) + "</p>";
    h += '<p class="hint">This band is an estimate from one answer, made without pronunciation, so a real examiner may give a different band. Speech recognition can mishear a word now and then. AI checks left today on this device: ' + A.left() + ".</p>";
    showResult(h);
  }

  if (A) A.setupLang(langSel, $("sp-lang-wrap"));
  fillQuestions();
  setPhase("idle");
  if (!supported()) say("This browser cannot record audio. Open the page in Chrome, Edge, Firefox or Safari (iPhone with iOS 14.5 or newer).");
})();
