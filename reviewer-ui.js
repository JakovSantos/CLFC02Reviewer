(function () {
  "use strict";

  var R = window.REVIEWER;
  var PT = 4 / 3; // CSS px per pt
  var PAGE_W = R.w * PT, PAGE_H = R.h * PT;
  var KEY = "rv_v" + R.version + "_";
  var rv = null; // reviewer state
  var lastRange = null;

  function store(key, val) {
    try {
      if (val === undefined) { var v = localStorage.getItem(KEY + key); return v ? JSON.parse(v) : null; }
      if (val === null) localStorage.removeItem(KEY + key);
      else localStorage.setItem(KEY + key, JSON.stringify(val));
    } catch (e) { return null; }
  }

  function pageHtml(n) {
    var saved = store("p" + n);
    if (!saved) return R.pages[n];
    // replace only the text layer with the user's marked-up version
    return R.pages[n].replace(/<div class="rv-text">[\s\S]*?<\/div><div class="rv-over">/, function () {
      return '<div class="rv-text">' + saved + '</div><div class="rv-over">';
    });
  }

  function fitLines(root) {
    root.querySelectorAll(".ln").forEach(function (ln) {
      var target = parseFloat(ln.dataset.w) * PT;
      ln.style.transform = "";
      var natural = ln.scrollWidth;
      var k = natural > target * 1.01 && natural > 0 ? target / natural : 1;
      var base = ln.classList.contains("ctr") ? "translateX(-50%) " : "";
      ln.style.transform = base + (k < 1 ? "scaleX(" + k.toFixed(4) + ")" : "");
    });
  }

  function restoreInputs(root) {
    var vals = store("inputs") || {};
    root.querySelectorAll("input.rv-in").forEach(function (inp) {
      if (inp.type === "radio") inp.checked = vals[inp.name] === inp.value;
      else inp.checked = !!vals[inp.name];
    });
  }

  function buildPage(n) {
    var el = document.createElement("div");
    el.className = "rv-page";
    el.dataset.page = n;
    el.innerHTML = pageHtml(n);
    return el;
  }

  // ---------- layout ----------
  function isSpread() { return window.innerWidth >= 1100; }
  function visiblePages() {
    if (rv.spread) {
      var start = rv.i - (rv.i % 2);
      return start + 1 < R.pages.length ? [start, start + 1] : [start];
    }
    return [rv.i];
  }

  function scale() {
    var avail = Math.min(window.innerWidth, document.documentElement.clientWidth) - 24;
    var need = rv.spread ? PAGE_W * 2 + 8 : PAGE_W;
    var s = Math.min(avail / need, rv.spread ? 1.15 : 1.6);
    return s * rv.zoom;
  }

  function render(direction) {
    var stage = document.getElementById("rvStage");
    if (!stage) return;
    rv.spread = isSpread();
    var s = scale();
    stage.innerHTML = "";
    var pages = visiblePages();
    pages.forEach(function (n, idx) {
      var frame = document.createElement("div");
      frame.className = "rv-frame";
      frame.style.width = PAGE_W * s + "px";
      frame.style.height = PAGE_H * s + "px";
      var pg = buildPage(n);
      pg.style.transform = "scale(" + s + ")";
      frame.appendChild(pg);
      if (direction) frame.classList.add(direction === "next" ? "turn-next" : "turn-prev");
      stage.appendChild(frame);
      fitLines(pg);
      restoreInputs(pg);
    });
    var label = pages.length > 1 ? "Pages " + (pages[0] + 1) + "-" + (pages[1] + 1) : "Page " + (pages[0] + 1);
    document.getElementById("rvPageLabel").textContent = label + " of " + R.pages.length;
    document.getElementById("rvPageInput").value = pages[0] + 1;
    document.getElementById("rvPrev").disabled = pages[0] === 0;
    document.getElementById("rvNext").disabled = pages[pages.length - 1] >= R.pages.length - 1;
    var tocSel = document.getElementById("rvToc"), best = 0;
    R.toc.forEach(function (t, k) { if (t.page <= pages[pages.length - 1]) best = k; });
    tocSel.value = String(best);
    store("last", rv.i);
  }

  function go(n, scrollY) {
    n = Math.max(0, Math.min(R.pages.length - 1, n));
    var before = visiblePages()[0];
    rv.i = n;
    var after = visiblePages()[0];
    if (before !== after) render(after > before ? "next" : "prev");
    if (scrollY !== undefined) {
      var frame = document.querySelector('.rv-page[data-page="' + n + '"]');
      if (frame) {
        var top = frame.getBoundingClientRect().top + window.scrollY + scrollY * PT * scale() - 80;
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      }
    } else {
      var st = document.getElementById("rvStage");
      if (st) window.scrollTo(0, st.getBoundingClientRect().top + window.scrollY - 70);
    }
  }
  function step(dir) {
    var pages = visiblePages();
    if (dir > 0) go(pages[pages.length - 1] + 1);
    else go(pages[0] - (rv.spread ? 2 : 1));
  }

  // ---------- highlighting ----------
  function textNodesIn(range) {
    var root = range.commonAncestorContainer;
    if (root.nodeType === 3) root = root.parentNode;
    var nodes = [];
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var node;
    while ((node = walker.nextNode())) {
      if (!range.intersectsNode(node)) continue;
      if (!node.parentNode.closest || !node.parentNode.closest(".rv-text")) continue;
      nodes.push(node);
    }
    return nodes;
  }

  function savePage(pageEl) {
    var t = pageEl.querySelector(".rv-text");
    store("p" + pageEl.dataset.page, t.innerHTML);
  }

  function currentRange() {
    var sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      var r = sel.getRangeAt(0);
      var a = r.commonAncestorContainer;
      var el = a.nodeType === 3 ? a.parentNode : a;
      if (el.closest && (el.closest(".rv-text") || el.closest("#rvStage"))) return r;
    }
    return lastRange;
  }

  function flash(msg) {
    var t = document.getElementById("rvToast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(flash.h);
    flash.h = setTimeout(function () { t.classList.remove("show"); }, 1800);
  }

  function applyMark(kind) {
    var range = currentRange();
    if (!range) { flash("Select some text in the reviewer first."); return; }
    var nodes = textNodesIn(range), touched = {};
    nodes.forEach(function (node) {
      var start = node === range.startContainer ? range.startOffset : 0;
      var end = node === range.endContainer ? range.endOffset : node.length;
      if (end <= start) return;
      if (!node.data.slice(start, end).trim()) return;
      var target = node;
      if (start > 0) target = target.splitText(start);
      if (end - start < target.length) target.splitText(end - start);
      var w;
      if (kind === "bold") { w = document.createElement("b"); w.className = "u-mark u-b"; }
      else { w = document.createElement("mark"); w.className = "u-mark u-hl u-" + kind; }
      target.parentNode.insertBefore(w, target);
      w.appendChild(target);
      var pg = w.closest(".rv-page");
      if (pg) touched[pg.dataset.page] = pg;
    });
    finish(touched);
  }

  function clearMarks() {
    var range = currentRange();
    if (!range) { flash("Select the marked text you want to clear."); return; }
    var touched = {};
    document.querySelectorAll("#rvStage .u-mark").forEach(function (m) {
      if (!range.intersectsNode(m)) return;
      var pg = m.closest(".rv-page");
      var parent = m.parentNode;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
      parent.normalize();
      if (pg) touched[pg.dataset.page] = pg;
    });
    finish(touched);
  }

  function finish(touched) {
    Object.keys(touched).forEach(function (k) { savePage(touched[k]); fitLines(touched[k]); });
    var sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    lastRange = null;
    if (!Object.keys(touched).length) flash("Nothing to change in that selection.");
  }

  function resetPages(all) {
    var msg = all ? "Remove all your highlights, bold marks, and ticked answers on every page?" :
      "Remove your highlights and bold marks on the page(s) you are viewing?";
    window.appModal("<h2>Clear marks?</h2><p class=\"small\">" + msg + "</p>" +
      '<div class="row"><button class="btn danger" id="mGo">Clear</button><button class="btn" id="mNo">Cancel</button></div>',
      function (box, close) {
        box.querySelector("#mGo").onclick = function () {
          if (all) { R.pages.forEach(function (_, n) { store("p" + n, null); }); store("inputs", null); }
          else visiblePages().forEach(function (n) { store("p" + n, null); });
          close(); render();
        };
        box.querySelector("#mNo").onclick = close;
      });
  }

  // ---------- print ----------
  function printAll() {
    var area = document.getElementById("printArea");
    if (!area) { area = document.createElement("form"); area.id = "printArea"; document.body.appendChild(area); }
    area.innerHTML = "";
    area.className = "preparing";
    for (var n = 0; n < R.pages.length; n++) {
      var pg = buildPage(n);
      area.appendChild(pg);
    }
    fitLines(area);
    restoreInputs(area);
    area.querySelectorAll("input.rv-in").forEach(function (inp) { if (inp.checked) inp.setAttribute("checked", "checked"); });
    area.className = "";
    document.body.classList.add("printing");
    var done = function () {
      document.body.classList.remove("printing");
      area.innerHTML = "";
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    setTimeout(function () { window.print(); }, 50);
  }

  // ---------- events ----------
  function onSelection() {
    if (!rv) return;
    var sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      var r = sel.getRangeAt(0), a = r.commonAncestorContainer;
      var el = a.nodeType === 3 ? a.parentNode : a;
      if (el.closest && el.closest("#rvStage")) lastRange = r.cloneRange();
    }
  }
  function onKey(e) {
    if (!rv || e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
  }
  var resizeT;
  function onResize() { if (!rv) return; clearTimeout(resizeT); resizeT = setTimeout(function () { render(); }, 150); }

  var touchX = null, touchT = 0;
  function onTouchStart(e) { if (e.touches.length === 1) { touchX = e.touches[0].clientX; touchT = Date.now(); } }
  function onTouchEnd(e) {
    if (touchX === null || rv.zoom > 1) return;
    var dx = e.changedTouches[0].clientX - touchX, dt = Date.now() - touchT;
    touchX = null;
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    if (Math.abs(dx) > 60 && dt < 450) step(dx < 0 ? 1 : -1);
  }

  document.addEventListener("selectionchange", onSelection);
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);

  // ---------- open / close ----------
  window.closeReviewer = function () { rv = null; lastRange = null; };

  window.openReviewer = function (app, onExit) {
    var last = store("last");
    rv = { i: typeof last === "number" ? last : 0, zoom: 1, spread: isSpread() };
    var tocOpts = R.toc.map(function (t, k) {
      return '<option value="' + k + '">' + t.title.replace(/[<>&]/g, "") + " (p. " + (t.page + 1) + ")</option>";
    }).join("");
    app.innerHTML =
      '<div class="rv-head"><div><h1>Interactive reviewer</h1>' +
      '<p class="muted small">Complete reviewer, comparison guide, and 60-item mock exam. Select text to highlight or bold it. Your marks and ticked answers are saved in this browser.</p></div>' +
      '<button class="btn ghost" id="rvExit">Back to practice sets</button></div>' +
      '<div class="rv-toolbar" id="rvToolbar">' +
      '<div class="rv-group"><button class="btn" id="rvPrev">Previous</button>' +
      '<span class="rv-label" id="rvPageLabel"></span>' +
      '<button class="btn dark" id="rvNext">Next</button></div>' +
      '<div class="rv-group"><label class="small muted" for="rvPageInput">Go to</label>' +
      '<input id="rvPageInput" type="number" min="1" max="' + R.pages.length + '" class="rv-num">' +
      '<select id="rvToc" class="rv-select">' + tocOpts + "</select></div>" +
      '<div class="rv-group"><button class="btn rv-tool" data-mark="yellow" title="Highlight yellow"><span class="sw sw-yellow"></span>Highlight</button>' +
      '<button class="btn rv-tool" data-mark="green" title="Highlight green"><span class="sw sw-green"></span></button>' +
      '<button class="btn rv-tool" data-mark="pink" title="Highlight pink"><span class="sw sw-pink"></span></button>' +
      '<button class="btn rv-tool" data-mark="bold" title="Bold"><b>B</b> Bold</button>' +
      '<button class="btn rv-tool" id="rvClear" title="Remove marks from selected text">Clear selection</button></div>' +
      '<div class="rv-group"><button class="btn" id="rvZoomOut" title="Zoom out">-</button>' +
      '<button class="btn" id="rvZoomIn" title="Zoom in">+</button>' +
      '<button class="btn" id="rvReset">Clear page marks</button>' +
      '<button class="btn primary" id="rvPrint">Print / Save PDF</button></div></div>' +
      '<form class="rv-stage" id="rvStage" onsubmit="return false"></form>' +
      '<div class="rv-bottom"><button class="btn" id="rvPrev2">Previous</button><button class="btn dark" id="rvNext2">Next</button>' +
      '<button class="btn ghost small" id="rvResetAll">Clear all my marks</button></div>' +
      '<div class="rv-toast" id="rvToast"></div>';

    document.getElementById("rvExit").onclick = function () { window.closeReviewer(); onExit(); };
    document.getElementById("rvPrev").onclick = function () { step(-1); };
    document.getElementById("rvNext").onclick = function () { step(1); };
    document.getElementById("rvPrev2").onclick = function () { step(-1); };
    document.getElementById("rvNext2").onclick = function () { step(1); };
    document.getElementById("rvPageInput").onchange = function () { go(parseInt(this.value, 10) - 1 || 0); };
    document.getElementById("rvToc").onchange = function () { go(R.toc[+this.value].page); };
    document.getElementById("rvZoomIn").onclick = function () { rv.zoom = Math.min(2.5, rv.zoom + 0.25); render(); };
    document.getElementById("rvZoomOut").onclick = function () { rv.zoom = Math.max(0.5, rv.zoom - 0.25); render(); };
    document.getElementById("rvReset").onclick = function () { resetPages(false); };
    document.getElementById("rvResetAll").onclick = function () { resetPages(true); };
    document.getElementById("rvPrint").onclick = printAll;
    document.querySelectorAll(".rv-tool").forEach(function (b) {
      // keep the text selection when pressing a tool button
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.onclick = function () { if (b.id === "rvClear") clearMarks(); else applyMark(b.dataset.mark); };
    });

    var stage = document.getElementById("rvStage");
    stage.addEventListener("click", function (e) {
      var a = e.target.closest("a.rv-link");
      if (a && a.dataset.page !== undefined) { e.preventDefault(); go(+a.dataset.page, parseFloat(a.dataset.y) || 0); }
    });
    stage.addEventListener("change", function (e) {
      var inp = e.target;
      if (!inp.classList || !inp.classList.contains("rv-in")) return;
      var vals = store("inputs") || {};
      if (inp.type === "radio") vals[inp.name] = inp.value; else vals[inp.name] = inp.checked;
      store("inputs", vals);
    });
    stage.addEventListener("touchstart", onTouchStart, { passive: true });
    stage.addEventListener("touchend", onTouchEnd, { passive: true });

    render();
    window.scrollTo(0, 0);
  };
})();
