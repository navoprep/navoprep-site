/* NavoPrep AI check: settings and shared helpers for the Writing and Speaking pages. */
(function () {
  "use strict";

  /* Address of the Cloudflare Worker (see ai-worker/README.md), for example
     "https://navoprep-ai.yourname.workers.dev". While it is empty, the Writing page
     uses the offline check and the Speaking page only records. */
  var AI_URL = "https://navoprep-ai.yigitabdulahatov41.workers.dev";

  /* AI checks per day on one device. The free Cloudflare quota is shared by everyone. */
  var DAILY_LIMIT = 10;

  var USE_KEY = "navoprep:ai-uses";
  var LANG_KEY = "navoprep:feedback-lang";
  var NAMES = { 9: "Expert user", 8: "Very good user", 7: "Good user", 6: "Competent user", 5: "Modest user", 4: "Limited user", 3: "Extremely limited user", 2: "Intermittent user", 1: "Non-user", 0: "No answer" };

  function today() { return new Date().toISOString().slice(0, 10); }
  function usedToday() {
    try {
      var u = JSON.parse(localStorage.getItem(USE_KEY)) || {};
      return u.date === today() ? (u.count || 0) : 0;
    } catch (e) { return 0; }
  }
  function countUse() {
    try { localStorage.setItem(USE_KEY, JSON.stringify({ date: today(), count: usedToday() + 1 })); } catch (e) { /* storage blocked */ }
  }
  function left() { return Math.max(0, DAILY_LIMIT - usedToday()); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  function post(path, body, contentType, timeoutMs) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 90000) : null;
    function done() { if (timer) clearTimeout(timer); }
    return fetch(AI_URL.replace(/\/+$/, "") + path, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: body,
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        done();
        if (!res.ok || !data.ok) {
          var e = new Error(data.message || "The checker answered with error " + res.status + ". Please try again later.");
          e.code = data.error || "http_" + res.status;
          throw e;
        }
        return data;
      });
    }, function (err) {
      done();
      var timeout = err && err.name === "AbortError";
      var e = new Error(timeout ? "The check took too long. Please try again." : "Could not reach the AI checker. Check your internet connection and try again.");
      e.code = timeout ? "timeout" : "network";
      throw e;
    });
  }

  /* Feedback language picker: shown only when the AI check is on, choice remembered. */
  function setupLang(select, wrap) {
    if (!select) return;
    if (wrap) wrap.hidden = !AI_URL;
    try { var saved = localStorage.getItem(LANG_KEY); if (saved) select.value = saved; } catch (e) { /* ignore */ }
    select.addEventListener("change", function () { try { localStorage.setItem(LANG_KEY, select.value); } catch (e) { /* ignore */ } });
  }

  function loading(text) {
    return '<div class="ai-loading"><span class="spinner" aria-hidden="true"></span><p>' + esc(text) + "</p></div>";
  }

  function scoreHead(band, label) {
    return '<p class="hint">' + esc(label) + '</p><div class="score">' + band.toFixed(1) + ' <span class="band-name">' + NAMES[Math.floor(band)] + "</span></div>" +
      '<div class="band-scale" aria-hidden="true"><span style="width:' + (band / 9 * 100) + '%"></span></div>';
  }

  function critCard(name, what, c) {
    return '<div class="crit"><div class="crit-head"><span>' + esc(name) + "</span><b>" + c.band + '<small> / 9</small></b></div><p class="crit-what">' + esc(what) + "</p><p>" + esc(c.comment) + "</p></div>";
  }

  function fixList(fixes) {
    if (!fixes || !fixes.length) return "";
    return '<ul class="fix-list">' + fixes.map(function (f) {
      return '<li><span class="was">' + esc(f.original) + '</span> <span aria-hidden="true">&rarr;</span> <span class="now">' + esc(f.better) + "</span>" +
        (f.why ? '<span class="why">' + esc(f.why) + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
  }

  window.NavoAI = {
    enabled: function () { return !!AI_URL; },
    limit: DAILY_LIMIT,
    left: left,
    countUse: countUse,
    post: post,
    esc: esc,
    setupLang: setupLang,
    loading: loading,
    scoreHead: scoreHead,
    critCard: critCard,
    fixList: fixList
  };
})();
