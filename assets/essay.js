/* NavoPrep: automatic IELTS Writing Task 2 check. Rough band estimate from measurable features only. */
(function () {
  "use strict";
  var area = document.getElementById("essay");
  var btn = document.getElementById("essay-check");
  var out = document.getElementById("essay-result");
  var promptBox = document.getElementById("prompt-box");
  if (!area || !btn || !out) return;

  var STOP = ("a an the and or but if of to in on at for with by from as is are was were be been being it its this that these those there their they them he she we you i my our your his her not no so than then too very can could should would will may might must do does did have has had which who whom what when where why how all any some more most such only also just about into over after before because while").split(" ");
  var LINKERS = ["however", "moreover", "furthermore", "in addition", "therefore", "consequently", "as a result", "for example", "for instance", "on the other hand", "in contrast", "nevertheless", "although", "whereas", "while", "firstly", "secondly", "finally", "in conclusion", "to sum up", "overall", "similarly", "likewise", "in fact", "thus", "hence", "because", "since", "despite", "on the one hand", "as well as", "such as", "in other words", "admittedly", "meanwhile"];
  var OPINION = ["i believe", "i think", "in my opinion", "in my view", "i agree", "i disagree", "i strongly", "from my perspective", "i would argue", "this essay will argue", "i am convinced", "personally"];
  var CONCL = ["in conclusion", "to conclude", "to sum up", "overall", "in summary", "all in all"];
  var SUBORD = ["although", "though", "because", "since", "while", "whereas", "which", "who", "whom", "whose", "that", "if", "unless", "when", "whenever", "where", "so that", "even though", "despite", "in order to"];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function words(t) { return (t.toLowerCase().match(/[a-z']+/g) || []); }
  function countPhrase(text, p) {
    var re = new RegExp("\\b" + p.replace(/ /g, "\\s+") + "\\b", "g");
    return (text.match(re) || []).length;
  }
  function clamp(x) { return Math.max(3.5, Math.min(7.5, Math.round(x * 2) / 2)); }
  function overallBand(a) {
    var avg = a.reduce(function (s, x) { return s + x; }, 0) / a.length;
    var f = Math.floor(avg), r = avg - f;
    return r < 0.25 ? f : r < 0.75 ? f + 0.5 : f + 1;
  }

  function analyse(text, prompt) {
    var raw = text.trim();
    var low = raw.toLowerCase();
    var w = words(raw);
    var n = w.length;
    var paras = raw.split(/\n\s*\n|\n/).map(function (p) { return p.trim(); }).filter(function (p) { return words(p).length >= 8; });
    var sentences = raw.replace(/\n+/g, " ").split(/(?<=[.!?])\s+/).map(function (s) { return s.trim(); }).filter(function (s) { return words(s).length > 0; });
    var sLens = sentences.map(function (s) { return words(s).length; });
    var meanLen = sLens.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, sLens.length);
    var sd = Math.sqrt(sLens.reduce(function (a, b) { return a + (b - meanLen) * (b - meanLen); }, 0) / Math.max(1, sLens.length));

    var tips = { tr: [], cc: [], lr: [], gra: [] };
    var good = [];

    /* Task response */
    var tr = n >= 280 ? 6.5 : n >= 250 ? 6 : n >= 200 ? 5.5 : n >= 150 ? 5 : 4;
    if (n < 250) tips.tr.push("Your essay has " + n + " words. IELTS asks for at least 250, and short essays lose marks for Task Response.");
    var hasOpinion = OPINION.some(function (p) { return countPhrase(low, p) > 0; });
    var hasConcl = CONCL.some(function (p) { return countPhrase(low, p) > 0; });
    var askOpinion = /opinion|agree|disagree|extent|positive or negative|outweigh/i.test(prompt);
    if (askOpinion && !hasOpinion) { tr -= 0.5; tips.tr.push("The question asks for your view, but I could not find a clear opinion phrase such as \"I believe\" or \"In my opinion\". State your position in the introduction."); }
    else if (hasOpinion) good.push("Your opinion is stated clearly.");
    if (!hasConcl) { tr -= 0.5; tips.tr.push("Add a conclusion that starts with \"In conclusion\" or \"To sum up\" and repeats your position in new words."); }
    var pw = words(prompt).filter(function (x) { return x.length >= 5 && STOP.indexOf(x) < 0; });
    var uniqPw = pw.filter(function (x, i) { return pw.indexOf(x) === i; });
    var covered = uniqPw.filter(function (x) { return w.indexOf(x) >= 0 || w.indexOf(x.replace(/s$/, "")) >= 0; }).length;
    if (uniqPw.length && covered / uniqPw.length < 0.3) { tr -= 1; tips.tr.push("Your essay mentions few of the main ideas from the question. Check that you answer this exact question, not a similar topic."); }
    if (n >= 280 && paras.length >= 4 && hasConcl && (hasOpinion || !askOpinion)) tr += 0.5;
    tr = clamp(tr);

    /* Coherence and cohesion */
    var cc = paras.length >= 4 && paras.length <= 6 ? 6 : paras.length >= 3 ? 5.5 : paras.length === 2 ? 5 : 4;
    if (paras.length < 4) tips.cc.push("I found " + paras.length + " paragraph" + (paras.length === 1 ? "" : "s") + ". Use 4 or 5: introduction, two or three body paragraphs, conclusion. Leave an empty line between paragraphs.");
    if (paras.length > 6) tips.cc.push("You have " + paras.length + " paragraphs. Some are probably too short. Join related ideas into 2 or 3 strong body paragraphs.");
    var used = {}, totalLinks = 0;
    LINKERS.forEach(function (p) { var c = countPhrase(low, p); if (c) { used[p] = c; totalLinks += c; } });
    var distinct = Object.keys(used).length;
    if (distinct >= 7) { cc += 1; good.push("You use a good range of linking words (" + distinct + " different ones)."); }
    else if (distinct >= 4) cc += 0.5;
    else tips.cc.push("You use only " + distinct + " different linking word" + (distinct === 1 ? "" : "s") + ". Try \"On the other hand\", \"As a result\", \"For instance\" or \"Nevertheless\".");
    var over = Object.keys(used).filter(function (k) { return used[k] > 3 && ["because", "while", "such as", "since"].indexOf(k) < 0; });
    if (over.length) { cc -= 0.5; tips.cc.push("You repeat " + over.map(function (k) { return "\"" + k + "\" (" + used[k] + " times)"; }).join(", ") + ". Repeating the same linker sounds mechanical."); }
    if (n && totalLinks / n > 1 / 12) { cc -= 0.5; tips.cc.push("There are linking words in almost every sentence. Examiners call this over-use. Keep only the ones that show a real connection."); }
    cc = clamp(cc);

    /* Lexical resource */
    var content = w.filter(function (x) { return STOP.indexOf(x) < 0 && x.length > 2; });
    var sample = content.slice(0, 160);
    var ttr = sample.length ? sample.filter(function (x, i) { return sample.indexOf(x) === i; }).length / sample.length : 0;
    var lr = ttr >= 0.75 ? 7 : ttr >= 0.68 ? 6.5 : ttr >= 0.6 ? 6 : ttr >= 0.52 ? 5.5 : 5;
    var longShare = n ? w.filter(function (x) { return x.length >= 8; }).length / n : 0;
    if (longShare < 0.08) { lr -= 0.5; tips.lr.push("Most of your words are short and simple. Use more precise topic words, for example \"infrastructure\", \"affordable\", \"significantly\"."); }
    else if (longShare >= 0.14) good.push("You use a fair number of longer, more precise words.");
    var freq = {};
    content.forEach(function (x) { freq[x] = (freq[x] || 0) + 1; });
    var repeated = Object.keys(freq).filter(function (k) { return freq[k] >= 6; }).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 4);
    if (repeated.length) { lr -= 0.5; tips.lr.push("These words appear very often: " + repeated.map(function (k) { return "\"" + k + "\" (" + freq[k] + ")"; }).join(", ") + ". Replace some with synonyms or pronouns."); }
    if (ttr && ttr < 0.6) tips.lr.push("Your vocabulary is quite repetitive. Before writing, note 5 or 6 topic words and their synonyms.");
    lr = clamp(lr);

    /* Grammatical range and accuracy */
    var complexShare = sentences.length ? sentences.filter(function (s) { var l = " " + s.toLowerCase() + " "; return SUBORD.some(function (p) { return l.indexOf(" " + p + " ") >= 0; }); }).length / sentences.length : 0;
    var gra = complexShare >= 0.5 ? 6.5 : complexShare >= 0.35 ? 6 : complexShare >= 0.2 ? 5.5 : 5;
    if (complexShare < 0.35) tips.gra.push("Only " + Math.round(complexShare * 100) + "% of your sentences are complex. Add clauses with \"although\", \"which\", \"while\" or \"if\".");
    else good.push("You mix simple and complex sentences.");
    if (sd < 4 && sentences.length > 5) { gra -= 0.5; tips.gra.push("Your sentences are all about the same length. Mix short sentences with longer ones."); }
    var veryLong = sLens.filter(function (x) { return x > 40; }).length;
    if (veryLong) { gra -= 0.5; tips.gra.push(veryLong + " sentence" + (veryLong > 1 ? "s are" : " is") + " longer than 40 words. Split long sentences so the grammar stays under control."); }
    var errs = [];
    var lowerStart = sentences.filter(function (s) { return /^[a-z]/.test(s); }).length;
    if (lowerStart) errs.push(lowerStart + " sentence" + (lowerStart > 1 ? "s start" : " starts") + " with a small letter");
    var iLower = (raw.match(/(^|\s)i(\s|')/g) || []).length;
    if (iLower) errs.push("\"i\" written in small letters " + iLower + " time" + (iLower > 1 ? "s" : ""));
    var noSpace = (raw.match(/[,.;:][A-Za-z]/g) || []).length;
    if (noSpace) errs.push(noSpace + " missing space" + (noSpace > 1 ? "s" : "") + " after punctuation");
    var spaceBefore = (raw.match(/\s[,.;:!?]/g) || []).length;
    if (spaceBefore) errs.push(spaceBefore + " space" + (spaceBefore > 1 ? "s" : "") + " before punctuation");
    var contr = (low.match(/\b(don't|doesn't|can't|won't|isn't|aren't|didn't|it's|i'm|they're|we're|shouldn't|wouldn't|couldn't)\b/g) || []);
    if (contr.length) errs.push(contr.length + " contraction" + (contr.length > 1 ? "s" : "") + " (" + contr.slice(0, 3).join(", ") + "). Write them in full in academic essays");
    var MISSP = ["dont", "doesnt", "cant", "wont", "isnt", "arent", "didnt", "goverment", "enviroment", "becouse", "beacuse", "alot", "untill", "wich", "thier", "recieve", "beleive", "definately", "peolpe", "studing", "becuase", "tommorow", "succesful", "responsable", "nowdays", "acommodation", "neccessary", "oppurtunity", "advantege", "disadvantege"];
    var miss = w.filter(function (x) { return MISSP.indexOf(x) >= 0; });
    if (miss.length) errs.push(miss.length + " spelling mistake" + (miss.length > 1 ? "s" : "") + " (" + miss.filter(function (x, i) { return miss.indexOf(x) === i; }).slice(0, 4).join(", ") + ")");
    var doubled = (low.match(/\b(\w+)\s+\1\b/g) || []).filter(function (x) { return !/^(that that|had had)$/.test(x); });
    if (doubled.length) errs.push("repeated word: " + doubled.slice(0, 3).join(", "));
    var errRate = n ? (lowerStart + iLower + noSpace + spaceBefore + contr.length + doubled.length + miss.length) / n * 100 : 0;
    if (errRate > 2) gra -= 1; else if (errRate > 0.5) gra -= 0.5;
    if (errs.length) tips.gra.push("Small accuracy problems: " + errs.join("; ") + ".");
    gra = clamp(gra);

    if (n < 150) { tr = Math.min(tr, 4.5); cc = Math.min(cc, 5); lr = Math.min(lr, 5); gra = Math.min(gra, 5); }
    if (n < 100) { tr = 4; cc = Math.min(cc, 4); lr = Math.min(lr, 4.5); gra = Math.min(gra, 4.5); }
    if (errRate > 4) gra = Math.min(gra, 4.5);

    return { n: n, paras: paras.length, sentences: sentences.length, tr: tr, cc: cc, lr: lr, gra: gra, band: n < 100 ? Math.min(4, overallBand([tr, cc, lr, gra])) : overallBand([tr, cc, lr, gra]), tips: tips, good: good };
  }

  function render(r) {
    var crit = [["Task Response", r.tr, r.tips.tr], ["Coherence and Cohesion", r.cc, r.tips.cc], ["Lexical Resource", r.lr, r.tips.lr], ["Grammatical Range and Accuracy", r.gra, r.tips.gra]];
    var low = Math.max(3, r.band - 0.5), high = Math.min(8, r.band + 0.5);
    var h = '<p class="hint">Estimated band</p><div class="score">' + r.band.toFixed(1) + '</div>' +
      "<p>Likely range: <b>" + low.toFixed(1) + " to " + high.toFixed(1) + "</b>. " + r.n + " words, " + r.paras + " paragraphs, " + r.sentences + " sentences.</p>" +
      '<div class="crit-grid">';
    crit.forEach(function (c) {
      h += '<div class="crit"><div class="crit-head"><span>' + c[0] + "</span><b>" + c[1].toFixed(1) + "</b></div>";
      h += c[2].length ? "<ul>" + c[2].map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : '<p class="hint">No problems found by the automatic check.</p>';
      h += "</div>";
    });
    h += "</div>";
    if (r.good.length) h += '<p><b>What works:</b> ' + r.good.map(esc).join(" ") + "</p>";
    h += '<p class="hint">How this works: the check measures length, paragraphs, linking words, vocabulary range, sentence variety and common mistakes. It cannot read your ideas or catch every grammar error, so a real examiner may give a different band. Use it to compare your own essays over time.</p>';
    out.innerHTML = h;
    out.classList.add("show");
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  btn.addEventListener("click", function () {
    if (words(area.value).length < 50) {
      out.innerHTML = "<p>Write at least 50 words first, then press the button again.</p>";
      out.classList.add("show");
      return;
    }
    render(analyse(area.value, promptBox ? promptBox.textContent : ""));
  });

  window.NavoEssay = { analyse: analyse };
})();
