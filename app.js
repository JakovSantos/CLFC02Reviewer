(function () {
  "use strict";

  var SETS = window.QUESTION_SETS;
  var DOMAINS = window.DOMAINS;
  var LETTERS = "ABCDE";
  var EXAM_SECONDS = 90 * 60; // real CLF-C02 exam: 90 minutes, 65 questions
  var PASS_SCORE = 700;

  var app = document.getElementById("app");
  var modal = document.getElementById("modal");
  var state = null;
  var timerHandle = null;

  // ---------- helpers ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function rich(s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }
  function isMulti(q) { return q.a.length > 1; }
  function sameSet(a, b) {
    if (!a || a.length !== b.length) return false;
    var x = a.slice().sort(), y = b.slice().sort();
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  function store(key, val) {
    try {
      if (val === undefined) { var v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }
  function scaled(correct, total) {
    // AWS does not publish its exact scaling; this is a linear estimate on the 100-1000 scale.
    return Math.round(100 + 900 * (correct / total));
  }
  function stopTimer() { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } }
  function scrollTop() { window.scrollTo(0, 0); }

  window.appModal = function (html, setup) {
    showModal(html);
    setup(modal.querySelector(".modal-box"), hideModal);
  };
  function openReviewerView() {
    stopTimer();
    state = { mode: "reviewer" };
    app.classList.add("wide");
    window.openReviewer(app, renderHome);
  }

  function showModal(html) { modal.innerHTML = '<div class="modal-box">' + html + "</div>"; modal.classList.remove("hidden"); }
  function hideModal() { modal.classList.add("hidden"); modal.innerHTML = ""; }

  // ---------- home ----------
  function renderHome() {
    stopTimer();
    if (window.closeReviewer) window.closeReviewer();
    app.classList.remove("wide");
    state = null;
    var html = '<h1>Practice exams</h1>' +
      '<p class="muted">12 sets of 65 questions, weighted like the real exam: Cloud Concepts 24%, Security and Compliance 30%, Cloud Technology and Services 34%, Billing, Pricing and Support 12%.</p>' +
      '<div class="card small muted"><strong>Review</strong>: answer, submit, and see the explanation right away. ' +
      '<strong>Timed exam</strong>: 65 questions in 90 minutes with an estimated score. ' +
      '<strong>Flashcards</strong>: flip through questions and answers.</div>' +
      '<div class="card rv-promo"><div><h3>Interactive reviewer</h3>' +
      '<p class="small muted">38-page complete reviewer, comparison guide, and 60-item mock exam in a flipbook. Highlight or bold text, tick mock exam answers, and print or save it as a PDF.</p></div>' +
      '<button class="btn primary" id="openRv">Open reviewer</button></div>' +
      '<div class="grid">';
    SETS.forEach(function (set, i) {
      var best = store("clf_best_" + set.id);
      html += '<div class="card set-card">' +
        "<h3>Set " + (set.id < 10 ? "0" : "") + set.id + "</h3>" +
        '<div class="meta">' + set.questions.length + " questions" +
        (best ? ' · Best exam: <strong>' + best.score + "</strong> (" + (best.score >= PASS_SCORE ? "Pass" : "Fail") + ")" : "") + "</div>" +
        '<div class="btns">' +
        '<button class="btn primary" data-act="review" data-set="' + i + '">Review mode</button>' +
        '<button class="btn dark" data-act="exam" data-set="' + i + '">Timed exam</button>' +
        '<button class="btn" data-act="flash" data-set="' + i + '">Flashcards</button>' +
        "</div></div>";
    });
    html += "</div>";
    app.innerHTML = html;
    document.getElementById("openRv").onclick = openReviewerView;
    app.querySelectorAll("button[data-act]").forEach(function (b) {
      b.onclick = function () {
        var idx = +b.dataset.set;
        if (b.dataset.act === "review") startReview(idx);
        else if (b.dataset.act === "exam") confirmExam(idx);
        else startFlash(idx);
      };
    });
    scrollTop();
  }

  // ---------- review mode ----------
  function startReview(setIdx, opts) {
    opts = opts || {};
    var set = SETS[setIdx];
    state = {
      mode: "review",
      setIdx: setIdx,
      qs: opts.qs || set.questions,
      i: opts.i || 0,
      sel: opts.sel || {},
      done: opts.done || {},
      fromExam: !!opts.fromExam
    };
    renderReview();
  }

  function renderReview() {
    var s = state, q = s.qs[s.i], set = SETS[s.setIdx];
    var submitted = !!s.done[s.i];
    var chosen = s.sel[s.i] || [];
    var right = 0, wrong = 0;
    Object.keys(s.done).forEach(function (k) {
      if (sameSet(s.sel[k], s.qs[k].a)) right++; else wrong++;
    });

    var html = '<div class="status-bar">' +
      '<div><strong>Set ' + set.id + "</strong> · " + (s.fromExam ? "Exam review" : "Review mode") + '</div>' +
      '<div class="row"><span class="pill green">' + right + ' right</span><span class="pill red">' + wrong + ' wrong</span>' +
      '<span class="pill">' + Object.keys(s.done).length + "/" + s.qs.length + " answered</span></div></div>";

    html += '<div class="card">' +
      '<div class="row spread"><span class="muted small">Question ' + (s.i + 1) + " of " + s.qs.length + "</span>" +
      '<span class="pill">' + esc(DOMAINS[q.d]) + "</span></div>" +
      '<div class="question-text">' + esc(q.q) + "</div>" +
      (isMulti(q) && !submitted ? '<p class="small muted">Choose 2 answers.</p>' : "") +
      '<div class="options">';

    q.o.forEach(function (opt, j) {
      var cls = "option";
      if (submitted) {
        if (q.a.indexOf(j) >= 0) cls += " correct";
        else if (chosen.indexOf(j) >= 0) cls += " wrong";
      } else if (chosen.indexOf(j) >= 0) cls += " selected";
      html += '<button class="' + cls + '" data-opt="' + j + '"' + (submitted ? " disabled" : "") + '>' +
        '<span class="letter">' + LETTERS[j] + "</span><span>" + esc(opt) + "</span></button>";
    });
    html += "</div>";

    if (submitted) {
      var ok = sameSet(chosen, q.a);
      var correctText = q.a.map(function (k) { return LETTERS[k] + ". " + esc(q.o[k]); }).join("<br>");
      html += '<div class="explain">' +
        '<div class="verdict ' + (ok ? "ok" : "bad") + '">' + (ok ? "Correct!" : (chosen.length ? "Not quite." : "Not answered.")) + "</div>" +
        "<div><strong>Correct answer" + (isMulti(q) ? "s" : "") + ":</strong><br>" + correctText + "</div>" +
        "<h4>In short</h4><div class=\"in-short\">" + rich(q.short) + "</div>";
      if (q.why.length) {
        html += "<h4>Why it is correct</h4><ul>" + q.why.map(function (w) { return "<li>" + rich(w) + "</li>"; }).join("") + "</ul>";
      }
      html += "<h4>Why the other options are wrong</h4><ul>" +
        q.wrong.map(function (w) { return "<li>" + rich(w) + "</li>"; }).join("") + "</ul></div>";
    }

    html += '<div class="nav-row">' +
      '<button class="btn" id="prevBtn"' + (s.i === 0 ? " disabled" : "") + ">Previous</button>" +
      (submitted || s.fromExam
        ? ""
        : '<button class="btn primary" id="submitBtn"' + (chosen.length === q.a.length ? "" : " disabled") + ">Submit answer</button>") +
      (s.i < s.qs.length - 1
        ? '<button class="btn dark" id="nextBtn">Next</button>'
        : '<button class="btn dark" id="finishBtn">' + (s.fromExam ? "Back to results" : "See summary") + "</button>") +
      "</div></div>";

    html += '<div class="card"><details class="navwrap"><summary>Jump to question</summary><div class="navigator">';
    s.qs.forEach(function (qq, k) {
      var c = "nav-dot";
      if (k === s.i) c += " current";
      if (s.done[k]) c += sameSet(s.sel[k], qq.a) ? " right" : " wrong";
      html += '<button class="' + c + '" data-jump="' + k + '">' + (k + 1) + "</button>";
    });
    html += "</div></details></div>" +
      '<div class="row"><button class="btn ghost" id="exitBtn">Exit to all sets</button></div>';

    app.innerHTML = html;

    app.querySelectorAll("[data-opt]").forEach(function (b) {
      b.onclick = function () {
        var j = +b.dataset.opt, cur = (s.sel[s.i] || []).slice();
        if (isMulti(q)) {
          var at = cur.indexOf(j);
          if (at >= 0) cur.splice(at, 1);
          else if (cur.length < q.a.length) cur.push(j);
          else { cur.shift(); cur.push(j); }
        } else cur = [j];
        s.sel[s.i] = cur;
        renderReview();
      };
    });
    var sb = document.getElementById("submitBtn");
    if (sb) sb.onclick = function () { s.done[s.i] = true; renderReview(); };
    document.getElementById("prevBtn").onclick = function () { s.i--; renderReview(); scrollTop(); };
    var nb = document.getElementById("nextBtn");
    if (nb) nb.onclick = function () { s.i++; renderReview(); scrollTop(); };
    var fb = document.getElementById("finishBtn");
    if (fb) fb.onclick = function () { s.fromExam ? renderExamResults(state.examResult) : renderReviewSummary(); };
    app.querySelectorAll("[data-jump]").forEach(function (b) {
      b.onclick = function () { s.i = +b.dataset.jump; renderReview(); scrollTop(); };
    });
    document.getElementById("exitBtn").onclick = renderHome;
  }

  function renderReviewSummary() {
    var s = state, set = SETS[s.setIdx], right = 0, wrongList = [], skipped = 0;
    s.qs.forEach(function (q, k) {
      if (!s.done[k]) { skipped++; return; }
      if (sameSet(s.sel[k], q.a)) right++; else wrongList.push(k);
    });
    var html = '<div class="card"><h2>Set ' + set.id + " review summary</h2>" +
      '<div class="row"><span class="pill green">' + right + ' right</span><span class="pill red">' + wrongList.length +
      ' wrong</span><span class="pill">' + skipped + " not answered</span></div>" +
      '<p class="small muted">Review mode is not graded. Use the timed exam for a predicted score.</p></div>';
    if (wrongList.length) {
      html += '<div class="card"><h2>Questions you got wrong</h2><ol class="list-wrong">';
      wrongList.forEach(function (k) {
        html += '<li><button class="linkish" data-jump="' + k + '">Question ' + (k + 1) + ": " +
          esc(s.qs[k].q.length > 110 ? s.qs[k].q.slice(0, 110) + "..." : s.qs[k].q) + "</button></li>";
      });
      html += "</ol></div>";
    }
    html += '<div class="row"><button class="btn primary" id="again">Restart this set</button>' +
      '<button class="btn" id="home">All sets</button></div>';
    app.innerHTML = html;
    app.querySelectorAll("[data-jump]").forEach(function (b) {
      b.onclick = function () { s.i = +b.dataset.jump; renderReview(); scrollTop(); };
    });
    document.getElementById("again").onclick = function () { startReview(s.setIdx); };
    document.getElementById("home").onclick = renderHome;
    scrollTop();
  }

  // ---------- timed exam ----------
  function confirmExam(setIdx) {
    showModal("<h2>Start timed exam?</h2>" +
      '<p class="small">Set ' + SETS[setIdx].id + ": 65 questions, 90 minutes, in random order. Answers are only checked when you submit, just like the real exam.</p>" +
      '<div class="row"><button class="btn dark" id="mGo">Start</button><button class="btn" id="mNo">Cancel</button></div>');
    document.getElementById("mGo").onclick = function () { hideModal(); startExam(setIdx); };
    document.getElementById("mNo").onclick = hideModal;
  }

  function startExam(setIdx) {
    state = {
      mode: "exam",
      setIdx: setIdx,
      qs: shuffle(SETS[setIdx].questions),
      i: 0,
      sel: {},
      flags: {},
      endAt: Date.now() + EXAM_SECONDS * 1000,
      started: Date.now()
    };
    stopTimer();
    timerHandle = setInterval(tick, 1000);
    renderExam();
  }

  function remaining() { return Math.max(0, Math.round((state.endAt - Date.now()) / 1000)); }

  function tick() {
    if (!state || state.mode !== "exam") return stopTimer();
    var r = remaining(), el = document.getElementById("timer");
    if (el) { el.textContent = fmtTime(r); el.classList.toggle("low", r <= 300); }
    if (r <= 0) { stopTimer(); finishExam(true); }
  }

  function renderExam() {
    var s = state, q = s.qs[s.i], chosen = s.sel[s.i] || [];
    var answered = Object.keys(s.sel).filter(function (k) { return s.sel[k] && s.sel[k].length; }).length;
    var html = '<div class="status-bar">' +
      "<div><strong>Set " + SETS[s.setIdx].id + "</strong> · Timed exam</div>" +
      '<div class="row"><span class="pill">' + answered + "/" + s.qs.length + ' answered</span>' +
      '<span class="timer" id="timer">' + fmtTime(remaining()) + "</span></div></div>";

    html += '<div class="card"><div class="row spread"><span class="muted small">Question ' + (s.i + 1) + " of " + s.qs.length + "</span>" +
      '<button class="btn ghost small" id="flagBtn">' + (s.flags[s.i] ? "Unflag" : "Flag for review") + "</button></div>" +
      '<div class="question-text">' + esc(q.q) + "</div>" +
      (isMulti(q) ? '<p class="small muted">Choose 2 answers.</p>' : "") + '<div class="options">';
    q.o.forEach(function (opt, j) {
      html += '<button class="option' + (chosen.indexOf(j) >= 0 ? " selected" : "") + '" data-opt="' + j + '">' +
        '<span class="letter">' + LETTERS[j] + "</span><span>" + esc(opt) + "</span></button>";
    });
    html += '</div><div class="nav-row">' +
      '<button class="btn" id="prevBtn"' + (s.i === 0 ? " disabled" : "") + ">Previous</button>" +
      (s.i < s.qs.length - 1 ? '<button class="btn dark" id="nextBtn">Next</button>' : "") +
      '<button class="btn primary" id="endBtn">Submit exam</button></div></div>';

    html += '<div class="card"><details class="navwrap" open><summary>Question navigator</summary>' +
      '<p class="small muted">Blue = answered, orange dot = flagged.</p><div class="navigator">';
    s.qs.forEach(function (qq, k) {
      var c = "nav-dot";
      if (k === s.i) c += " current";
      if (s.sel[k] && s.sel[k].length) c += " answered";
      if (s.flags[k]) c += " flagged";
      html += '<button class="' + c + '" data-jump="' + k + '">' + (k + 1) + "</button>";
    });
    html += "</div></details></div>";
    app.innerHTML = html;

    app.querySelectorAll("[data-opt]").forEach(function (b) {
      b.onclick = function () {
        var j = +b.dataset.opt, cur = (s.sel[s.i] || []).slice();
        if (isMulti(q)) {
          var at = cur.indexOf(j);
          if (at >= 0) cur.splice(at, 1);
          else if (cur.length < q.a.length) cur.push(j);
          else { cur.shift(); cur.push(j); }
        } else cur = [j];
        s.sel[s.i] = cur;
        renderExam();
      };
    });
    document.getElementById("flagBtn").onclick = function () { s.flags[s.i] = !s.flags[s.i]; renderExam(); };
    document.getElementById("prevBtn").onclick = function () { s.i--; renderExam(); scrollTop(); };
    var nb = document.getElementById("nextBtn");
    if (nb) nb.onclick = function () { s.i++; renderExam(); scrollTop(); };
    document.getElementById("endBtn").onclick = function () {
      var left = s.qs.length - answered, flagged = Object.keys(s.flags).filter(function (k) { return s.flags[k]; }).length;
      showModal("<h2>Submit exam?</h2><p class=\"small\">" +
        (left ? "<strong>" + left + " question(s) are unanswered</strong> and will be marked wrong. " : "All questions are answered. ") +
        (flagged ? flagged + " question(s) are flagged for review." : "") + "</p>" +
        '<div class="row"><button class="btn primary" id="mGo">Submit</button><button class="btn" id="mNo">Keep working</button></div>');
      document.getElementById("mGo").onclick = function () { hideModal(); finishExam(false); };
      document.getElementById("mNo").onclick = hideModal;
    };
    app.querySelectorAll("[data-jump]").forEach(function (b) {
      b.onclick = function () { s.i = +b.dataset.jump; renderExam(); scrollTop(); };
    });
  }

  function finishExam(timedOut) {
    stopTimer();
    var s = state, correct = 0, dom = {};
    Object.keys(DOMAINS).forEach(function (d) { dom[d] = { right: 0, total: 0 }; });
    s.qs.forEach(function (q, k) {
      var ok = sameSet(s.sel[k], q.a);
      dom[q.d].total++;
      if (ok) { correct++; dom[q.d].right++; }
    });
    var result = {
      setIdx: s.setIdx,
      qs: s.qs,
      sel: s.sel,
      correct: correct,
      total: s.qs.length,
      score: scaled(correct, s.qs.length),
      dom: dom,
      used: Math.min(EXAM_SECONDS, Math.round((Date.now() - s.started) / 1000)),
      timedOut: timedOut
    };
    var key = "clf_best_" + SETS[s.setIdx].id, best = store(key);
    if (!best || result.score > best.score) store(key, { score: result.score });
    renderExamResults(result);
  }

  function renderExamResults(r) {
    stopTimer();
    state = { mode: "results", examResult: r };
    var pass = r.score >= PASS_SCORE;
    var html = '<div class="card">' +
      (r.timedOut ? '<p class="pill orange">Time is up. Your exam was submitted automatically.</p>' : "") +
      "<h2>Set " + SETS[r.setIdx].id + " exam result</h2>" +
      '<div class="score-big ' + (pass ? "result-pass" : "result-fail") + '">' + (pass ? "PASS" : "FAIL") + "</div>" +
      '<p>Estimated scaled score: <strong>' + r.score + " / 1000</strong> (passing score: " + PASS_SCORE + ")</p>" +
      '<p class="muted small">' + r.correct + " of " + r.total + " correct (" + Math.round((r.correct / r.total) * 100) +
      "%) · Time used: " + fmtTime(r.used) + "</p>" +
      '<p class="muted small">AWS does not publish how raw answers convert to the 100 to 1000 scale, so this is an estimate. On the real exam, 15 of the 65 questions are unscored.</p></div>';

    html += '<div class="card"><h2>Performance by domain</h2><table><tr><th>Domain</th><th>Score</th><th></th><th>Result</th></tr>';
    Object.keys(DOMAINS).forEach(function (d) {
      var x = r.dom[d], pct = x.total ? Math.round((x.right / x.total) * 100) : 0;
      html += "<tr><td>" + esc(DOMAINS[d]) + "</td><td>" + x.right + "/" + x.total + "</td>" +
        '<td><div class="bar"><span style="width:' + pct + '%"></span></div></td>' +
        '<td><span class="pill ' + (pct >= 70 ? "green" : "red") + '">' + (pct >= 70 ? "Meets competencies" : "Needs improvement") + "</span></td></tr>";
    });
    html += '</table><p class="small muted">Like the real score report, this shows whether you meet the competencies for each domain.</p></div>';

    html += '<div class="row"><button class="btn primary" id="rev">Review my answers</button>' +
      '<button class="btn dark" id="retake">Retake exam</button><button class="btn" id="home">All sets</button></div>';
    app.innerHTML = html;
    document.getElementById("rev").onclick = function () {
      var done = {};
      r.qs.forEach(function (_, k) { done[k] = true; });
      startReview(r.setIdx, { qs: r.qs, sel: r.sel, done: done, fromExam: true });
      state.examResult = r;
    };
    document.getElementById("retake").onclick = function () { confirmExam(r.setIdx); };
    document.getElementById("home").onclick = renderHome;
    scrollTop();
  }

  // ---------- flashcards ----------
  function startFlash(setIdx) {
    state = { mode: "flash", setIdx: setIdx, qs: SETS[setIdx].questions.slice(), i: 0, flipped: false, known: {} };
    renderFlash();
  }

  function renderFlash() {
    var s = state, q = s.qs[s.i];
    var knownCount = Object.keys(s.known).filter(function (k) { return s.known[k]; }).length;
    var html = '<div class="status-bar"><div><strong>Set ' + SETS[s.setIdx].id + "</strong> · Flashcards</div>" +
      '<div class="row"><span class="pill">Card ' + (s.i + 1) + " of " + s.qs.length + '</span><span class="pill green">' +
      knownCount + " known</span></div></div>";

    html += '<div class="card flashcard' + (s.flipped ? " back" : "") + '" id="card">';
    if (!s.flipped) {
      html += '<div class="side-label">Question · tap to flip</div><div class="question-text">' + esc(q.q) + "</div><ol type=\"A\">" +
        q.o.map(function (o) { return "<li>" + esc(o) + "</li>"; }).join("") + "</ol>";
    } else {
      html += '<div class="side-label">Answer · tap to flip back</div><div class="answer-line">' +
        q.a.map(function (k) { return LETTERS[k] + ". " + esc(q.o[k]); }).join("<br>") + "</div>" +
        '<div class="in-short">' + rich(q.short) + "</div>";
    }
    html += "</div>";

    html += '<div class="nav-row"><button class="btn" id="prevBtn"' + (s.i === 0 ? " disabled" : "") + ">Previous</button>" +
      '<button class="btn primary" id="flipBtn">' + (s.flipped ? "Show question" : "Show answer") + "</button>" +
      '<button class="btn dark" id="nextBtn"' + (s.i === s.qs.length - 1 ? " disabled" : "") + ">Next</button></div>" +
      '<div class="nav-row"><button class="btn" id="knowBtn">' + (s.known[s.i] ? "Marked as known" : "I know this") + "</button>" +
      '<button class="btn" id="shufBtn">Shuffle cards</button><button class="btn ghost" id="exitBtn">Exit to all sets</button></div>' +
      '<p class="small muted">Keyboard: Space to flip, left and right arrows to move.</p>';
    app.innerHTML = html;

    function flip() { s.flipped = !s.flipped; renderFlash(); }
    document.getElementById("card").onclick = flip;
    document.getElementById("flipBtn").onclick = flip;
    document.getElementById("prevBtn").onclick = function () { s.i--; s.flipped = false; renderFlash(); };
    document.getElementById("nextBtn").onclick = function () { s.i++; s.flipped = false; renderFlash(); };
    document.getElementById("knowBtn").onclick = function () { s.known[s.i] = !s.known[s.i]; renderFlash(); };
    document.getElementById("shufBtn").onclick = function () {
      s.qs = shuffle(s.qs); s.i = 0; s.flipped = false; s.known = {}; renderFlash();
    };
    document.getElementById("exitBtn").onclick = renderHome;
  }

  document.addEventListener("keydown", function (e) {
    if (!state || state.mode !== "flash" || !modal.classList.contains("hidden")) return;
    if (e.key === " ") { e.preventDefault(); state.flipped = !state.flipped; renderFlash(); }
    else if (e.key === "ArrowRight" && state.i < state.qs.length - 1) { state.i++; state.flipped = false; renderFlash(); }
    else if (e.key === "ArrowLeft" && state.i > 0) { state.i--; state.flipped = false; renderFlash(); }
  });

  window.addEventListener("beforeunload", function (e) {
    if (state && state.mode === "exam") { e.preventDefault(); e.returnValue = ""; }
  });

  document.getElementById("homeLink").onclick = function (e) {
    e.preventDefault();
    if (state && state.mode === "exam") {
      showModal("<h2>Leave the exam?</h2><p class=\"small\">Your progress in this exam will be lost.</p>" +
        '<div class="row"><button class="btn danger" id="mGo">Leave</button><button class="btn" id="mNo">Stay</button></div>');
      document.getElementById("mGo").onclick = function () { hideModal(); renderHome(); };
      document.getElementById("mNo").onclick = hideModal;
    } else renderHome();
  };

  document.getElementById("rvLink").onclick = function (e) {
    e.preventDefault();
    if (state && state.mode === "exam") {
      showModal("<h2>Leave the exam?</h2><p class=\"small\">Your progress in this exam will be lost.</p>" +
        '<div class="row"><button class="btn danger" id="mGo">Leave</button><button class="btn" id="mNo">Stay</button></div>');
      document.getElementById("mGo").onclick = function () { hideModal(); openReviewerView(); };
      document.getElementById("mNo").onclick = hideModal;
    } else openReviewerView();
  };

  renderHome();
})();
