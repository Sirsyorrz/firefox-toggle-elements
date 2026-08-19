(() => {
  "use strict";

  if (window.__toggleElementsLoaded) return;
  window.__toggleElementsLoaded = true;

  const STYLE_ID = "te-style";
  const HOST = location.hostname || location.origin;
  const ID_RE = /^[A-Za-z][\w-]*$/;

  const state = { selectors: [], enabled: true };

  const cssEscape = (s) =>
    window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/[^\w-]/g, "\\$&");

  const isUnique = (sel) => {
    try {
      return document.querySelectorAll(sel).length === 1;
    } catch {
      return false;
    }
  };

  // Framework-generated class names (styled-components, CSS modules, Tailwind
  // JIT) change on every build, so a selector built from them won't survive.
  const isStableClass = (c) =>
    c.length > 1 &&
    c.length < 40 &&
    !/^[a-z]{1,3}[-_]?[0-9a-f]{5,}$/i.test(c) &&
    !/^(css|sc|jsx|emotion)-/i.test(c) &&
    !/\d{4,}/.test(c);

  function uniqueSelector(el) {
    if (!(el instanceof Element)) return null;

    if (el.id && ID_RE.test(el.id) && isUnique(`#${cssEscape(el.id)}`)) {
      return `#${cssEscape(el.id)}`;
    }

    const parts = [];
    let node = el;

    while (node && node.nodeType === 1 && node !== document.documentElement) {
      if (node.id && ID_RE.test(node.id)) {
        parts.unshift(`#${cssEscape(node.id)}`);
        break;
      }

      let part = node.localName;

      const classes = Array.from(node.classList).filter(isStableClass).slice(0, 3);
      if (classes.length) part += "." + classes.map(cssEscape).join(".");

      const twins = node.parentElement
        ? Array.from(node.parentElement.children).filter(
            (c) => c.localName === node.localName
          )
        : [];
      if (twins.length > 1) part += `:nth-of-type(${twins.indexOf(node) + 1})`;

      parts.unshift(part);
      if (isUnique(parts.join(" > "))) return parts.join(" > ");

      node = node.parentElement;
    }

    return parts.join(" > ") || null;
  }

  function applyStyle() {
    let style = document.getElementById(STYLE_ID);

    if (!state.enabled || !state.selectors.length) {
      if (style) style.remove();
      return;
    }

    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
    }

    // Must stay the last child to outrank stylesheets the site injects later.
    const parent = document.head || document.documentElement;
    if (parent.lastElementChild !== style) parent.appendChild(style);

    style.textContent =
      state.selectors.join(",\n") + " { display: none !important; }";
  }

  const observer = new MutationObserver(() => {
    if (!state.enabled || !state.selectors.length) return;
    const style = document.getElementById(STYLE_ID);
    if (!style || style.parentNode.lastElementChild !== style) applyStyle();
  });

  async function load() {
    const entry = (await browser.storage.local.get(HOST))[HOST];
    if (entry) {
      state.selectors = entry.selectors || [];
      state.enabled = entry.enabled !== false;
    }
    applyStyle();
  }

  const save = () =>
    browser.storage.local.set({
      [HOST]: { selectors: state.selectors, enabled: state.enabled },
    });

  let overlay = null;
  let highlight = null;
  let hud = null;
  let hovered = null;
  let target = null;
  let depth = 0;
  let lastX = 0;
  let lastY = 0;

  function enterPickMode() {
    if (overlay) return;

    overlay = document.createElement("div");
    overlay.id = "te-overlay";

    highlight = document.createElement("div");
    highlight.id = "te-highlight";

    hud = document.createElement("div");
    hud.id = "te-hud";

    document.documentElement.append(overlay, highlight, hud);

    setHud([
      ["b", "Pick an element"],
      [null, " — click to hide · "],
      ["kbd", "↑"],
      [null, "/"],
      ["kbd", "↓"],
      [null, " widen/narrow · "],
      ["kbd", "Esc"],
      [null, " exit"],
    ]);

    overlay.addEventListener("mousemove", onMove, true);
    overlay.addEventListener("click", onClick, true);
    overlay.addEventListener("contextmenu", onCancel, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", refresh, true);
  }

  function exitPickMode() {
    if (!overlay) return;
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("scroll", refresh, true);
    overlay.remove();
    highlight.remove();
    hud.remove();
    overlay = highlight = hud = hovered = target = null;
    depth = 0;
  }

  function elementAt(x, y) {
    overlay.style.pointerEvents = "none";
    const el = document.elementFromPoint(x, y);
    overlay.style.pointerEvents = "auto";
    return el;
  }

  function walkUp(el) {
    let node = el;
    for (let i = 0; i < depth; i++) {
      const parent = node && node.parentElement;
      if (!parent || parent === document.documentElement) break;
      node = parent;
    }
    return node;
  }

  function setHud(parts) {
    if (!hud) return;
    hud.textContent = "";
    for (const [tag, text] of parts) {
      hud.appendChild(
        tag
          ? Object.assign(document.createElement(tag), { textContent: text })
          : document.createTextNode(text)
      );
    }
  }

  function draw() {
    if (!target || !highlight) return;

    const r = target.getBoundingClientRect();
    Object.assign(highlight.style, {
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });

    setHud([
      ["b", "Hide"],
      [null, " "],
      ["code", uniqueSelector(target) || target.localName],
      [null, " · "],
      ["kbd", "↑"],
      [null, "/"],
      ["kbd", "↓"],
      [null, " · "],
      ["kbd", "Esc"],
    ]);
  }

  function refresh() {
    if (!hovered) return;
    target = walkUp(hovered);
    draw();
  }

  function onMove(e) {
    lastX = e.clientX;
    lastY = e.clientY;

    const el = elementAt(lastX, lastY);
    if (!el || el === document.documentElement || el === document.body) return;

    hovered = el;
    refresh();
  }

  function onKey(e) {
    const keys = {
      Escape: exitPickMode,
      ArrowUp: () => {
        depth++;
        refresh();
      },
      ArrowDown: () => {
        depth = Math.max(0, depth - 1);
        refresh();
      },
    };
    if (!keys[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    keys[e.key]();
  }

  function onCancel(e) {
    e.preventDefault();
    e.stopPropagation();
    exitPickMode();
  }

  async function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!target) return;

    const sel = uniqueSelector(target);
    if (!sel) return;

    if (!state.selectors.includes(sel)) state.selectors.push(sel);
    state.enabled = true;
    await save();
    applyStyle();

    if (!e.shiftKey) {
      exitPickMode();
      return;
    }

    depth = 0;
    hovered = elementAt(lastX, lastY);
    refresh();
  }

  function status() {
    let matched = 0;
    for (const sel of state.selectors) {
      try {
        matched += document.querySelectorAll(sel).length;
      } catch {
        /* selector no longer parses */
      }
    }
    return {
      host: HOST,
      enabled: state.enabled,
      selectors: state.selectors.slice(),
      matched,
    };
  }

  const actions = {
    pick: () => enterPickMode(),
    toggle: (msg) => {
      state.enabled = msg.enabled ?? !state.enabled;
    },
    clear: () => {
      state.selectors = [];
    },
    remove: (msg) => {
      state.selectors = state.selectors.filter((s) => s !== msg.selector);
    },
    status: () => {},
  };

  browser.runtime.onMessage.addListener(async (msg) => {
    const action = actions[msg.type];
    if (!action) return;

    action(msg);
    if (msg.type !== "status" && msg.type !== "pick") {
      await save();
      applyStyle();
    }
    return status();
  });

  load().then(() =>
    observer.observe(document.documentElement, { childList: true, subtree: true })
  );
  document.addEventListener("DOMContentLoaded", applyStyle);
})();
