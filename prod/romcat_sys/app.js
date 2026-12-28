/* ROM Cat · yellow pages of producers → ROMs */

(function () {
  const kicker = document.getElementById("kicker");
  const foot = document.getElementById("foot");
  const viewProducers = document.getElementById("viewProducers");
  const viewProducer = document.getElementById("viewProducer");
  const producerShelf = document.getElementById("producerShelf");
  const producerCard = document.getElementById("producerCard");
  const romBins = document.getElementById("romBins");
  const viewRom = document.getElementById("viewRom");
  const romPage = document.getElementById("romPage");

  const dlgP = document.getElementById("dlgProducer");
  const dlgR = document.getElementById("dlgRom");
  const formP = document.getElementById("formProducer");
  const formR = document.getElementById("formRom");

  /* One polite status line (aria-live) for messages, in place of popup boxes. */
  const statusBox = document.getElementById("rcStatus");
  const statusText = document.getElementById("rcStatusText");
  let statusTimer = null;
  function clearStatus() {
    clearTimeout(statusTimer);
    if (!statusBox) return;
    statusBox.classList.remove("is-on", "is-error");
    if (statusText) statusText.textContent = "";
    fitStatusRoom();
  }
  // While the status line is up, give the scrolling area (.rc-main) room below its
  // content so the line never covers the bottom cards (narrow screens especially).
  function fitStatusRoom() {
    const main = document.querySelector(".rc-main");
    if (!main || !statusBox) return;
    if (!statusBox.classList.contains("is-on")) {
      main.style.paddingBottom = "";
      return;
    }
    const need = Math.ceil(window.innerHeight - statusBox.getBoundingClientRect().top) + 12;
    main.style.paddingBottom = need + "px";
  }
  window.addEventListener("resize", fitStatusRoom);
  function say(msg, kind) {
    const text = String(msg || "").trim();
    if (!statusBox || !statusText || !text) return;
    clearTimeout(statusTimer);
    statusText.textContent = kind === "error" ? "Error: " + text : text;
    statusBox.classList.toggle("is-error", kind === "error");
    statusBox.classList.add("is-on");
    fitStatusRoom();
    statusTimer = setTimeout(clearStatus, kind === "error" ? 12000 : 4500);
  }
  const statusX = document.getElementById("rcStatusX");
  if (statusX) statusX.addEventListener("click", clearStatus);

  let data = null;
  /** Cart shell / tint: case_type + case_tint (.romfit fields) win, then case_shell + julie_tint. */
  function cartShell(r) {
    const t = window.RomFit ? window.RomFit.type(r) : "";
    if (t === "julie" || t === "classicboi") return t;
    return r.case_shell === "julie" ? "julie" : "classicboi";
  }
  function cartTint(r) {
    return String(r.case_tint || r.julie_tint || "red").trim();
  }
  let openProducerId = null;
  let openRomId = null;
  let returnToRomAfterEdit = null;
  let romEditorFrom = null; // "shelf" when Edit was pressed on a shelf card
  const NAV_LS = "romcat.nav.v1";

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** Short plate fragment from chip (same idea as Launcher plate_from_chip). */
  function shortPlate(chip, name) {
    const c = String(chip || "").trim();
    if (!c) return String(name || "ROM").slice(0, 8).toUpperCase();
    const parts = c.replace(/\./g, "-").split("-").filter(Boolean);
    if (!parts.length) return c.slice(0, 10).toUpperCase();
    let tail = parts[parts.length - 1];
    if (tail.length <= 2 && parts.length >= 2) tail = parts.slice(-2).join("-");
    else if (/^\d+$/.test(tail) && parts.length >= 2) tail = parts.slice(-2).join("-");
    else if (parts.length >= 2 && /^\d+$/.test(parts[parts.length - 2])) {
      tail = parts[parts.length - 2] + "-" + parts[parts.length - 1];
    }
    return String(tail).slice(0, 14).toUpperCase();
  }

  function romsFor(pid) {
    return (data.roms || []).filter((r) => r.producer_id === pid);
  }

  function producerById(pid) {
    return (data.producers || []).find((p) => p.id === pid) || null;
  }

  /** Remember place in catalog so refresh / hard reload doesn't dump you on home. */
  function writeNav(pid) {
    const id = pid || "";
    try {
      if (id) {
        localStorage.setItem(NAV_LS, JSON.stringify({ producer_id: id, t: Date.now() }));
      } else {
        localStorage.removeItem(NAV_LS);
      }
    } catch (e) {
      /* */
    }
    try {
      const u = new URL(window.location.href);
      if (id) {
        u.searchParams.set("p", id);
        const hash = "#p=" + encodeURIComponent(id);
        if (window.location.hash !== hash || u.searchParams.get("p") !== id) {
          history.replaceState(null, "", u.pathname + u.search + hash);
        }
      } else {
        u.searchParams.delete("p");
        const base = u.pathname + (u.searchParams.toString() ? "?" + u.searchParams.toString() : "");
        if (window.location.hash || u.searchParams.has("p")) {
          history.replaceState(null, "", base);
        }
      }
    } catch (e) {
      /* */
    }
  }

  function readNavProducerId() {
    try {
      const u = new URL(window.location.href);
      const q = (u.searchParams.get("p") || "").trim();
      if (q) return q;
      const h = (window.location.hash || "").replace(/^#/, "");
      if (h.startsWith("p=")) return decodeURIComponent(h.slice(2)).trim();
      // #producer/id style
      const m = h.match(/^producer\/(.+)$/i);
      if (m) return decodeURIComponent(m[1]).trim();
    } catch (e) {
      /* */
    }
    try {
      const raw = localStorage.getItem(NAV_LS);
      if (!raw) return "";
      const j = JSON.parse(raw);
      return (j && j.producer_id) || "";
    } catch (e) {
      return "";
    }
  }

  function setKicker() {
    const allP = data.producers || [];
    const allR = data.roms || [];
    const nP = allP.filter((p) => !isCatHidden(p)).length;
    const nR = allR.filter((r) => !romCatHidden(r)).length;
    const hP = allP.length - nP;
    const hR = allR.length - nR;
    // The whisper line follows the live catalog: "empty drawer" only while it is
    // really empty; once anything is filed, show the live count summary.
    let whisper;
    if (allP.length || allR.length) {
      whisper =
        `${allP.length} producer${allP.length === 1 ? "" : "s"} · ${allR.length} ROM${allR.length === 1 ? "" : "s"}`;
    } else {
      const saved = String(data.whisper || "").trim();
      whisper = saved || "empty drawer";
    }
    if (kicker) kicker.textContent = whisper;
    const stats = document.getElementById("railStats");
    if (stats) {
      stats.innerHTML =
        `<span class="rc-rail-pip">${nP}</span> producer${nP === 1 ? "" : "s"}${hP ? ` (${hP} hidden)` : ""}` +
        `<span class="rc-rail-dot">·</span>` +
        `<span class="rc-rail-pip">${nR}</span> ROM${nR === 1 ? "" : "s"}${hR ? ` (${hR} hidden)` : ""}`;
    }
    // ROM Cat's own catalog entry: id "rom-cat" / chip "cc.rom" (legacy: CO.DCC-001-ROMCAT / romcat)
    const self = (data.roms || []).some(
      (r) =>
        r.id === "rom-cat" ||
        r.chip_code === "cc.rom" ||
        r.chip_code === "CO.DCC-001-ROMCAT" ||
        r.id === "romcat"
    );
    foot.textContent = self
      ? "Dewey Catalog Co. · braid intact · romCAT is filed under CO.DCC"
      : "Dewey Catalog Co. · WARNING · file romCAT on its own shelf or the braid frays";
  }

  function showProducers() {
    openProducerId = null;
    writeNav("");
    viewProducers.hidden = false;
    viewProducer.hidden = true;
    if (viewRom) viewRom.hidden = true;
    openRomId = null;
    const all = data.producers || [];
    const hiddenCount = all.filter(isCatHidden).length;
    paintShowHidden(document.getElementById("btnShowHidden"), hiddenCount);
    const list = showHidden ? all : all.filter((p) => !isCatHidden(p));
    if (!list.length) {
      producerShelf.innerHTML =
        '<li class="rc-empty">No producers on file. Add one when a maker exists.</li>';
      return;
    }
    producerShelf.innerHTML = list
      .map((p, i) => {
        const mine = romsFor(p.id);
        const nHidden = mine.filter(romCatHidden).length;
        const n = mine.length - nHidden;
        const hue = i % 5;
        return (
          `<li>` +
          `<button type="button" class="rc-shelf-item rc-producer-tile hue-${hue}${
            isCatHidden(p) ? " is-cat-hidden" : ""
          }" data-open="${esc(p.id)}">` +
          `<span class="rc-tile-tab" aria-hidden="true"></span>` +
          `<span class="rc-shelf-name">${esc(p.name)}</span>` +
          `<span class="rc-shelf-chip">${esc(p.chip_code || "—")}</span>` +
          `<p class="rc-shelf-meta">${esc(
            (p.mission || "").slice(0, 72) || "no mission filed yet"
          )}${p.mission && p.mission.length > 72 ? "…" : ""}</p>` +
          `<span class="rc-shelf-count"><span class="rc-count-pip">${n}</span> ROM${
            n === 1 ? "" : "s"
          }${
            nHidden ? ` (${nHidden} hidden)` : ""
          }</span>` +
          (isCatHidden(p) ? `<span class="rc-cat-hidden-tag"><span class="rc-cat-hidden-long">HIDDEN FROM CATALOG</span><span class="rc-cat-hidden-short">HIDDEN</span></span>` : "") +
          `</button>` +
          (isCatHidden(p)
            ? `<div class="rc-rom-card-actions"><button type="button" class="rc-btn" data-show-again-p="${esc(p.id)}">Show again</button></div>`
            : "") +
          `</li>`
        );
      })
      .join("");

    producerShelf.querySelectorAll("[data-show-again-p]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (await setCatHidden("producer", btn.getAttribute("data-show-again-p"), false)) showProducers();
      });
    });
    producerShelf.querySelectorAll("[data-open]").forEach((btn) => {
      btn.addEventListener("click", () => openProducer(btn.getAttribute("data-open")));
    });
  }

  if (window.RomFit) {
    window.RomFit.ready.then(() => {
      if (!data) return;
      if (openRomId && !viewRom.hidden) showRom(openRomId);
      else if (openProducerId && !viewProducer.hidden) openProducer(openProducerId);
    });
  }

  function openProducer(pid) {
    const p = producerById(pid);
    if (!p) return;
    openProducerId = pid;
    writeNav(pid);
    viewProducers.hidden = true;
    viewProducer.hidden = false;
    if (viewRom) viewRom.hidden = true;
    openRomId = null;

    // Compact bay strip — room for ROM cart faces, not a huge empty card
    producerCard.className = "rc-bay-strip rc-pp-head";
    viewProducer.style.setProperty("--hue", producerHue(pid));
    producerCard.innerHTML = producerHeaderHtml(p, romsFor(pid).filter((r) => !romCatHidden(r)).length, romsFor(pid).filter(romCatHidden).length);
    document.getElementById("btnEditProducer").onclick = () => openProducerForm(p);
    document.getElementById("btnBackInner").onclick = () => showProducers();

    const allRoms = romsFor(pid);
    const hiddenRoms = allRoms.filter(romCatHidden).length;
    paintShowHidden(document.getElementById("btnShowHiddenRoms"), hiddenRoms);
    const roms = showHidden ? allRoms : allRoms.filter((r) => !romCatHidden(r));
    if (!roms.length) {
      romBins.className = "rc-shelf rc-rom-shelf";
      romBins.innerHTML = hiddenRoms
        ? `<li class="rc-empty">${
            isCatHidden(p) ? "This producer is hidden from the catalog, so its" : "This shelf's"
          } ${hiddenRoms} ROM${hiddenRoms === 1 ? " is" : "s are"} hidden. Show hidden (${hiddenRoms}) lists ${
            hiddenRoms === 1 ? "it" : "them"
          }.</li>`
        : '<li class="rc-empty">No ROMs on this shelf yet. Incomplete is allowed. Stock a cart.</li>';
      return;
    }
    // IDA03: product boxes with real cart face (not text cards / not producer twins)
    romBins.className = "rc-shelf rc-rom-shelf";
    const fit = window.RomFit;
    if (fit) fit.need(roms);
    romBins.innerHTML = roms
      .map((r) => {
        const shell = cartShell(r);
        const fitType = fit && fit.isFit(r) ? fit.type(r) : "";
        const tint = cartTint(r);
        const hex = isJulieHex(tint);
        const shellCls =
          "rc-plate-preview-cart rc-rom-face shell-" +
          shell +
          (shell === "julie" ? (hex ? " tint-custom" : " tint-" + tint.replace(/[^a-z0-9_-]/gi, "")) : "");
        const onShelf = r.launcher_show !== false;
        const catHidden = romCatHidden(r);
        return (
          `<li class="rc-rom-slot${catHidden ? " is-cat-hidden" : ""}">` +
          `<button type="button" class="rc-rom-product" data-view-rom="${esc(r.id)}" title="${esc(
            r.name || "ROM"
          )}">` +
          `<span class="rc-rom-peg" aria-hidden="true"></span>` +
          (fitType
            ? fitFaceHtml(r, `data-rom-plate="${esc(r.id)}"`)
            : `<span class="${shellCls}${fit && fit.classes(r) ? " " + fit.classes(r) : ""}" ${
            shell === "julie" && hex ? `style="--julie:${esc(tint)}"` : ""
          }>` +
          `<span class="rc-prev-shell"></span>` +
          `<span class="rc-prev-notch" aria-hidden="true"></span>` +
          `<span class="rc-prev-well" aria-hidden="true"></span>` +
          `<span class="rc-prev-badge">${esc(shortPlate(r.chip_code, r.name))}</span>` +
          `<span class="rc-plate-preview-plate rc-rom-face-plate" data-rom-plate="${esc(
            r.id
          )}"></span>` +
          `<span class="rc-prev-sku">${esc(
            (r.chip_code || "CO.SKU").slice(0, 20)
          )}</span>` +
          `<span class="rc-prev-shutter" aria-hidden="true"></span>` +
          `<span class="rc-prev-pins" aria-hidden="true"></span>` +
          (fit ? fit.thirstHtml(r) : "") +
          `</span>`) +
          `<span class="rc-rom-product-foot">` +
          `<span class="rc-status" data-s="${esc(r.status || "idea")}">${esc(
            r.status || "idea"
          )}</span>` +
          `<span class="rc-rom-product-name">${esc(r.name || "unnamed")}</span>` +
          (catHidden ? `<span class="rc-cat-hidden-tag">HIDDEN FROM CATALOG</span>` : "") +
          `<span class="rc-rom-product-sub">${esc(fitType || shell)}${
            !fitType && shell === "julie" ? " · " + esc(tint) : ""
          } · ${onShelf ? "LAUNCHER" : "STOCKROOM"}</span>` +
          `</span>` +
          `</button>` +
          `<div class="rc-rom-card-actions">` +
          `<button type="button" class="rc-btn" data-edit-rom="${esc(r.id)}">Edit</button>` +
          `<button type="button" class="rc-btn" data-toggle-launch="${esc(r.id)}">${
            onShelf ? "Hide" : "Show"
          }</button>` +
          (isCatHidden(r)
            ? `<button type="button" class="rc-btn" data-show-again-r="${esc(r.id)}">Show again</button>`
            : "") +
          `</div></li>`
        );
      })
      .join("");

    // apply plate CSS + name after paint (style not string-escaped into HTML)
    roms.forEach((r) => {
      const plate = romBins.querySelector(`[data-rom-plate="${CSS.escape(r.id)}"]`);
      if (!plate) return;
      plate.textContent = r.name || "ROM";
      const raw = (r.plate_css || "").trim();
      if (raw) plate.setAttribute("style", raw);
      plate.classList.toggle("has-custom-plate", !!raw);
    });

    romBins.querySelectorAll("[data-edit-rom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        romEditorFrom = "shelf";
        const r = (data.roms || []).find(
          (x) => x.id === btn.getAttribute("data-edit-rom")
        );
        if (r) openRomForm(r);
      });
    });
    romBins.querySelectorAll("[data-view-rom]").forEach((btn) => {
      btn.addEventListener("click", () => showRom(btn.getAttribute("data-view-rom")));
    });
    romBins.querySelectorAll("[data-show-again-r]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (await setCatHidden("rom", btn.getAttribute("data-show-again-r"), false)) openProducer(openProducerId);
      });
    });
    romBins.querySelectorAll("[data-toggle-launch]").forEach((btn) => {
      btn.addEventListener("click", () => toggleLauncher(btn.getAttribute("data-toggle-launch")));
    });
  }

  /** Hide / show one ROM on the launcher shelf (card button, ROM page and right-click menu). */
  async function toggleLauncher(id) {
    const r = romById(id);
    if (!r) return;
    const next = r.launcher_show === false;
    try {
      await post("/api/rom", {
        action: "upsert",
        id: r.id,
        producer_id: r.producer_id,
        name: r.name,
        chip_code: r.chip_code,
        description: r.description,
        status: r.status,
        address: r.address,
        notes: r.notes,
        launcher_show: next,
        plate_css: r.plate_css || "",
        case_shell: r.case_shell === "julie" ? "julie" : "classicboi",
        julie_tint: r.julie_tint || "red",
      });
      if (openRomId === id && viewRom && !viewRom.hidden) showRom(id);
      else if (openProducerId) openProducer(openProducerId);
    } catch (ex) {
      say(ex.message, "error");
    }
  }

  /* ── ROM page + producer header (viewing layer) ───────────
     A ROM opens as a readable page. Edit is a secondary action that
     opens the SAME editor dialog (openRomForm) — customization untouched. */
  const ROM_LABELS = {
    name: "ROM name",
    description: "Description",
    producer_id: "Producer",
    chip_code: "ROM chip code (SKU)",
    status: "Release status",
    address: "Address",
    launcher_show: "Show on ROM Launcher",
    case_shell: "Case shell",
    julie_tint: "Julie tint",
    plate_css: "Logo plate CSS",
    case_type: "Case type (.romfit)",
    case_look: "Case look",
    case_tint: "Case tint",
    case_decay: "Decays when unused",
    daily: "Daily rom",
    notes: "Free notes",
    id: "Catalog ID",
  };
  const ROM_SECTIONS = [
    { title: "About", keys: ["description", "notes"], wide: true },
    { title: "Catalog card", keys: ["producer_id", "chip_code", "status", "address", "launcher_show", "id"] },
    { title: "Case & plate", keys: ["case_shell", "julie_tint", "plate_css", "case_type", "case_look", "case_tint", "case_decay", "daily"] },
  ];
  const ROM_KNOWN = ["name"].concat(...ROM_SECTIONS.map((s) => s.keys));
  const PRODUCER_LABELS = {
    name: "Company name",
    chip_code: "Company chip code",
    mission: "Mission statement",
    hands_ven: "Current hands operator (VEN)",
    address: "Address",
    notes: "Free notes",
    id: "Catalog ID",
  };
  const PRODUCER_KNOWN = ["id", "name", "chip_code", "mission", "hands_ven", "address", "notes"];
  /** julie tint presets [{id, swatch}]: the one list lives in CLASSIC.romfit (via RomFit). */
  function tintList() {
    return window.RomFit && window.RomFit.tints ? window.RomFit.tints() : [];
  }
  function tintSwatch(t) {
    const hit = tintList().find((x) => x.id === t);
    return hit ? hit.swatch : "";
  }
  // same five tab colours as the producer tiles on the first page
  const HUES = ["var(--rc-accent)"]; // CC set: one accent for every producer (--rc-accent follows the skin roles)

  function producerHue(pid) {
    const i = (data.producers || []).findIndex((p) => p.id === pid);
    return HUES[(i < 0 ? 0 : i) % HUES.length];
  }

  function romById(rid) {
    return (data.roms || []).find((r) => r.id === rid) || null;
  }

  function readNavRomId() {
    try {
      const h = (window.location.hash || "").replace(/^#/, "");
      if (h.startsWith("r=")) return decodeURIComponent(h.slice(2)).trim();
    } catch (e) {
      /* */
    }
    return "";
  }

  function humanKey(k) {
    const s = String(k)
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/[_\-.]+/g, " ")
      .trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : String(k);
  }

  function emptyVal(txt) {
    return `<span class="rc-empty-val">${esc(txt || "nothing filed")}</span>`;
  }

  function monoOr(v, empty) {
    return String(v ?? "").trim() ? `<span class="rc-mono">${esc(v)}</span>` : emptyVal(empty || "blank");
  }

  /** Any stored value → readable HTML (prose keeps line breaks, lists as lists). */
  function valueHtml(v) {
    if (v === null || v === undefined) return emptyVal("nothing filed");
    if (typeof v === "boolean") return v ? "Yes" : "No";
    if (typeof v === "number") return esc(String(v));
    if (Array.isArray(v)) {
      if (!v.length) return emptyVal("empty list");
      return `<ul class="rc-list">${v.map((x) => `<li>${valueHtml(x)}</li>`).join("")}</ul>`;
    }
    if (typeof v === "object") {
      const keys = Object.keys(v);
      if (!keys.length) return emptyVal("empty");
      return listHtml(v, keys, {}, null, true);
    }
    const s = String(v);
    if (!s.trim()) return emptyVal("blank");
    return `<div class="rc-prose">${esc(s)}</div>`;
  }

  /** Label / value rows for the given keys (missing keys say "not set"). */
  function listHtml(obj, keys, labels, special, nested) {
    const has = (k) => Object.prototype.hasOwnProperty.call(obj, k);
    return (
      `<dl class="rc-fields${nested ? " rc-fields-nested" : ""}">` +
      keys
        .map((k) => {
          const custom = special ? special(k, obj[k], has(k)) : null;
          const body = custom != null ? custom : has(k) ? valueHtml(obj[k]) : emptyVal("not set");
          return (
            `<div class="rc-field"><dt>${esc(labels[k] || humanKey(k))}</dt>` +
            `<dd data-field="${esc(k)}">${body}</dd></div>`
          );
        })
        .join("") +
      `</dl>`
    );
  }

  /** Producer page header: breadcrumbs + readable card with every producer field. */
  function producerHeaderHtml(p, nRoms, nHidden) {
    const extras = Object.keys(p).filter((k) => !PRODUCER_KNOWN.includes(k) && k !== "catalog_hidden");
    const fact = (label, html) => `<div class="rc-fact"><dt>${esc(label)}</dt><dd>${html}</dd></div>`;
    return (
      `<nav class="rc-crumbs" aria-label="Breadcrumb">` +
      `<button type="button" class="rc-crumb" id="btnBackInner">Producers</button>` +
      `<span class="rc-crumb-sep" aria-hidden="true">›</span>` +
      `<span class="rc-crumb-here" aria-current="page">${esc(p.name || p.id)}</span>` +
      `</nav>` +
      `<div class="rc-pp-card">` +
      `<div class="rc-pp-top">` +
      `<div class="rc-pp-titles">` +
      `<p class="rc-kick">Producer${
        String(p.chip_code || "").trim() ? ` · <span class="rc-kick-chip">${esc(p.chip_code)}</span>` : ""
      }</p>` +
      `<h1 class="rc-pp-name">${esc(p.name || p.id)}</h1>` +
      `</div>` +
      `<button type="button" class="rc-btn" id="btnEditProducer">Edit Producer</button>` +
      `</div>` +
      (String(p.mission || "").trim()
        ? `<p class="rc-pp-mission rc-prose">${esc(p.mission)}</p>`
        : `<p class="rc-pp-mission">${emptyVal("no mission statement filed")}</p>`) +
      `<dl class="rc-facts">` +
      fact(PRODUCER_LABELS.chip_code, monoOr(p.chip_code)) +
      fact(PRODUCER_LABELS.hands_ven, monoOr(p.hands_ven)) +
      fact(PRODUCER_LABELS.address, monoOr(p.address)) +
      fact("ROMs on file", `<span class="rc-mono">${nRoms}</span>` + (nHidden ? ` <span class="rc-cat-hidden-tag">(${nHidden} hidden)</span>` : "")) +
      fact(PRODUCER_LABELS.id, monoOr(p.id)) +
      `</dl>` +
      `<div class="rc-pp-notes"><h3 class="rc-sub-h">${esc(PRODUCER_LABELS.notes)}</h3>${
        Object.prototype.hasOwnProperty.call(p, "notes") ? valueHtml(p.notes) : emptyVal("not set")
      }</div>` +
      (extras.length
        ? `<div class="rc-pp-extra"><h3 class="rc-sub-h">Other fields</h3>${listHtml(p, extras, {}, null)}</div>`
        : "") +
      `</div>`
    );
  }

  /** A non-cart .romfit face (cubie, flowerpot, icon ...) in the Cat's preview footprint. */
  function fitFaceHtml(r, plateAttr) {
    const fit = window.RomFit;
    return (
      `<span class="rc-plate-preview-cart rc-rom-face shell-${esc(fit.type(r))} ${fit.classes(r)}" ${fit.attrs(r)}>` +
      fit.html(r, plateAttr) +
      `</span>`
    );
  }

  /** Same case markup the shelf cards use (shell / tint / plate_css). */
  function romFaceHtml(r) {
    const fit = window.RomFit;
    if (fit) fit.need([r]);
    if (fit && fit.isFit(r)) return fitFaceHtml(r, "data-rp-plate");
    const shell = cartShell(r);
    const tint = cartTint(r);
    const hex = isJulieHex(tint);
    const cls =
      "rc-plate-preview-cart rc-rom-face shell-" +
      shell +
      (shell === "julie" ? (hex ? " tint-custom" : " tint-" + tint.replace(/[^a-z0-9_-]/gi, "")) : "") +
      (fit && fit.classes(r) ? " " + fit.classes(r) : "");
    return (
      `<span class="${cls}" ${
        shell === "julie" && hex ? `style="--julie:${esc(tint)}"` : ""
      }>` +
      `<span class="rc-prev-shell"></span>` +
      `<span class="rc-prev-notch" aria-hidden="true"></span>` +
      `<span class="rc-prev-well" aria-hidden="true"></span>` +
      `<span class="rc-prev-badge">${esc(shortPlate(r.chip_code, r.name))}</span>` +
      `<span class="rc-plate-preview-plate rc-rom-face-plate" data-rp-plate></span>` +
      `<span class="rc-prev-sku">${esc((r.chip_code || "CO.SKU").slice(0, 20))}</span>` +
      `<span class="rc-prev-shutter" aria-hidden="true"></span>` +
      `<span class="rc-prev-pins" aria-hidden="true"></span>` +
      (fit ? fit.thirstHtml(r) : "") +
      `</span>`
    );
  }

  function showRom(rid) {
    const r = romById(rid);
    if (!r || !viewRom || !romPage) return;
    const p = producerById(r.producer_id);
    openProducerId = r.producer_id || null;
    openRomId = r.id;
    writeNav(r.producer_id || "");
    try {
      const u = new URL(window.location.href);
      history.replaceState(null, "", u.pathname + u.search + "#r=" + encodeURIComponent(r.id));
    } catch (e) {
      /* */
    }
    viewProducers.hidden = true;
    viewProducer.hidden = true;
    viewRom.hidden = false;
    viewRom.style.setProperty("--hue", producerHue(r.producer_id));

    const shell = r.case_shell === "julie" ? "julie" : "classicboi";
    const tint = String(r.julie_tint || "red").trim();
    const onShelf = r.launcher_show !== false;
    const backBtn = p
      ? `<button type="button" class="rc-btn" data-go-producer="${esc(p.id)}">← Back to ${esc(p.name)}</button>`
      : `<button type="button" class="rc-btn" data-crumb-home>← Producers</button>`;

    const special = (k, v, has) => {
      if (k === "producer_id") {
        if (!has || !String(v ?? "").trim()) return emptyVal("no producer set");
        return p
          ? `<button type="button" class="rc-crumb" data-go-producer="${esc(p.id)}">${esc(p.name)}</button>` +
              ` <span class="rc-mono rc-note">${esc(v)}</span>`
          : `<span class="rc-mono">${esc(v)}</span> <span class="rc-note">(no producer on file with this id)</span>`;
      }
      if (!has) {
        if (k === "case_shell") return emptyVal("not set · shows as classicboi");
        if (k === "julie_tint") return emptyVal("not set · julie shells default to red");
        if (k === "plate_css") return emptyVal("not set · classic plate");
        return null;
      }
      if ((k === "chip_code" || k === "address" || k === "id") && String(v ?? "").trim()) {
        return `<span class="rc-mono">${esc(v)}</span>`;
      }
      if (k === "status" && String(v ?? "").trim()) {
        return `<span class="rc-status" data-s="${esc(v)}">${esc(v)}</span>`;
      }
      if (k === "launcher_show" && typeof v === "boolean") {
        return v ? "Yes · on the ROM Launcher start menu" : "No · kept in the stockroom";
      }
      if (k === "case_shell" && String(v ?? "").trim()) {
        return `<span class="rc-mono">${esc(v)}</span>`;
      }
      if (k === "julie_tint" && String(v ?? "").trim()) {
        const t = String(v).trim();
        const sw = tintSwatch(t.toLowerCase()) || (isJulieHex(t) ? t : "");
        return (
          (sw ? `<span class="rc-swatch" style="--sw:${esc(sw)}"></span>` : "") +
          `<span class="rc-mono">${esc(t)}</span>`
        );
      }
      if (k === "plate_css" && String(v ?? "").trim()) {
        return `<pre class="rc-code">${esc(v)}</pre>`;
      }
      return null;
    };

    const extras = Object.keys(r).filter((k) => !ROM_KNOWN.includes(k) && k !== "catalog_hidden");
    const FIT_KEYS = ["case_type", "case_look", "case_tint", "case_decay", "daily"];
    const sections = ROM_SECTIONS.map((s) =>
      s.title === "Case & plate" && shell !== "julie"
        ? { ...s, keys: s.keys.filter((k) => k !== "julie_tint") }
        : s
    ).map((s) => ({ ...s, keys: s.keys.filter((k) => !FIT_KEYS.includes(k) || k in r) })).concat(extras.length ? [{ title: "Other fields", keys: extras, wide: true }] : []);

    romPage.innerHTML =
      `<nav class="rc-crumbs" aria-label="Breadcrumb">` +
      `<button type="button" class="rc-crumb" data-crumb-home>Producers</button>` +
      `<span class="rc-crumb-sep" aria-hidden="true">›</span>` +
      (p
        ? `<button type="button" class="rc-crumb" data-go-producer="${esc(p.id)}">${esc(p.name)}</button>`
        : `<span class="rc-crumb-here">${esc(r.producer_id || "no producer")}</span>`) +
      `<span class="rc-crumb-sep" aria-hidden="true">›</span>` +
      `<span class="rc-crumb-here" aria-current="page">${esc(r.name || "unnamed ROM")}</span>` +
      `</nav>` +
      `<header class="rc-rp-head">` +
      `<div class="rc-rp-face">${romFaceHtml(r)}</div>` +
      `<div class="rc-rp-title">` +
      `<p class="rc-kick">ROM${p ? ` · <span class="rc-kick-chip">${esc(p.name)}</span>` : ""}</p>` +
      `<h1 class="rc-rp-name">${esc(r.name || "unnamed ROM")}</h1>` +
      `<div class="rc-rp-tags">` +
      `<span class="rc-status" data-s="${esc(r.status || "idea")}">${esc(r.status || "idea")}</span>` +
      (r.chip_code ? `<span class="rc-rp-sku">${esc(r.chip_code)}</span>` : "") +
      `<span class="rc-rp-tag">${esc(shell)}${shell === "julie" ? " · " + esc(tint) : ""}</span>` +
      `<span class="rc-rp-tag${onShelf ? " is-on" : ""}">${onShelf ? "on launcher" : "stockroom"}</span>` +
      `</div>` +
      `<div class="rc-rp-actions">` +
      `<button type="button" class="rc-btn rc-btn-primary" data-rp-edit>Edit ROM</button>` +
      backBtn +
      `</div>` +
      `</div>` +
      `</header>` +
      `<div class="rc-rp-sections">` +
      sections
        .map(
          (s) =>
            `<section class="rc-rp-sec${s.wide ? " rc-rp-sec-wide" : ""}" aria-label="${esc(s.title)}">` +
            `<h2 class="rc-rp-sec-h">${esc(s.title)}</h2>` +
            listHtml(r, s.keys, ROM_LABELS, special) +
            `</section>`
        )
        .join("") +
      `</div>`;

    // plate CSS + name after paint (same as shelf cards)
    const plate = romPage.querySelector("[data-rp-plate]");
    if (plate) {
      plate.textContent = r.name || "ROM";
      const raw = (r.plate_css || "").trim();
      if (raw) plate.setAttribute("style", raw);
      plate.classList.toggle("has-custom-plate", !!raw);
    }

    romPage.querySelectorAll("[data-crumb-home]").forEach((b) => {
      b.addEventListener("click", () => showProducers());
    });
    romPage.querySelectorAll("[data-go-producer]").forEach((b) => {
      b.addEventListener("click", () => openProducer(b.getAttribute("data-go-producer")));
    });
    const editBtn = romPage.querySelector("[data-rp-edit]");
    if (editBtn) {
      editBtn.addEventListener("click", () => {
        const cur = romById(r.id);
        if (!cur) return;
        returnToRomAfterEdit = cur.id;
        romEditorFrom = "page";
        openRomForm(cur);
      });
    }
    const main = document.querySelector(".rc-main");
    if (main) main.scrollTop = 0;
  }

  function openProducerForm(p) {
    document.getElementById("dlgProducerTitle").textContent = p
      ? "Edit producer"
      : "New producer";
    document.getElementById("p_id").value = p ? p.id : "";
    document.getElementById("p_name").value = p ? p.name || "" : "";
    document.getElementById("p_chip").value = p ? p.chip_code || "" : "";
    document.getElementById("p_mission").value = p ? p.mission || "" : "";
    document.getElementById("p_hands").value = p ? p.hands_ven || "" : "";
    document.getElementById("p_address").value = p ? p.address || "" : "";
    document.getElementById("p_notes").value = p ? p.notes || "" : "";
    document.getElementById("p_delete").hidden = !p;
    document.getElementById("p_delete").textContent = isCatHidden(p) ? "Show again" : "Hide from catalog";
    document.getElementById("p_err").hidden = true;
    showEditor(dlgP);
  }

  function getCaseShell() {
    return (document.getElementById("r_case_shell") || {}).value || "classicboi";
  }

  /** Tint swatch buttons, drawn from CLASSIC.romfit's tint list. */
  function renderTintSwatches() {
    const box = document.getElementById("r_julie_tints");
    if (!box) return;
    const cur = getJulieTint();
    box.innerHTML = tintList()
      .map(
        (t) =>
          `<button type="button" class="rc-tint-swatch${t.id === cur ? " is-on" : ""}" data-tint="${esc(t.id)}" title="${esc(t.id)}" style="--sw:${esc(t.swatch)}"></button>`
      )
      .join("");
    box.querySelectorAll(".rc-tint-swatch").forEach((b) => {
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        setJulieTint(b.getAttribute("data-tint"));
      });
    });
  }

  function isJulieHex(t) {
    const s = String(t || "").trim().toLowerCase();
    return /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s);
  }

  function getJulieTint() {
    return (document.getElementById("r_julie_tint") || {}).value || "red";
  }

  function setCaseShell(shell) {
    shell = shell === "julie" ? "julie" : "classicboi";
    WD.type = shell;
    const hid = document.getElementById("r_case_shell");
    if (hid) hid.value = shell;
    document.querySelectorAll(".rc-shell-btn").forEach((b) => {
      b.classList.toggle("is-on", b.getAttribute("data-shell") === shell);
    });
    const tintRow = document.getElementById("r_julie_tint_row");
    if (tintRow) tintRow.hidden = shell !== "julie";
    updatePlatePreview();
  }

  function paintJulieCustomSwatch() {
    const sw = document.getElementById("r_julie_swatch");
    const col = document.getElementById("r_julie_color");
    if (sw && window.ColorPick) ColorPick.paintSwatch(sw, (col && col.value) || "#c01830"); // skin-lint: data (default julie plastic)
  }

  function setJulieTint(tint) {
    let t = String(tint || "red").trim().toLowerCase();
    const ids = tintList().map((x) => x.id);
    // no tint list (launcher down): keep the id; ROM Cat's server still checks it on save
    if (!isJulieHex(t) && (ids.length ? !ids.includes(t) : !/^[a-z0-9-]+$/.test(t))) t = "red";
    const hid = document.getElementById("r_julie_tint");
    if (hid) hid.value = t;
    document.querySelectorAll(".rc-tint-swatch").forEach((b) => {
      b.classList.toggle("is-on", b.getAttribute("data-tint") === t);
    });
    const hexIn = document.getElementById("r_julie_hex");
    const colIn = document.getElementById("r_julie_color");
    if (isJulieHex(t)) {
      if (hexIn) hexIn.value = t;
      if (colIn) {
        // color input wants #rrggbb
        let c = t;
        if (c.length === 4) {
          c =
            "#" +
            c[1] +
            c[1] +
            c[2] +
            c[2] +
            c[3] +
            c[3];
        } else if (c.length === 9) {
          c = c.slice(0, 7);
        }
        colIn.value = c;
      }
    } else if (hexIn && document.activeElement !== hexIn) {
      // leave custom field alone when on a preset unless empty
    }
    paintJulieCustomSwatch();
    updatePlatePreview();
  }

  function updatePlatePreview() {
    const plate = document.getElementById("r_plate_preview");
    const cssEl = document.getElementById("r_plate_css");
    const nameEl = document.getElementById("r_name");
    const chipEl = document.getElementById("r_chip");
    const cart = document.getElementById("r_case_preview");
    const skuEl = document.getElementById("r_prev_sku");
    if (!plate) return;
    const name = (nameEl && nameEl.value.trim()) || "ROM NAME";
    plate.textContent = name;
    if (skuEl) {
      skuEl.textContent = (chipEl && chipEl.value.trim()) || "CO.SKU";
    }
    const badgeEl = document.getElementById("r_prev_badge");
    if (badgeEl) {
      badgeEl.textContent = shortPlate(
        chipEl && chipEl.value,
        nameEl && nameEl.value
      );
    }
    plate.removeAttribute("style");
    plate.classList.remove("has-custom-plate");
    const raw = (cssEl && cssEl.value || "").trim();
    if (raw) {
      plate.setAttribute("style", raw);
      plate.classList.add("has-custom-plate");
    }
    const fit = window.RomFit;
    const wr = wardrobeRom();
    const fitPrev = document.getElementById("r_fit_preview");
    const fitOn = !!(fit && fitPrev && fit.isFit(wr));
    if (fitPrev) {
      fitPrev.hidden = !fitOn;
      if (fitOn) {
        fit.need([wr]);
        fitPrev.className =
          "rc-plate-preview-cart rc-wd-fit-preview shell-" + fit.type(wr) + " " + fit.classes(wr);
        fitPrev.setAttribute("data-rom", wr.id || "");
        fitPrev.setAttribute("data-maker", wr.producer_id || "");
        if (fit.style(wr)) fitPrev.setAttribute("style", fit.style(wr));
        else fitPrev.removeAttribute("style");
        fitPrev.innerHTML = fit.html(wr, 'id="r_fit_plate"');
        const fp = document.getElementById("r_fit_plate");
        if (fp && raw) {
          fp.setAttribute("style", raw);
          fp.classList.add("has-custom-plate");
        }
      }
    }
    if (cart) cart.hidden = fitOn;
    const hint = document.getElementById("r_prev_hint");
    if (hint) {
      hint.textContent = fitOn
        ? fit.type(wr) + " · " + (wardrobeStageName() || "now")
        : "classicboi / julie · name follows field";
    }
    if (cart) {
      const shell = getCaseShell();
      const tint = getJulieTint();
      const hex = isJulieHex(tint);
      const extra = fit && WD.ready ? fit.classes(wr) : "";
      if (fit && WD.ready) fit.need([wr]);
      cart.className =
        "rc-plate-preview-cart shell-" +
        shell +
        (shell === "julie" ? (hex ? " tint-custom" : " tint-" + tint) : "") +
        (extra ? " " + extra : "");
      const oldThirst = cart.querySelector(".rf-thirst");
      if (oldThirst) oldThirst.remove();
      if (fit && WD.ready && fit.thirsty(wr)) {
        cart.insertAdjacentHTML("beforeend", fit.thirstHtml(wr));
      }
      if (shell === "julie" && hex) {
        cart.style.setProperty("--julie", tint);
      } else {
        cart.style.removeProperty("--julie");
      }
    }
  }

  // ── Case wardrobe (.romfit): type + look (+ tint, decay, daily) with live previews ──
  const WD = { ready: false, type: "classicboi", look: "", decay: null, daily: false, stage: 0, rom: null };
  const WD_STAGES = ["", "bloom", "fresh", "droop", "wilt", "dry", "dormant"];

  function wardrobeStageName() {
    return WD_STAGES[WD.stage] || "";
  }

  /** The rom as the form would save it, for previews (preview_stage drives the wilt slider). */
  function wardrobeRom(over) {
    const base = WD.rom || {};
    const o = over || {};
    const t = o.type || WD.type;
    const fit = window.RomFit;
    const isCart = t === "classicboi" || t === "julie";
    const st = wardrobeStageName();
    const r = {
      id: base.id || (document.getElementById("r_id") || {}).value || "new-rom",
      producer_id: (document.getElementById("r_producer") || {}).value || base.producer_id || "",
      name: (document.getElementById("r_name") || {}).value || "ROM NAME",
      chip_code: (document.getElementById("r_chip") || {}).value || "",
      case_shell: isCart ? t : getCaseShell(),
      julie_tint: getJulieTint(),
      case_type: t,
      case_look: o.look !== undefined ? o.look : WD.look,
      daily: WD.daily,
    };
    if (WD.decay !== null && !o.type) r.case_decay = WD.decay;
    if (st) {
      r.preview_stage = st;
      r.preview_thirsty = st !== "bloom" && st !== "fresh";
    }
    if (fit && o.mini) r.preview_thirsty = false;
    return r;
  }

  const FALLBACK_TYPES = [
    { id: "cubie", name: "Cubie", pack: "BASICS", cart: false, decay_default: false, default_look: "" },
    { id: "flowerpot", name: "Flower pot", pack: "BASICS", cart: false, decay_default: true, default_look: "" },
    { id: "icon", name: "Icon", pack: "BASICS", cart: false, decay_default: false, default_look: "" },
    { id: "classicboi", name: "classicboi", pack: "CLASSIC", cart: true, decay_default: false, default_look: "" },
    { id: "julie", name: "julie", pack: "CLASSIC", cart: true, decay_default: false, default_look: "" },
  ];
  function wardrobeTypes() {
    const fit = window.RomFit;
    const types = (fit && fit.types && fit.types()) || [];
    if (types.length) return types;
    return FALLBACK_TYPES.slice();
  }
  function wardrobeTypeInfo(t) {
    return wardrobeTypes().find((x) => x.id === t) || null;
  }

  function wardrobeMini(over) {
    const r = wardrobeRom(Object.assign({ mini: true }, over));
    delete r.preview_stage;
    r.case_decay = false;
    return `<span class="rc-wd-mini" aria-hidden="true">${romFaceHtml(r)}</span>`;
  }

  function renderWardrobe() {
    const fit = window.RomFit;
    const typesEl = document.getElementById("r_wd_types");
    const looksEl = document.getElementById("r_wd_looks");
    const opts = document.getElementById("r_wd_opts");
    const types = wardrobeTypes();
    WD.ready = types.length > 0;
    if (!typesEl) return;
    if (opts) opts.hidden = false;
    const tintRow = document.getElementById("r_julie_tint_row");
    if (tintRow) tintRow.hidden = WD.type !== "julie";
    typesEl.innerHTML = types
      .map(
        (t) =>
          `<button type="button" class="rc-shell-btn rc-wd-chip${t.id === WD.type ? " is-on" : ""}" data-wd-type="${esc(t.id)}"` +
          (t.cart ? ` data-shell="${esc(t.id)}"` : "") +
          ` title="${esc(t.name)} · ${esc(t.pack)}">` +
          wardrobeMini({ type: t.id, look: "" }) +
          `<span class="rc-wd-chip-name">${esc(t.name)}</span></button>`
      )
      .join("");
    typesEl.querySelectorAll("[data-wd-type]").forEach((b) => {
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        wardrobePickType(b.getAttribute("data-wd-type"));
      });
    });
    const looks = (fit && fit.looksFor ? fit.looksFor(WD.type) : []).filter((lk) => !lk.only_roms.length || lk.only_roms.includes(wardrobeRom().id));
    if (looksEl) {
      looksEl.hidden = !looks.length;
      const info = wardrobeTypeInfo(WD.type);
      const cur = WD.look || (info && info.default_look) || "";
      looksEl.innerHTML = looks
        .map(
          (lk) =>
            `<button type="button" class="rc-shell-btn rc-wd-chip${lk.key === cur ? " is-on" : ""}" data-wd-look="${esc(lk.key)}" title="${esc(lk.key)}">` +
            wardrobeMini({ type: WD.type, look: lk.key }) +
            `<span class="rc-wd-chip-name">${esc(lk.name)}</span></button>`
        )
        .join("");
      looksEl.querySelectorAll("[data-wd-look]").forEach((b) => {
        b.addEventListener("click", (ev) => {
          ev.preventDefault();
          WD.look = b.getAttribute("data-wd-look");
          renderWardrobe();
          updatePlatePreview();
        });
      });
    }
    const dec = document.getElementById("r_case_decay");
    if (dec) dec.checked = WD.decay !== null ? WD.decay : (fit && fit.decayOn ? fit.decayOn(wardrobeRom({ type: WD.type })) : WD.type === "flowerpot");
    const daily = document.getElementById("r_daily");
    if (daily) daily.checked = WD.daily;
    const sl = document.getElementById("r_wd_stage");
    if (sl) sl.value = String(WD.stage);
    const lab = document.getElementById("r_wd_stage_lab");
    if (lab) lab.textContent = wardrobeStageName() || "now";
  }

  function wardrobePickType(t) {
    if (t === WD.type) return;
    WD.look = "";
    WD.decay = null;
    if (t === "classicboi" || t === "julie") setCaseShell(t);
    WD.type = t;
    renderWardrobe();
    updatePlatePreview();
  }

  function wardrobeLoad(r) {
    const fit = window.RomFit;
    WD.rom = r || null;
    WD.stage = 0;
    WD.daily = !!(r && r.daily === true);
    WD.decay = r && typeof r.case_decay === "boolean" ? r.case_decay : null;
    WD.type = fit && r ? fit.type(r) : getCaseShell();
    WD.look = (r && r.case_look) || "";
    renderWardrobe();
    updatePlatePreview();
  }

  /** Only what differs from the defaults is filed; "" clears the field. */
  function wardrobeFields() {
    const known = wardrobeTypes().some((t) => t.id === WD.type) || ["classicboi", "julie", "cubie", "flowerpot", "icon"].includes(WD.type);
    if (!known) return {};
    const info = wardrobeTypeInfo(WD.type);
    const isCart = WD.type === "classicboi" || WD.type === "julie";
    const keepCartType = WD.rom && WD.rom.case_type === WD.type;
    const look = WD.look && !(info && WD.look === info.default_look) ? WD.look : "";
    const decayDefault = !!(info && info.decay_default);
    return {
      case_type: isCart && !keepCartType ? "" : WD.type,
      case_look: look,
      case_decay: WD.decay === null || WD.decay === decayDefault ? "" : WD.decay,
      daily: WD.daily ? true : "",
    };
  }

  async function wardrobeInstall() {
    const fit = window.RomFit;
    const msg = document.getElementById("r_wd_msg");
    const box = document.getElementById("r_wd_path");
    const api = window.pywebview && window.pywebview.api;
    let path = "";
    if (api && typeof api.pick_romfit === "function") {
      path = (await api.pick_romfit()) || "";
    } else if (box) {
      if (box.hidden || !box.value.trim()) {
        box.hidden = false;
        box.focus();
        if (msg) msg.textContent = "paste the .romfit path, then Install again";
        return;
      }
      path = box.value.trim();
    }
    if (!path || !fit) return;
    if (msg) msg.textContent = "installing…";
    try {
      const res = await fetch(fit.base + "/cases/install", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ path }),
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || "install refused");
      await fit.reload();
      if (box) {
        box.value = "";
        box.hidden = true;
      }
      if (msg) msg.textContent = j.message || "installed";
      renderWardrobe();
      updatePlatePreview();
    } catch (ex) {
      if (msg) msg.textContent = ex.message;
    }
  }

  (function wireWardrobe() {
    const dec = document.getElementById("r_case_decay");
    if (dec) {
      dec.addEventListener("change", () => {
        WD.decay = dec.checked;
        updatePlatePreview();
      });
    }
    const daily = document.getElementById("r_daily");
    if (daily) {
      daily.addEventListener("change", () => {
        WD.daily = daily.checked;
        updatePlatePreview();
      });
    }
    const sl = document.getElementById("r_wd_stage");
    if (sl) {
      sl.addEventListener("input", () => {
        WD.stage = Number(sl.value) || 0;
        const lab = document.getElementById("r_wd_stage_lab");
        if (lab) lab.textContent = wardrobeStageName() || "now";
        updatePlatePreview();
      });
    }
    const inst = document.getElementById("r_wd_install");
    if (inst) inst.addEventListener("click", (ev) => {
      ev.preventDefault();
      wardrobeInstall();
    });
    if (window.RomFit) {
      window.RomFit.ready.then(() => {
        renderTintSwatches();
        setJulieTint(getJulieTint());
        if (dlgR && dlgR.open) {
          WD.type = WD.rom ? window.RomFit.type(WD.rom) : getCaseShell();
          renderWardrobe();
          updatePlatePreview();
        }
      });
    }
  })();

  function openRomForm(r) {
    document.getElementById("dlgRomTitle").textContent = r ? "Edit ROM" : "New ROM";
    document.getElementById("r_id").value = r ? r.id : "";
    document.getElementById("r_producer").value = r
      ? r.producer_id
      : openProducerId || "";
    document.getElementById("r_name").value = r ? r.name || "" : "";
    document.getElementById("r_chip").value = r ? r.chip_code || "" : "";
    document.getElementById("r_desc").value = r ? r.description || "" : "";
    document.getElementById("r_status").value = r ? r.status || "idea" : "idea";
    document.getElementById("r_address").value = r ? r.address || "" : "";
    document.getElementById("r_launcher").checked = r
      ? r.launcher_show !== false &&
        (r.launcher_show === true ||
          (r.status === "desk" || r.status === "shipped") && !!r.address)
      : true;
    if (r && r.launcher_show === false) {
      document.getElementById("r_launcher").checked = false;
    }
    document.getElementById("r_notes").value = r ? r.notes || "" : "";
    document.getElementById("r_plate_css").value = r ? r.plate_css || "" : "";
    setCaseShell(r && r.case_shell === "julie" ? "julie" : "classicboi");
    renderTintSwatches();
    setJulieTint((r && r.julie_tint) || "red");
    wardrobeLoad(r);
    document.getElementById("r_delete").hidden = !r;
    document.getElementById("r_delete").textContent = isCatHidden(r) ? "Show again" : "Hide from catalog";
    document.getElementById("r_err").hidden = true;
    updatePlatePreview();
    showEditor(dlgR);
  }

  const plateCssEl = document.getElementById("r_plate_css");
  const romNameEl = document.getElementById("r_name");
  const romChipEl = document.getElementById("r_chip");
  if (plateCssEl) plateCssEl.addEventListener("input", updatePlatePreview);
  if (romNameEl) romNameEl.addEventListener("input", updatePlatePreview);
  if (romChipEl) romChipEl.addEventListener("input", updatePlatePreview);
  document.querySelectorAll(".rc-shell-btn").forEach((b) => {
    b.addEventListener("click", (ev) => {
      ev.preventDefault();
      setCaseShell(b.getAttribute("data-shell"));
    });
  });
  renderTintSwatches();
  const julieColor = document.getElementById("r_julie_color");
  const julieHex = document.getElementById("r_julie_hex");
  const julieSwatch = document.getElementById("r_julie_swatch");
  if (julieColor && julieSwatch && window.ColorPick) {
    ColorPick.wireInput(julieSwatch, julieColor, { fallback: "#c01830", event: "input" }); // skin-lint: data (default julie plastic)
  }
  if (julieColor) {
    julieColor.addEventListener("input", () => {
      setJulieTint(julieColor.value);
    });
  }
  if (julieHex) {
    julieHex.addEventListener("change", () => {
      let v = julieHex.value.trim();
      if (v && !v.startsWith("#")) v = "#" + v;
      setJulieTint(v || "red");
    });
  }

  async function post(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || "drawer refused");
    data = j.catalog;
    setKicker();
    return j;
  }

  formP.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = document.getElementById("p_err");
    err.hidden = true;
    try {
      await post("/api/producer", {
        action: "upsert",
        id: document.getElementById("p_id").value,
        name: document.getElementById("p_name").value,
        chip_code: document.getElementById("p_chip").value,
        mission: document.getElementById("p_mission").value,
        hands_ven: document.getElementById("p_hands").value,
        address: document.getElementById("p_address").value,
        notes: document.getElementById("p_notes").value,
      });
      dlgP.close();
      if (openProducerId) openProducer(openProducerId);
      else showProducers();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  });

  formR.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = document.getElementById("r_err");
    err.hidden = true;
    try {
      await post("/api/rom", {
        action: "upsert",
        id: document.getElementById("r_id").value,
        producer_id: document.getElementById("r_producer").value,
        name: document.getElementById("r_name").value,
        chip_code: document.getElementById("r_chip").value,
        description: document.getElementById("r_desc").value,
        status: document.getElementById("r_status").value,
        address: document.getElementById("r_address").value,
        launcher_show: document.getElementById("r_launcher").checked,
        notes: document.getElementById("r_notes").value,
        plate_css: document.getElementById("r_plate_css").value,
        case_shell: getCaseShell(),
        julie_tint: getJulieTint(),
        ...wardrobeFields(),
      });
      dlgR.close();
      if (openProducerId) openProducer(openProducerId);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  });

  document.getElementById("p_cancel").onclick = () => dlgP.close();
  document.getElementById("r_cancel").onclick = () => dlgR.close();
  const btnBack = document.getElementById("btnBack");
  if (btnBack) btnBack.onclick = () => showProducers();
  document.getElementById("btnNewProducer").onclick = () => openProducerForm(null);
  document.getElementById("btnNewRom").onclick = () => {
    if (!openProducerId) return;
    openRomForm(null);
  };

  /* ── In-ROM confirm (replaces the browser confirm) ───────── */
  const dlgC = document.getElementById("dlgConfirm");
  let confirmDone = null;
  function askConfirm(opts) {
    return new Promise((resolve) => {
      if (confirmDone) confirmDone(false);
      confirmDone = resolve;
      document.getElementById("confirmTitle").textContent = opts.title || "";
      document.getElementById("confirmMsg").textContent = opts.text || "";
      const yes = document.getElementById("confirmYes");
      yes.textContent = opts.ok || "OK";
      yes.className = "rc-btn " + (opts.danger ? "rc-btn-danger" : "rc-btn-primary");
      document.getElementById("confirmNo").textContent = opts.cancel || "Cancel";
      dlgC.returnValue = "";
      if (!dlgC.open) dlgC.showModal();
      // the safe choice gets focus, so Enter does not hide or discard by accident
      document.getElementById("confirmNo").focus();
    });
  }
  function finishConfirm(v) {
    const done = confirmDone;
    confirmDone = null;
    if (dlgC.open) dlgC.close();
    if (done) done(v);
  }
  document.getElementById("confirmYes").addEventListener("click", () => finishConfirm(true));
  document.getElementById("confirmNo").addEventListener("click", () => finishConfirm(false));
  dlgC.addEventListener("cancel", (e) => {
    e.preventDefault();
    finishConfirm(false);
  });
  dlgC.addEventListener("click", (e) => {
    if (e.target === dlgC) finishConfirm(false);
  });

  /* ── Hidden from the catalog ─────────────────────────────── */
  let showHidden = false;
  function isCatHidden(x) {
    return !!(x && x.catalog_hidden === true);
  }
  function romCatHidden(r) {
    return isCatHidden(r) || isCatHidden(producerById(r.producer_id));
  }
  function paintShowHidden(btn, count) {
    if (!btn) return;
    btn.hidden = count === 0 && !showHidden;
    btn.textContent = (showHidden ? "Showing hidden" : "Show hidden") + (count ? " (" + count + ")" : "");
    btn.setAttribute("aria-pressed", showHidden ? "true" : "false");
  }
  function toggleShowHidden() {
    showHidden = !showHidden;
    if (openProducerId && !viewProducer.hidden) openProducer(openProducerId);
    else showProducers();
  }
  ["btnShowHidden", "btnShowHiddenRoms"].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener("click", toggleShowHidden);
  });
  async function setCatHidden(kind, id, hidden) {
    try {
      await post(kind === "producer" ? "/api/producer" : "/api/rom", { action: hidden ? "hide" : "show", id });
      const name = kind === "producer" ? (producerById(id) || {}).name : (romById(id) || {}).name;
      say((name || id) + (hidden ? " is hidden from the catalog. Show hidden brings it back." : " is back in the catalog."));
      return true;
    } catch (ex) {
      say(ex.message, "error");
      return false;
    }
  }

  /** Hide a producer from the catalog (its ROM cards hide with it). Nothing is deleted. fromEditor closes the editor first. */
  async function removeProducer(id, fromEditor) {
    if (!id) return;
    const p = producerById(id);
    if (isCatHidden(p)) {
      if (await setCatHidden("producer", id, false)) {
        if (fromEditor) dlgP.close();
        else showProducers();
      }
      return;
    }
    const ok = await askConfirm({
      title: "Hide from catalog",
      text: "Hide “" + ((p && p.name) || id) + "” and its ROM cards from the catalog?\nNothing is deleted. Show hidden brings it back.",
      ok: "Hide from catalog",
      danger: true,
    });
    if (!ok) return;
    if (!(await setCatHidden("producer", id, true))) return;
    if (fromEditor) dlgP.close();
    showProducers();
  }

  /** Hide one ROM card from the catalog. Nothing is deleted. */
  async function removeRom(id, fromEditor) {
    if (!id) return;
    const r = romById(id);
    if (isCatHidden(r)) {
      if (await setCatHidden("rom", id, false)) {
        if (fromEditor) dlgR.close();
        else if (openProducerId && producerById(openProducerId)) openProducer(openProducerId);
      }
      return;
    }
    const ok = await askConfirm({
      title: "Hide from catalog",
      text: "Hide “" + ((r && r.name) || id) + "” from the catalog?\nNothing is deleted. Show hidden brings it back.",
      ok: "Hide from catalog",
      danger: true,
    });
    if (!ok) return;
    if (!(await setCatHidden("rom", id, true))) return;
    if (fromEditor) dlgR.close();
    if (openProducerId && producerById(openProducerId)) openProducer(openProducerId);
    else showProducers();
  }

  document.getElementById("p_delete").onclick = () =>
    removeProducer(document.getElementById("p_id").value, true);
  document.getElementById("r_delete").onclick = () =>
    removeRom(document.getElementById("r_id").value, true);

  /* ── Editors as full pages ────────────────────────────────
     Same <form>s, same fields/ids, same submit + delete handlers and API
     calls as before. Only the container changed: the dialog now opens
     in-page (show) instead of as a tiny modal (showModal). */
  let editorCtx = null;

  function editorSnapshot(form) {
    return Array.from(form.elements)
      .filter((el) => el.id)
      .map((el) => el.id + "=" + (el.type === "checkbox" ? el.checked : el.value))
      .join("\u0001");
  }

  function editorDirty(dlg) {
    const form = dlg === dlgR ? formR : formP;
    return !!(dlg.open && dlg._rcSnap != null && editorSnapshot(form) !== dlg._rcSnap);
  }

  function autoGrow(ta) {
    if (!ta || !ta.isConnected) return;
    ta.style.height = "auto";
    ta.style.height = ta.scrollHeight + 2 + "px";
  }

  function editorCrumbs(parts) {
    return parts
      .map((pt) =>
        pt.go
          ? `<button type="button" class="rc-crumb" data-ed-go="${esc(pt.go)}">${esc(pt.label)}</button>`
          : `<span class="rc-crumb-here" aria-current="page">${esc(pt.label)}</span>`
      )
      .join(`<span class="rc-crumb-sep" aria-hidden="true">›</span>`);
  }

  function showEditor(dlg) {
    const isRom = dlg === dlgR;
    const form = isRom ? formR : formP;
    const rid = isRom ? document.getElementById("r_id").value : "";
    const pid = isRom ? document.getElementById("r_producer").value : document.getElementById("p_id").value;
    const p = pid ? producerById(pid) : null;
    const r = rid ? romById(rid) : null;
    editorCtx = {
      kind: isRom ? "rom" : "producer",
      romId: rid || null,
      producerId: pid || null,
      isNew: isRom ? !rid : !pid,
      ids: ((isRom ? data.roms : data.producers) || []).map((x) => x.id),
      route: null,
    };

    const parts = [{ label: "Producers", go: "home" }];
    if (isRom) {
      if (p) parts.push({ label: p.name || p.id, go: "producer:" + p.id });
      if (r) parts.push({ label: r.name || r.id, go: "rom:" + r.id });
      parts.push({ label: r ? "Edit" : "New ROM" });
    } else if (p) {
      parts.push({ label: p.name || p.id, go: "producer:" + p.id }, { label: "Edit" });
    } else {
      parts.push({ label: "New producer" });
    }
    const nav = document.getElementById(isRom ? "r_crumbs" : "p_crumbs");
    if (nav) nav.innerHTML = editorCrumbs(parts);
    const sub = document.getElementById(isRom ? "r_sub" : "p_sub");
    if (sub) {
      sub.textContent = isRom
        ? r
          ? (r.name || r.id) + (p ? " · " + p.name : "")
          : p
          ? "New ROM for " + p.name
          : "New ROM"
        : p
        ? p.name || p.id
        : "A new maker for the catalog";
    }
    dlg.style.setProperty("--hue", producerHue(pid));

    // the form becomes the page
    viewProducers.hidden = true;
    viewProducer.hidden = true;
    if (viewRom) viewRom.hidden = true;

    // own URL so refresh stays in the editor
    writeNav(pid || "");
    const hash = isRom
      ? rid
        ? "#edit-r=" + encodeURIComponent(rid)
        : "#new-r=" + encodeURIComponent(pid)
      : pid
      ? "#edit-p=" + encodeURIComponent(pid)
      : "#new-p";
    try {
      const u = new URL(window.location.href);
      history.replaceState(null, "", u.pathname + u.search + hash);
    } catch (e) {
      /* */
    }

    if (!dlg.open) dlg.show();
    form.querySelectorAll("textarea").forEach(autoGrow);
    dlg._rcSnap = editorSnapshot(form);
    const first = document.getElementById(isRom ? "r_name" : "p_name");
    if (first) first.focus({ preventScroll: true });
    const main = document.querySelector(".rc-main");
    if (main) main.scrollTop = 0;
  }

  async function askDiscard(dlg) {
    if (!editorDirty(dlg)) return true;
    return askConfirm({
      title: "Unsaved changes",
      text: "Discard your unsaved changes?",
      ok: "Discard",
      cancel: "Keep editing",
      danger: true,
    });
  }

  async function leaveEditor(dlg, route) {
    if (!(await askDiscard(dlg))) return false;
    if (editorCtx) editorCtx.route = route || null;
    dlg._rcSnap = null;
    dlg.close();
    return true;
  }

  function afterEditorClose(dlg) {
    const ctx = editorCtx;
    editorCtx = null;
    dlg._rcSnap = null;
    returnToRomAfterEdit = null;
    if (!data) return;
    const route = (ctx && ctx.route) || "";
    if (route === "home") return showProducers();
    if (route.startsWith("producer:") && producerById(route.slice(9))) return openProducer(route.slice(9));
    if (route.startsWith("rom:") && romById(route.slice(4))) return showRom(route.slice(4));
    const fromShelf = romEditorFrom === "shelf";
    romEditorFrom = null;
    if (ctx && ctx.kind === "rom") {
      if (fromShelf && !ctx.isNew) {
        const pid = ctx.producerId || openProducerId;
        if (pid && producerById(pid)) return openProducer(pid);
        return showProducers();
      }
      if (ctx.romId && romById(ctx.romId)) return showRom(ctx.romId);
      if (ctx.isNew) {
        const fresh = (data.roms || []).find((x) => !ctx.ids.includes(x.id));
        if (fresh) return showRom(fresh.id);
      }
      const pid = ctx.producerId || openProducerId;
      if (pid && producerById(pid)) return openProducer(pid);
      return showProducers();
    }
    if (ctx && ctx.kind === "producer") {
      if (ctx.producerId && producerById(ctx.producerId)) return openProducer(ctx.producerId);
      if (ctx.isNew) {
        const fresh = (data.producers || []).find((x) => !ctx.ids.includes(x.id));
        if (fresh) return openProducer(fresh.id);
      }
      return showProducers();
    }
    if (openProducerId && producerById(openProducerId)) openProducer(openProducerId);
    else showProducers();
  }

  dlgR.addEventListener("close", () => afterEditorClose(dlgR));
  dlgP.addEventListener("close", () => afterEditorClose(dlgP));

  [
    [formR, dlgR, "r_cancel"],
    [formP, dlgP, "p_cancel"],
  ].forEach(([form, dlg, cancelId]) => {
    // unsaved-changes guard runs before the existing cancel handler
    form.addEventListener(
      "click",
      (e) => {
        const t = e.target instanceof Element ? e.target : null;
        if (!t) return;
        if (t.closest("#" + cancelId)) {
          if (editorDirty(dlg)) {
            // ask in the ROM's own dialog; the editor's own Cancel runs only if the answer is Discard
            e.stopPropagation();
            e.preventDefault();
            askDiscard(dlg).then((ok) => {
              if (!ok) return;
              dlg._rcSnap = null;
              dlg.close();
            });
          } else {
            dlg._rcSnap = null;
          }
          return;
        }
        const go = t.closest("[data-ed-go]");
        if (go) {
          e.preventDefault();
          leaveEditor(dlg, go.getAttribute("data-ed-go"));
        }
      },
      true
    );
    form.addEventListener("input", (e) => {
      if (e.target && e.target.tagName === "TEXTAREA") autoGrow(e.target);
    });
  });

  /* ── Right-click / long-press menus ───────────────────────
     Producer tiles, producer page, ROM cards and the ROM page. Escape, a click
     outside, scrolling or resizing closes the menu; arrows move; it stays on screen. */
  let ctxEl = null;
  let ctxOpener = null;
  let lpTimer = null;
  let lpPoint = null;
  let lpFired = false;

  function closeMenu(refocus) {
    if (!ctxEl) return;
    ctxEl.remove();
    ctxEl = null;
    const back = ctxOpener;
    ctxOpener = null;
    if (refocus && back && document.contains(back)) back.focus({ preventScroll: true });
  }

  function copyText(text, what) {
    const done = () => say(what + " copied.");
    const fail = () => say("Could not copy the " + what.toLowerCase() + ".", "error");
    function legacy() {
      const ta = document.createElement("textarea");
      ta.className = "rc-copybuf";
      ta.value = text;
      ta.setAttribute("readonly", "");
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (e) {
        ok = false;
      }
      ta.remove();
      if (ok) done();
      else fail();
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, legacy);
    } else {
      legacy();
    }
  }

  function showMenu(items, x, y, opener) {
    closeMenu(false);
    const menu = document.createElement("div");
    menu.className = "rc-ctx";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Actions");
    items.forEach((it) => {
      if (it === "-") {
        const sep = document.createElement("div");
        sep.className = "rc-ctx-sep";
        sep.setAttribute("role", "separator");
        menu.appendChild(sep);
        return;
      }
      const b = document.createElement("button");
      b.type = "button";
      b.className = "rc-ctx-item" + (it.danger ? " is-danger" : "");
      b.setAttribute("role", "menuitem");
      b.tabIndex = -1;
      b.textContent = it.label;
      if (window.rwMenuIcon) window.rwMenuIcon(b, it.label);
      b.addEventListener("click", () => {
        closeMenu(false);
        it.run();
      });
      menu.appendChild(b);
    });
    menu.addEventListener("keydown", (e) => {
      const btns = Array.from(menu.querySelectorAll(".rc-ctx-item"));
      const at = btns.indexOf(document.activeElement);
      let to = -1;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        closeMenu(true);
        return;
      }
      if (e.key === "ArrowDown") to = at < 0 ? 0 : (at + 1) % btns.length;
      else if (e.key === "ArrowUp") to = at < 0 ? btns.length - 1 : (at - 1 + btns.length) % btns.length;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = btns.length - 1;
      if (to >= 0) {
        e.preventDefault();
        btns[to].focus();
      }
    });
    document.body.appendChild(menu);
    const pad = 6;
    const box = menu.getBoundingClientRect();
    const left = Math.max(pad, Math.min(x, window.innerWidth - box.width - pad));
    const top = Math.max(pad, Math.min(y, window.innerHeight - box.height - pad));
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    ctxEl = menu;
    ctxOpener = opener || null;
    const first = menu.querySelector(".rc-ctx-item");
    if (first) first.focus({ preventScroll: true });
  }

  function producerMenu(pid, where) {
    const p = producerById(pid);
    if (!p) return null;
    const out = [];
    if (where === "tile") out.push({ label: "Open", run: () => openProducer(pid) });
    out.push({ label: "Edit Producer", run: () => openProducerForm(p) });
    out.push({
      label: "+ ROM",
      run: () => {
        openProducer(pid);
        openRomForm(null);
      },
    });
    out.push("-");
    if (String(p.chip_code || "").trim()) {
      out.push({ label: "Copy Chip Code", run: () => copyText(p.chip_code, "Chip code") });
    }
    out.push({ label: "Copy Producer ID", run: () => copyText(p.id, "Producer ID") });
    out.push("-");
    out.push(
      isCatHidden(p)
        ? { label: "Show again", run: () => removeProducer(pid, false) }
        : { label: "Hide from catalog…", danger: true, run: () => removeProducer(pid, false) }
    );
    return out;
  }

  function romMenu(rid, where) {
    const r = romById(rid);
    if (!r) return null;
    const p = producerById(r.producer_id);
    const onShelf = r.launcher_show !== false;
    const out = [];
    if (where === "card") out.push({ label: "Open", run: () => showRom(rid) });
    out.push({
      label: "Edit ROM",
      run: () => {
        if (where === "page") returnToRomAfterEdit = rid;
        romEditorFrom = where === "card" ? "shelf" : where;
        openRomForm(r);
      },
    });
    out.push({
      label: onShelf ? "Hide from Launcher" : "Show on Launcher",
      run: () => toggleLauncher(rid),
    });
    if (where === "page" && p) {
      out.push({ label: "Back to " + (p.name || p.id), run: () => openProducer(p.id) });
    }
    out.push("-");
    if (String(r.chip_code || "").trim()) {
      out.push({ label: "Copy Chip Code", run: () => copyText(r.chip_code, "Chip code") });
    }
    out.push({ label: "Copy ROM ID", run: () => copyText(r.id, "ROM ID") });
    out.push("-");
    out.push(
      isCatHidden(r)
        ? { label: "Show again", run: () => removeRom(rid, false) }
        : { label: "Hide from catalog…", danger: true, run: () => removeRom(rid, false) }
    );
    return out;
  }

  /** The menu for whatever was right-clicked, or null (the browser's own menu then stays). */
  function menuFor(t) {
    if (!data || t.closest("dialog, input, textarea, select, [contenteditable]")) return null;
    let items = null;
    const tile = t.closest("[data-open]");
    const slot = t.closest(".rc-rom-slot");
    if (tile && producerShelf.contains(tile)) {
      items = producerMenu(tile.getAttribute("data-open"), "tile");
    } else if (slot && romBins.contains(slot)) {
      const view = slot.querySelector("[data-view-rom]");
      items = view ? romMenu(view.getAttribute("data-view-rom"), "card") : null;
    } else if (viewRom && !viewRom.hidden && viewRom.contains(t)) {
      items = openRomId ? romMenu(openRomId, "page") : null;
    } else if (!viewProducer.hidden && viewProducer.contains(t) && openProducerId) {
      items = producerMenu(openProducerId, "page");
    }
    if (!items) return null;
    const sel = String((window.getSelection && window.getSelection().toString()) || "").trim();
    if (sel && (viewRom.contains(t) || viewProducer.contains(t))) {
      items = [{ label: "Copy Selection", run: () => copyText(sel, "Selection") }, "-"].concat(items);
    }
    return items;
  }

  document.addEventListener("contextmenu", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    clearTimeout(lpTimer);
    if (t.closest(".rc-ctx")) {
      e.preventDefault();
      return;
    }
    const items = menuFor(t);
    if (!items) {
      closeMenu(false);
      return;
    }
    e.preventDefault();
    const opener = t.closest("button, a[href], [tabindex]");
    let x = e.clientX;
    let y = e.clientY;
    if (!x && !y && opener) {
      // opened from the keyboard (Menu key / Shift+F10): under the focused control
      const rc = opener.getBoundingClientRect();
      x = rc.left + 12;
      y = rc.bottom - 6;
    }
    showMenu(items, x, y, opener);
  });

  // long-press on a phone / iPad (iOS has no contextmenu event for touch)
  document.addEventListener(
    "touchstart",
    (e) => {
      clearTimeout(lpTimer);
      const t = e.target instanceof Element ? e.target : null;
      if (!t || e.touches.length !== 1 || t.closest(".rc-ctx")) return;
      const pt = e.touches[0];
      lpPoint = { x: pt.clientX, y: pt.clientY, t };
      lpTimer = setTimeout(() => {
        lpTimer = null;
        const items = lpPoint && menuFor(lpPoint.t);
        if (!items) return;
        lpFired = true;
        setTimeout(() => (lpFired = false), 800);
        showMenu(items, lpPoint.x, lpPoint.y, lpPoint.t.closest("button, a[href], [tabindex]"));
      }, 600);
    },
    { passive: true }
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!lpPoint || !lpTimer) return;
      const pt = e.touches[0];
      if (Math.abs(pt.clientX - lpPoint.x) > 10 || Math.abs(pt.clientY - lpPoint.y) > 10) {
        clearTimeout(lpTimer);
        lpTimer = null;
      }
    },
    { passive: true }
  );
  ["touchend", "touchcancel"].forEach((n) =>
    document.addEventListener(n, () => {
      clearTimeout(lpTimer);
      lpTimer = null;
    })
  );
  document.addEventListener(
    "click",
    (e) => {
      if (lpFired) {
        lpFired = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (ctxEl && !(e.target instanceof Node && ctxEl.contains(e.target))) closeMenu(false);
    },
    true
  );
  document.addEventListener(
    "scroll",
    (e) => {
      if (ctxEl && !(e.target instanceof Node && ctxEl.contains(e.target))) closeMenu(false);
    },
    true
  );
  window.addEventListener("blur", () => closeMenu(false));
  window.addEventListener("resize", () => closeMenu(false));

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (dlgC.open) return;
    const dlg = dlgR.open ? dlgR : dlgP.open ? dlgP : null;
    if (!dlg) return;
    e.preventDefault();
    const btn = document.getElementById(dlg === dlgR ? "r_cancel" : "p_cancel");
    if (btn) btn.click();
  });

  window.addEventListener("beforeunload", (e) => {
    if (editorDirty(dlgR) || editorDirty(dlgP)) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  window.addEventListener("resize", () => {
    const dlg = dlgR.open ? dlgR : dlgP.open ? dlgP : null;
    if (dlg) dlg.querySelectorAll("textarea").forEach(autoGrow);
  });

  /** Refresh while editing: #edit-r= / #new-r= / #edit-p= / #new-p */
  function resumeEditor(h) {
    let m;
    if ((m = h.match(/^edit-r=([^&]+)(&wardrobe)?$/))) {
      const r = romById(decodeURIComponent(m[1]));
      if (r) {
        showRom(r.id);
        romEditorFrom = "page";
        openRomForm(r);
        if (m[2]) {
          // opened from the launcher's "Change case…"
          const wd = document.getElementById("r_wardrobe");
          if (wd) setTimeout(() => wd.scrollIntoView({ block: "center" }), 60);
        }
      }
    } else if ((m = h.match(/^new-r=(.+)$/))) {
      const pid = decodeURIComponent(m[1]);
      if (producerById(pid)) {
        openProducer(pid);
        openRomForm(null);
      }
    } else if ((m = h.match(/^edit-p=(.+)$/))) {
      const p = producerById(decodeURIComponent(m[1]));
      if (p) {
        openProducer(p.id);
        openProducerForm(p);
      }
    } else if (h === "new-p") {
      showProducers();
      openProducerForm(null);
    }
  }

  fetch("/api/catalog?_=" + Date.now())
    .then((r) => r.json())
    .then((j) => {
      data = j;
      setKicker();
      // Restore bay after refresh (hash / ?p= / localStorage) — stay where you were editing
      const edHash = (window.location.hash || "").replace(/^#/, "");
      const resume = readNavProducerId();
      const resumeRom = readNavRomId();
      if (resumeRom && romById(resumeRom)) {
        showRom(resumeRom);
      } else if (resume && producerById(resume)) {
        openProducer(resume);
      } else {
        showProducers();
      }
      resumeEditor(edHash);
    })
    .catch((e) => {
      if (kicker) kicker.textContent = "catalog locked: " + e.message;
    });

  // Browser back/forward between home and a producer bay
  window.addEventListener("hashchange", () => {
    if (!data) return;
    if (dlgR.open || dlgP.open) return;
    const wdHash = (window.location.hash || "").replace(/^#/, "");
    if (/^edit-r=[^&]+&wardrobe$/.test(wdHash)) {
      resumeEditor(wdHash);
      return;
    }
    const romHash = readNavRomId();
    if (romHash && romById(romHash)) {
      if (openRomId !== romHash) showRom(romHash);
      return;
    }
    const resume = readNavProducerId();
    if (resume && producerById(resume)) {
      if (openProducerId !== resume || openRomId) openProducer(resume);
    } else if (openProducerId) {
      showProducers();
    }
  });
})();
