/* romCAT · Rosewood OS HIG posh pass helpers (hig-posh-pass, Dec 27 2026)
   Title bar rule, data-tip tooltips, host toast bridge, Rosewood icons in right-click menus. */
(() => {
  "use strict";
  const ROM_ID = "cc.rom";
  const ROM_NAME = "romCAT";

  function rwHosted() {
    const h = document.documentElement;
    if (h.getAttribute("data-rosewood-hosted") === "true" || h.getAttribute("data-rw-framed") === "true") return true;
    try { return window.self !== window.top; } catch (_) { return true; }
  }
  function hostToast(message, kind) {
    if (!message || !rwHosted()) return;
    try {
      window.parent.postMessage({ type: "rosewood:toast", message: String(message), text: String(message), kind: kind || "info", rom: ROM_ID, source: ROM_NAME }, "*");
    } catch (_) { /* host bridge optional */ }
  }
  const statusBox = document.getElementById("rcStatus");
  const statusText = document.getElementById("rcStatusText");
  if (statusBox && statusText) {
    let last = "";
    new MutationObserver(() => {
      if (!statusBox.classList.contains("is-on")) { last = ""; return; }
      const msg = (statusText.textContent || "").trim();
      if (msg && msg !== last) {
        last = msg;
        hostToast(msg, statusBox.classList.contains("is-error") ? "error" : "success");
      }
    }).observe(statusBox, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }

  /* ---------- Window title: always romCAT first ---------- */
  const winTitle = document.getElementById("rwWinTitle");
  function visible(el) { return el && !el.hidden && el.offsetParent !== null; }
  function syncTitle() {
    let item = "";
    const dlgR = document.getElementById("dlgRom");
    const dlgP = document.getElementById("dlgProducer");
    const viewRom = document.getElementById("viewRom");
    const viewProducer = document.getElementById("viewProducer");
    if (dlgR && dlgR.open) item = (document.getElementById("dlgRomTitle") || {}).textContent || "";
    else if (dlgP && dlgP.open) item = (document.getElementById("dlgProducerTitle") || {}).textContent || "";
    else if (visible(viewRom)) {
      const h = viewRom.querySelector(".rc-rp-name, h1");
      item = h ? h.textContent : "";
    } else if (visible(viewProducer)) {
      const h = viewProducer.querySelector("#producerCard .rc-pp-name, #producerCard h1");
      item = h ? h.textContent : "";
    }
    item = String(item || "").trim();
    const text = item ? ROM_NAME + " · " + item : ROM_NAME;
    if (winTitle && winTitle.textContent !== text) winTitle.textContent = text;
    if (document.title !== text) document.title = text;
  }
  let syncQueued = false;
  function queueSync() {
    if (syncQueued) return;
    syncQueued = true;
    requestAnimationFrame(() => { syncQueued = false; syncTitle(); rwRetip(document); });
  }
  new MutationObserver(queueSync).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "open"] });

  /* ---------- title -> data-tip ---------- */
  function rwRetip(root) {
    const nodes = [];
    if (root.nodeType === 1 && root.hasAttribute && root.hasAttribute("title")) nodes.push(root);
    root.querySelectorAll("[title]").forEach((n) => nodes.push(n));
    nodes.forEach((n) => {
      if (n.tagName && n.tagName.toLowerCase() === "title") return;
      const t = n.getAttribute("title");
      n.removeAttribute("title");
      if (t && t.trim()) {
        n.setAttribute("data-tip", t.trim());
        if (!n.getAttribute("aria-label") && !n.textContent.trim()) n.setAttribute("aria-label", t.trim());
      }
    });
  }
  rwRetip(document);
  syncTitle();

  const tip = document.getElementById("rwTip");
  let tipFor = null;
  let tipTimer = 0;
  function showTip(target) {
    const text = target.getAttribute("data-tip");
    if (!text || !tip) return;
    tip.textContent = text;
    tip.hidden = false;
    const r = target.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    let left = r.left + r.width / 2 - tr.width / 2;
    left = Math.max(6, Math.min(left, window.innerWidth - tr.width - 6));
    let top = r.bottom + 7;
    if (top + tr.height > window.innerHeight - 6) top = r.top - tr.height - 7;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
    tipFor = target;
  }
  function hideTip() { clearTimeout(tipTimer); if (tip) tip.hidden = true; tipFor = null; }
  document.addEventListener("pointerover", (e) => {
    const t = e.target instanceof Element ? e.target.closest("[data-tip]") : null;
    if (t && t !== tipFor) { hideTip(); tipTimer = setTimeout(() => showTip(t), 380); }
  });
  document.addEventListener("pointerout", (e) => {
    if (tipFor && !(e.relatedTarget instanceof Node && tipFor.contains(e.relatedTarget))) hideTip();
    else if (!tipFor) clearTimeout(tipTimer);
  });
  document.addEventListener("pointerdown", hideTip, true);
  window.addEventListener("scroll", hideTip, true);

  /* ---------- Rosewood icons beside right-click actions ---------- */
  const SP = "/assets/rosewood-action-icons-sprite.svg#";
  const IC = {
    open: '<path d="M5 12h13"/><path d="m13 6.5 5.5 5.5-5.5 5.5"/>',
    back: '<path d="M19 12H6"/><path d="m11 6.5-5.5 5.5 5.5 5.5"/>',
    edit: '<use href="' + SP + 'rw-ic-edit"/>',
    copy: '<use href="' + SP + 'rw-ic-copy-path"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    hide: '<path d="M3.5 12s3.2-5.5 8.5-5.5 8.5 5.5 8.5 5.5-3.2 5.5-8.5 5.5S3.5 12 3.5 12Z"/><circle cx="12" cy="12" r="2.4"/><path d="m4.5 4.5 15 15"/>',
    show: '<path d="M3.5 12s3.2-5.5 8.5-5.5 8.5 5.5 8.5 5.5-3.2 5.5-8.5 5.5S3.5 12 3.5 12Z"/><circle cx="12" cy="12" r="2.4"/>',
    launch: '<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 7.5h8M8 11h8"/>',
  };
  window.rwMenuIcon = function (btn, label) {
    const l = String(label || "");
    let key = "open";
    if (/^Open$/.test(l)) key = "open";
    else if (/^Back to/.test(l)) key = "back";
    else if (/^Edit/.test(l)) key = "edit";
    else if (/^Copy/.test(l)) key = "copy";
    else if (/^\+ ROM/.test(l)) key = "plus";
    else if (/^Hide from catalog/.test(l)) key = "hide";
    else if (/^Show again/.test(l)) key = "show";
    else if (/Launcher/.test(l)) key = "launch";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "rw-ic rw-ctx-ic");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = IC[key];
    btn.insertBefore(svg, btn.firstChild);
  };
})();
