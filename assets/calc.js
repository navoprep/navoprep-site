/* NavoPrep: the Desmos graphing calculator in a movable panel, for SAT Math.
   It loads Desmos's own digital SAT practice calculator, so students practise with the same tool as on test day. */
(function () {
  "use strict";
  var SRC = "https://www.desmos.com/testing/cb-digital-sat/graphing";
  var panel = null, frame = null, btn = null, isOpen = false;

  function narrow() { return window.matchMedia("(max-width: 700px)").matches; }

  function build() {
    panel = document.createElement("aside");
    panel.className = "calc-panel";
    panel.id = "calc-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Desmos graphing calculator");
    panel.innerHTML =
      '<div class="calc-head"><span class="calc-name">Desmos graphing calculator</span>' +
      '<span class="calc-tools"><button type="button" class="calc-size">Expand</button>' +
      '<button type="button" class="calc-close">Close</button></span></div>' +
      '<div class="calc-body"></div>' +
      '<p class="calc-foot">Calculator not showing? <a href="' + SRC + '" target="_blank" rel="noopener">Open it in a new tab</a>.</p>';
    document.body.appendChild(panel);
    panel.querySelector(".calc-close").addEventListener("click", hide);
    panel.querySelector(".calc-size").addEventListener("click", function () {
      var big = panel.classList.toggle("big");
      this.textContent = big ? "Shrink" : "Expand";
      panel.style.width = ""; panel.style.height = "";
      if (!narrow()) keepInside();
    });
    dragByHead(panel.querySelector(".calc-head"));
    window.addEventListener("resize", function () { if (isOpen && !narrow()) keepInside(); });
  }

  /* Move the panel by its title bar on wide screens. On phones it stays docked at the bottom. */
  function dragByHead(head) {
    var sx = 0, sy = 0, ox = 0, oy = 0, on = false;
    head.addEventListener("pointerdown", function (e) {
      if (narrow() || e.target.closest("button")) return;
      var r = panel.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; on = true;
      panel.style.left = ox + "px"; panel.style.top = oy + "px"; panel.style.right = "auto";
      panel.classList.add("dragging");
      head.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    head.addEventListener("pointermove", function (e) {
      if (!on) return;
      panel.style.left = (ox + e.clientX - sx) + "px";
      panel.style.top = (oy + e.clientY - sy) + "px";
    });
    function stop() { if (!on) return; on = false; panel.classList.remove("dragging"); keepInside(); }
    head.addEventListener("pointerup", stop);
    head.addEventListener("pointercancel", stop);
  }

  /* After a drag or a size change, pull the panel back so it fits on the screen. */
  function keepInside() {
    if (!panel.style.left) return;
    var r = panel.getBoundingClientRect();
    var x = Math.max(8, Math.min(r.left, window.innerWidth - r.width - 8));
    var y = Math.max(8, Math.min(r.top, window.innerHeight - r.height - 8));
    panel.style.left = x + "px"; panel.style.top = y + "px";
  }

  function show() {
    if (!panel) build();
    if (!frame) {
      frame = document.createElement("iframe");
      frame.src = SRC;
      frame.title = "Desmos graphing calculator";
      frame.setAttribute("allow", "clipboard-read; clipboard-write");
      panel.querySelector(".calc-body").appendChild(frame);
    }
    panel.hidden = false;
    isOpen = true;
    sync();
  }
  /* Closing only hides the panel, so the graphs and expressions are still there next time. */
  function hide() {
    if (panel) panel.hidden = true;
    isOpen = false;
    sync();
  }
  function sync() {
    if (!btn) return;
    btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    btn.textContent = isOpen ? "Hide calculator" : "Calculator";
  }

  window.NavoCalc = {
    /* Put the Calculator button into a test bar. */
    attach: function (bar) {
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "calc-btn";
        btn.setAttribute("aria-controls", "calc-panel");
        btn.addEventListener("click", function () { if (isOpen) hide(); else show(); });
      }
      if (btn.parentNode !== bar) bar.appendChild(btn);
      btn.hidden = false;
      sync();
    },
    /* Remove the button and close the panel, for parts of a test without a calculator. */
    detach: function () {
      if (btn) btn.hidden = true;
      hide();
    }
  };
})();
