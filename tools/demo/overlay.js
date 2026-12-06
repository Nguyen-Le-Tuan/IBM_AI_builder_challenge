// Demo overlay for the product walkthrough recording.
// Written by Claude (Anthropic). Demo tooling, not product code.
//
// Injected by Playwright into the MOCK fixture only: the feed (127.0.0.1:8100) and the
// source pages (127.0.0.1:8200) that the card's "Open evidence" link opens.
// One root element on <html> with a CLOSED shadow root, pointer-events: none,
// top z-index. It draws only: a cursor, click ripples, step chips, callouts,
// a spotlight, captions, a corner MOCK badge and a small text panel.
// It never touches the extension's elements, highlights or card.
// The cursor follows real mouse events through passive, capture-phase listeners
// that never call preventDefault or stopPropagation.
(() => {
  // The recorder may allow one more page for a "real public page" scene; that scene has its own badge.
  if (location.origin !== "http://127.0.0.1:8100" && location.origin !== "http://127.0.0.1:8200"
      && window.__iehlDemoRealPage !== true) return;
  if (window.__demo) return;

  const ACCENT = {
    changed: "#E0A800", contradicts: "#E2684F", time_mismatch: "#8B7BD8",
    not_found: "#8A96A6", matches: "#3FA772", neutral: "#2F6FEB",
  };

  const host = document.createElement("iehl-demo-overlay");
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
  <style>
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;
            font-family: "Noto Sans", "DejaVu Sans", sans-serif; -webkit-font-smoothing: antialiased; }
    * { box-sizing: border-box; }
    .layer { position: fixed; inset: 0; pointer-events: none; }
    #spot { position: fixed; border-radius: 12px; box-shadow: 0 0 0 200vmax rgba(15,20,32,0.0);
            transition: box-shadow 350ms ease-out, left 350ms ease-out, top 350ms ease-out,
                        width 350ms ease-out, height 350ms ease-out; opacity: 0; }
    #spot.on { opacity: 1; box-shadow: 0 0 0 200vmax rgba(15,20,32,0.38); }
    #badge { position: fixed; top: 14px; right: 16px; padding: 7px 12px; border-radius: 999px;
             background: rgba(24,30,44,0.86); color: #F5F7FA; font-size: 13px; font-weight: 600; letter-spacing: .1px;
             display: flex; gap: 8px; align-items: center; opacity: 0; transform: translateY(-6px);
             transition: opacity 350ms ease-out, transform 350ms ease-out; backdrop-filter: blur(6px); }
    #badge.on { opacity: 1; transform: none; }
    #badge .dot { width: 8px; height: 8px; border-radius: 50%; background: #F4C95D; }
    #chips { position: fixed; top: 14px; left: 16px; display: flex; gap: 8px; }
    .chip { padding: 7px 13px 7px 8px; border-radius: 999px; background: rgba(255,255,255,0.92);
            color: #5B6472; font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px;
            box-shadow: 0 2px 10px rgba(16,24,40,0.12); opacity: 0; transform: translateY(-6px);
            transition: opacity 300ms ease-out, transform 300ms ease-out, background 300ms, color 300ms; }
    .chip.on { opacity: 1; transform: none; }
    .chip .n { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center;
               background: #E7EAF0; color: #3B4352; font-size: 12px; }
    .chip.active { background: #1F2A44; color: #FFFFFF; }
    .chip.active .n { background: #F4C95D; color: #1F2A44; }
    .chip.done { color: #8A93A3; }
    #caption { position: fixed; left: 50%; bottom: 44px; transform: translate(-50%, 12px); max-width: 74vw;
               padding: 14px 24px; border-radius: 14px; background: rgba(20,26,40,0.88); color: #FFFFFF;
               font-size: 24px; line-height: 1.35; font-weight: 500; text-align: center; opacity: 0;
               transition: opacity 320ms ease-out, transform 320ms ease-out; backdrop-filter: blur(8px);
               box-shadow: 0 8px 30px rgba(10,14,24,0.25); }
    #caption.on { opacity: 1; transform: translate(-50%, 0); }
    .callout { position: fixed; opacity: 0; transition: opacity 300ms ease-out, transform 300ms ease-out; }
    .callout.on { opacity: 1; }
    .ring { position: fixed; border: 2.5px solid var(--c); border-radius: 6px;
            box-shadow: 0 0 0 4px color-mix(in srgb, var(--c) 22%, transparent); }
    .bubble { position: fixed; padding: 9px 14px; border-radius: 10px; background: #FFFFFF; color: #1F2328;
              font-size: 17px; font-weight: 600; line-height: 1.3; white-space: normal; max-width: 300px; width: max-content;
              border: 1.5px solid color-mix(in srgb, var(--c) 55%, white); box-shadow: 0 6px 24px rgba(16,24,40,0.18); }
    .bubble::before { content: ""; display: inline-block; width: 9px; height: 9px; border-radius: 50%;
                      background: var(--c); margin-right: 8px; vertical-align: 0.08em; }
    .bubble small { display: block; font-weight: 500; color: #5B6472; font-size: 13.5px; margin-top: 2px; }
    svg.link { position: fixed; inset: 0; width: 100vw; height: 100vh; overflow: visible; }
    #cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; transform: translate(-3px,-2px);
              filter: drop-shadow(0 2px 3px rgba(0,0,0,0.35)); transition: opacity 200ms; }
    .ripple { position: fixed; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%;
              border: 3px solid #2F6FEB; animation: rip 520ms ease-out forwards; }
    @keyframes rip { from { transform: scale(0.6); opacity: .9; } to { transform: scale(3.2); opacity: 0; } }
    #panel { position: fixed; right: 28px; bottom: 200px; width: 600px; padding: 16px 18px; border-radius: 14px;
             background: rgba(255,255,255,0.97); color: #1F2328; box-shadow: 0 10px 36px rgba(16,24,40,0.22);
             opacity: 0; transform: translateY(10px); transition: opacity 320ms ease-out, transform 320ms ease-out;
             border-top: 5px solid #1F2A44; }
    #panel.on { opacity: 1; transform: none; }
    #panel h3 { margin: 0 0 8px; font-size: 14px; letter-spacing: .4px; text-transform: uppercase; color: #5B6472; }
    #panel pre { margin: 0; white-space: pre-wrap; font: 15px/1.45 "DejaVu Sans Mono", monospace; color: #1F2328; }
  </style>
  <div id="spot"></div>
  <div class="layer" id="callouts"></div>
  <div id="chips"></div>
  <div id="badge"><span class="dot"></span><span id="badgeText"></span></div>
  <div id="panel"><h3 id="panelTitle"></h3><pre id="panelText"></pre></div>
  <div id="caption"></div>
  <div class="layer" id="ripples"></div>
  <svg id="cursor" viewBox="0 0 26 26"><path d="M3 2 L3 21 L8.2 16.4 L11.6 24 L15 22.5 L11.7 15 L18.5 15 Z"
       fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
  `;
  const $ = (id) => root.getElementById(id);
  const cursor = $("cursor");
  let cx = -100, cy = -100;
  function placeCursor(x, y) { cx = x; cy = y; cursor.style.left = x + "px"; cursor.style.top = y + "px"; }
  placeCursor(cx, cy);

  window.addEventListener("mousemove", (e) => placeCursor(e.clientX, e.clientY), { capture: true, passive: true });
  window.addEventListener("mousedown", (e) => {
    const r = document.createElement("div");
    r.className = "ripple"; r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px";
    $("ripples").appendChild(r); setTimeout(() => r.remove(), 600);
  }, { capture: true, passive: true });

  function mount() {
    if (!host.isConnected) document.documentElement.appendChild(host);
  }
  if (document.documentElement) mount();
  document.addEventListener("DOMContentLoaded", mount);

  let calloutSeq = 0;
  const callouts = new Map();

  function bubblePos(rect, side, bw, bh, gap) {
    const vw = innerWidth, vh = innerHeight;
    let x, y;
    if (side === "right") { x = rect.right + gap; y = (rect.top + rect.bottom) / 2 - bh / 2; }
    else if (side === "left") { x = rect.left - gap - bw; y = (rect.top + rect.bottom) / 2 - bh / 2; }
    else if (side === "top") { x = (rect.left + rect.right) / 2 - bw / 2; y = rect.top - gap - bh; }
    else { x = (rect.left + rect.right) / 2 - bw / 2; y = rect.bottom + gap; }
    x = Math.max(12, Math.min(vw - bw - 12, x)); y = Math.max(60, Math.min(vh - bh - 12, y));
    return { x, y };
  }

  window.__demo = {
    badge(text) { $("badgeText").textContent = text; $("badge").classList.add("on"); },
    chips(labels) {
      const c = $("chips"); c.innerHTML = "";
      labels.forEach((t, i) => {
        const el = document.createElement("div"); el.className = "chip";
        el.innerHTML = `<span class="n">${i + 1}</span><span></span>`; el.lastChild.textContent = t;
        c.appendChild(el); setTimeout(() => el.classList.add("on"), 60 + i * 90);
      });
    },
    step(i) {
      Array.from($("chips").children).forEach((el, k) => {
        el.classList.toggle("active", k === i); el.classList.toggle("done", k < i);
      });
    },
    caption(text) {
      const c = $("caption");
      if (!text) { c.classList.remove("on"); return; }
      if (c.classList.contains("on")) {
        c.classList.remove("on");
        setTimeout(() => { c.textContent = text; c.classList.add("on"); }, 260);
      } else { c.textContent = text; requestAnimationFrame(() => c.classList.add("on")); }
    },
    // Keep the caption inside the strip x0..x1 (px), e.g. beside the extension's card so that it never
    // covers the card; call with no arguments to centre it again.
    captionRegion(x0, x1) {
      const c = $("caption");
      if (typeof x0 !== "number" || typeof x1 !== "number") { c.style.left = ""; c.style.maxWidth = ""; c.style.width = ""; return; }
      c.style.left = (x0 + x1) / 2 + "px"; c.style.maxWidth = (x1 - x0) + "px"; c.style.width = "max-content";
    },
    // Put the caption near the top of the window (below the chips) for scenes at the bottom of the page,
    // where a bottom caption would cover the post being checked; call with false to put it back.
    captionTop(on) {
      const c = $("caption");
      if (on) { c.style.bottom = "auto"; c.style.top = "70px"; } else { c.style.bottom = ""; c.style.top = ""; }
    },
    // rect: {left, top, right, bottom} in viewport px; side: where the bubble goes.
    callout(rect, title, sub, side = "right", color = "neutral", gap = 46, pad = 4) {
      const id = ++calloutSeq;
      const c = ACCENT[color] || color;
      const wrap = document.createElement("div"); wrap.className = "callout"; wrap.style.setProperty("--c", c);
      const ring = document.createElement("div"); ring.className = "ring";
      Object.assign(ring.style, { left: rect.left - pad + "px", top: rect.top - pad + "px",
        width: rect.right - rect.left + 2 * pad + "px", height: rect.bottom - rect.top + 2 * pad + "px" });
      const b = document.createElement("div"); b.className = "bubble"; b.textContent = title;
      if (sub) { const s = document.createElement("small"); s.textContent = sub; b.appendChild(s); }
      // a side bubble never grows over its own target: it takes the room that side has
      const room = side === "left" ? rect.left - pad - gap - 12 : side === "right" ? innerWidth - rect.right - pad - gap - 12 : 300;
      b.style.maxWidth = Math.max(150, Math.min(300, room)) + "px";
      wrap.append(ring, b); $("callouts").appendChild(wrap);
      const bw = b.offsetWidth, bh = b.offsetHeight;
      const p = bubblePos({ left: rect.left - pad, top: rect.top - pad, right: rect.right + pad, bottom: rect.bottom + pad },
                          side, bw, bh, gap);
      b.style.left = p.x + "px"; b.style.top = p.y + "px";
      // connector from ring edge to bubble edge
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("class", "link");
      const ax = side === "right" ? rect.right + pad : side === "left" ? rect.left - pad : (rect.left + rect.right) / 2;
      const ay = side === "top" ? rect.top - pad : side === "bottom" ? rect.bottom + pad : (rect.top + rect.bottom) / 2;
      const bx = side === "right" ? p.x : side === "left" ? p.x + bw : p.x + bw / 2;
      const by = side === "top" ? p.y + bh : side === "bottom" ? p.y : p.y + bh / 2;
      svg.innerHTML = `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="${c}" stroke-width="2.5"/>
                       <circle cx="${ax}" cy="${ay}" r="4" fill="${c}"/>`;
      wrap.insertBefore(svg, b);
      wrap.style.transform = side === "left" ? "translateX(8px)" : side === "right" ? "translateX(-8px)" : "translateY(6px)";
      requestAnimationFrame(() => { wrap.classList.add("on"); wrap.style.transform = "none"; });
      callouts.set(id, wrap);
      return id;
    },
    clearCallouts() {
      for (const w of callouts.values()) { w.classList.remove("on"); setTimeout(() => w.remove(), 320); }
      callouts.clear();
    },
    spotlight(rect, pad = 10) {
      const s = $("spot");
      if (!rect) { s.classList.remove("on"); return; }
      Object.assign(s.style, { left: rect.left - pad + "px", top: rect.top - pad + "px",
        width: rect.right - rect.left + 2 * pad + "px", height: rect.bottom - rect.top + 2 * pad + "px" });
      requestAnimationFrame(() => s.classList.add("on"));
    },
    panel(title, text) {
      const p = $("panel");
      if (!title) { p.classList.remove("on"); return; }
      $("panelTitle").textContent = title; $("panelText").textContent = text; p.classList.add("on");
    },
    cursorVisible(v) { cursor.style.opacity = v ? "1" : "0"; },
  };
})();
