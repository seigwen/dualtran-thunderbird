(() => {
  // src/shared/dualSpan.mjs
  var TRANSLATED_ATTR = "data-dt-translated";
  var CANDIDATE_TAGS = ["P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "TD", "BLOCKQUOTE", "PRE"];
  var CANDIDATE_SELECTOR = CANDIDATE_TAGS.join(",");
  var SKIP_SELECTOR = ".dt-translation, #messageHeader, code, script, style, noscript, textarea";
  function shouldTranslateText(text) {
    const t = (text || "").trim();
    if (t.length < 2) return false;
    if (!new RegExp("\\p{L}", "u").test(t)) return false;
    if (!/[^\d\s\p{P}\p{S}]/u.test(t)) return false;
    return true;
  }
  var HEADER_PREFIX = /^(Subject|From|To|Cc|Bcc|Reply-To|Date|Sender|Return-Path)\s*:/i;
  function isReadingPaneHeaderText(text) {
    const first = String(text || "").trim().split(/\r?\n/)[0];
    return HEADER_PREFIX.test(first);
  }
  function collectTextBlocks(root) {
    const out = [];
    for (const el of root.querySelectorAll(CANDIDATE_SELECTOR)) {
      if (el.getAttribute(TRANSLATED_ATTR)) continue;
      if (el.closest(SKIP_SELECTOR)) continue;
      if (el.tagName === "PRE" && el.querySelector("code")) continue;
      if (el.querySelector(CANDIDATE_SELECTOR)) continue;
      const text = el.textContent || "";
      if (!shouldTranslateText(text)) continue;
      if (isReadingPaneHeaderText(text)) continue;
      out.push({ el, text: text.trim() });
    }
    return out;
  }
  function insertDualSpan(doc, el, translated, engine = "google") {
    if (!el || el.getAttribute(TRANSLATED_ATTR)) return false;
    const block = doc.createElement("div");
    block.className = "dt-translation";
    block.dataset.engine = engine === "ai" ? "ai" : "google";
    block.setAttribute("dir", "auto");
    block.textContent = translated;
    el.setAttribute(TRANSLATED_ATTR, "1");
    el.insertAdjacentElement("afterend", block);
    return true;
  }
  function removeAllTranslations(root) {
    const blocks = root.querySelectorAll(".dt-translation");
    blocks.forEach((b) => b.remove());
    root.querySelectorAll(`[${TRANSLATED_ATTR}]`).forEach((el) => el.removeAttribute(TRANSLATED_ATTR));
    return blocks.length;
  }

  // src/shared/providerGuard.mjs
  var PROVIDER_REQUIRED_FALLBACK = "Choose an AI provider in settings before translating.";
  function providerChosen(ai) {
    return typeof (ai && ai.provider) === "string" && ai.provider.trim() !== "";
  }
  async function readSettings(browser2) {
    try {
      const response = await browser2.runtime.sendMessage({ command: "dt-settings" });
      return response && response.settings || {};
    } catch (_) {
      return {};
    }
  }
  function applyGroupProviderState(group, settings, t) {
    const aiButton = group && group.root && group.root.querySelector('[data-engine="ai"]');
    if (!aiButton) return "";
    const blocked = !providerChosen(settings && settings.ai);
    const message = blocked ? (typeof t === "function" ? t("providerRequiredError") : "") || PROVIDER_REQUIRED_FALLBACK : "";
    aiButton.disabled = blocked;
    if (message) aiButton.setAttribute("title", message);
    else aiButton.removeAttribute("title");
    return message;
  }

  // src/shared/fabGroup.mjs
  var STYLE_ID = "dt-fab-style";
  var ROOT_ID = "dt-fab-group";
  var MIN_WIDTH = 48;
  var MAX_WIDTH = 240;
  var DEFAULT_WIDTH = 92;
  var DEFAULT_OFFSET = 18;
  var LAYOUT_KEY = "dtFabLayout";
  var STYLE = `
.dt-fab-group{position:fixed;right:18px;bottom:18px;z-index:2147483000;display:flex;flex-direction:column;gap:6px;width:92px;min-width:48px;max-width:240px;padding:6px;box-sizing:border-box;background:#fff;border:1px solid #d1d5db;border-radius:12px;box-shadow:0 10px 24px rgba(15,23,42,.18);font:12px/1.4 system-ui,sans-serif}
.dt-fab-drag{height:12px;border-radius:999px;background:#f3f4f6;cursor:grab;display:flex;align-items:center;justify-content:center;flex:0 0 auto;touch-action:none}
.dt-fab-drag::after{content:"";width:22px;height:2px;border-radius:999px;background:#9ca3af}
.dt-fab-drag:active{cursor:grabbing}
.dt-fab-resize{position:absolute;left:-6px;top:22px;bottom:6px;width:12px;display:flex;align-items:center;justify-content:center;cursor:ew-resize;touch-action:none}
.dt-fab-resize::after{content:"";width:3px;height:26px;border-radius:999px;background:#cbd5e1}
.dt-fab-btn{padding:8px 10px;border-radius:8px;border:1px solid;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-sizing:border-box;width:100%}
.dt-fab-btn[data-engine="original"]{color:#6b7280;background:#f3f4f6;border-color:#d1d5db}
.dt-fab-btn[data-engine="google"]{color:#1d4ed8;background:#eff6ff;border-color:#bfdbfe}
.dt-fab-btn[data-engine="ai"]{color:#7c3aed;background:#f5f3ff;border-color:#ddd6fe}
.dt-fab-btn.active[data-engine="original"]{color:#fff;background:#374151;border-color:#374151}
.dt-fab-btn.active[data-engine="google"]{color:#fff;background:#1d4ed8;border-color:#1d4ed8}
.dt-fab-btn.active[data-engine="ai"]{color:#fff;background:#7c3aed;border-color:#7c3aed}
.dt-fab-btn:disabled{cursor:progress;opacity:.7}
.dt-fab-error{position:absolute;right:0;bottom:calc(100% + 8px);width:240px;padding:7px 9px;border-radius:8px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:11px;line-height:1.35;word-break:break-word;box-shadow:0 4px 12px rgba(15,23,42,.12)}
@media (prefers-color-scheme:dark){
.dt-fab-group{background:#1f2937;border-color:#374151}
.dt-fab-drag{background:#374151}
.dt-fab-drag::after{background:#6b7280}
.dt-fab-resize::after{background:#4b5563}
.dt-fab-btn[data-engine="original"]{color:#9ca3af;background:#374151;border-color:#4b5563}
.dt-fab-btn[data-engine="google"]{color:#93c5fd;background:#1e3a8a;border-color:#1d4ed8}
.dt-fab-btn[data-engine="ai"]{color:#c4b5fd;background:#4c1d95;border-color:#6d28d9}
.dt-fab-error{background:#450a0a;border-color:#7f1d1d;color:#fca5a5}
}
`;
  var ENGINES = ["original", "google", "ai"];
  function injectStyle(doc) {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE;
    (doc.head || doc.documentElement).appendChild(style);
  }
  function buttonLabel(engine, t) {
    if (engine === "original") return t("btnOriginal");
    if (engine === "google") return "Google";
    return "AI";
  }
  function toNumber(value, fallback) {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
  function applyLayout(root, layout) {
    if (!layout) return;
    if (Number.isFinite(layout.width)) {
      root.style.width = `${clamp(layout.width, MIN_WIDTH, MAX_WIDTH)}px`;
    }
    if (Number.isFinite(layout.right)) root.style.right = `${Math.max(0, layout.right)}px`;
    if (Number.isFinite(layout.bottom)) root.style.bottom = `${Math.max(0, layout.bottom)}px`;
  }
  function readLayout(storage) {
    if (!storage || typeof storage.get !== "function") return Promise.resolve(null);
    return Promise.resolve(storage.get({ [LAYOUT_KEY]: null })).then((result) => result && result[LAYOUT_KEY] || null).catch(() => null);
  }
  function saveLayout(storage, layout) {
    if (!storage || typeof storage.set !== "function") return;
    Promise.resolve(storage.set({ [LAYOUT_KEY]: layout })).catch(() => {
    });
  }
  function installGestures(doc, root, storage) {
    const drag = doc.createElement("div");
    drag.className = "dt-fab-drag";
    drag.setAttribute("role", "separator");
    drag.setAttribute("aria-label", "Drag to move");
    const resize = doc.createElement("div");
    resize.className = "dt-fab-resize";
    resize.setAttribute("role", "separator");
    resize.setAttribute("aria-label", "Drag to resize");
    root.insertBefore(drag, root.firstChild);
    root.appendChild(resize);
    const layoutNow = () => ({
      width: toNumber(root.style.width, DEFAULT_WIDTH),
      right: toNumber(root.style.right, DEFAULT_OFFSET),
      bottom: toNumber(root.style.bottom, DEFAULT_OFFSET)
    });
    let gesture = null;
    const start = (mode, event) => {
      const layout = layoutNow();
      gesture = mode === "move" ? { mode, startX: event.clientX || 0, startY: event.clientY || 0, right: layout.right, bottom: layout.bottom } : { mode, startX: event.clientX || 0, width: layout.width };
      const handle = mode === "move" ? drag : resize;
      if (typeof handle.setPointerCapture === "function" && event.pointerId !== void 0) {
        try {
          handle.setPointerCapture(event.pointerId);
        } catch (_) {
        }
      }
      if (typeof event.preventDefault === "function") event.preventDefault();
    };
    const move = (event) => {
      if (!gesture) return;
      if (gesture.mode === "move") {
        const dx = (event.clientX || 0) - gesture.startX;
        const dy = (event.clientY || 0) - gesture.startY;
        root.style.right = `${Math.max(0, gesture.right - dx)}px`;
        root.style.bottom = `${Math.max(0, gesture.bottom - dy)}px`;
      } else {
        const dx = gesture.startX - (event.clientX || 0);
        root.style.width = `${clamp(gesture.width + dx, MIN_WIDTH, MAX_WIDTH)}px`;
      }
      if (typeof event.preventDefault === "function") event.preventDefault();
    };
    const end = () => {
      if (!gesture) return;
      gesture = null;
      saveLayout(storage, layoutNow());
    };
    drag.addEventListener("pointerdown", (event) => start("move", event));
    resize.addEventListener("pointerdown", (event) => start("resize", event));
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", end);
    doc.addEventListener("pointercancel", end);
    return { drag, resize };
  }
  function mountFabGroup(doc, { t, onTranslate, onOriginal, storage }) {
    injectStyle(doc);
    let root = doc.getElementById(ROOT_ID);
    if (!root) {
      root = doc.createElement("div");
      root.id = ROOT_ID;
      root.className = "dt-fab-group";
      root.style.right = `${DEFAULT_OFFSET}px`;
      root.style.bottom = `${DEFAULT_OFFSET}px`;
      root.style.width = `${DEFAULT_WIDTH}px`;
      (doc.body || doc.documentElement).appendChild(root);
      installGestures(doc, root, storage);
      readLayout(storage).then((layout) => applyLayout(root, layout));
    }
    let buttonHost = root.querySelector(".dt-fab-buttons");
    if (!buttonHost) {
      buttonHost = doc.createElement("div");
      buttonHost.className = "dt-fab-buttons";
      buttonHost.style.cssText = "display:flex;flex-direction:column;gap:6px";
      for (const engine of ENGINES) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "dt-fab-btn";
        button.dataset.engine = engine;
        button.textContent = buttonLabel(engine, t);
        button.addEventListener("click", () => {
          if (button.disabled) return;
          if (engine === "original") onOriginal();
          else onTranslate(engine);
        });
        buttonHost.appendChild(button);
      }
      root.appendChild(buttonHost);
    }
    const buttons = () => [...root.querySelectorAll(".dt-fab-btn")];
    const clearError = () => {
      const old = root.querySelector(".dt-fab-error");
      if (old) old.remove();
    };
    const setActive = (engine) => {
      for (const button of buttons()) {
        button.classList.toggle("active", button.dataset.engine === engine);
      }
    };
    setActive("original");
    return {
      root,
      /** Disable the group and show the spinner label on the engine at work. */
      setBusy(engine) {
        clearError();
        setActive(engine);
        for (const button of buttons()) {
          button.disabled = true;
          if (button.dataset.engine === engine) button.textContent = t("btnTranslating");
        }
      },
      /** Back to the resting three-button state. */
      setIdle(engine = "original") {
        for (const button of buttons()) {
          button.disabled = false;
          button.textContent = buttonLabel(button.dataset.engine, t);
        }
        setActive(engine);
      },
      /** Localized message + the raw provider detail kept in the tooltip. */
      setError(message, detail) {
        clearError();
        for (const button of buttons()) {
          button.disabled = false;
          button.textContent = buttonLabel(button.dataset.engine, t);
        }
        const error = doc.createElement("div");
        error.className = "dt-fab-error";
        error.textContent = message;
        if (detail) error.setAttribute("title", detail);
        root.appendChild(error);
      },
      destroy() {
        root.remove();
      }
    };
  }

  // src/shared/requestChannel.mjs
  var REQUEST_KEY = "dtRequest";
  var RESPONSE_KEY = "dtResponse";
  var DEFAULT_REQUEST_TIMEOUT_MS = 6e5;
  function newId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
  function requestViaStorage(browser2, payload, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS) {
    if (!browser2.storage || !browser2.storage.onChanged || !browser2.storage.local) {
      return browser2.runtime.sendMessage(payload);
    }
    const id = newId();
    return new Promise((resolve, reject) => {
      let timer = null;
      const onChange = (changes, area) => {
        if (area !== "local" || !changes[RESPONSE_KEY]) return;
        const value = changes[RESPONSE_KEY].newValue;
        if (!value || value.id !== id) return;
        browser2.storage.onChanged.removeListener(onChange);
        if (timer) clearTimeout(timer);
        const { id: _drop, ...reply } = value;
        resolve(reply);
      };
      browser2.storage.onChanged.addListener(onChange);
      timer = setTimeout(() => {
        browser2.storage.onChanged.removeListener(onChange);
        reject(new Error("Translation request timed out"));
      }, timeoutMs);
      Promise.resolve(browser2.storage.local.set({ [REQUEST_KEY]: { id, ...payload, at: Date.now() } })).catch(
        (error) => {
          browser2.storage.onChanged.removeListener(onChange);
          if (timer) clearTimeout(timer);
          reject(error);
        }
      );
    });
  }

  // src/messageDisplay/content.js
  (() => {
    const t = (key) => browser.i18n.getMessage(key) || key;
    let busy = false;
    let settings = null;
    let group = null;
    const style = document.createElement("style");
    style.textContent = // Match the browser extension's newLine rendering (src/lib/config.js):
    // the translation is plain text in the engine's colour, with no border and no
    // label. Only a vertical gap separates it from the original - a left indent
    // would read as a layout glitch once the border is gone. The colours come from
    // settings (translatedColor / aiTranslatedColor) through CSS variables so a
    // change in Options takes effect without rebuilding.
    ".dt-translation{margin:2px 0 8px;padding:0;white-space:pre-wrap;color:var(--dt-google-color,#1d4ed8)}.dt-translation[data-engine='ai']{color:var(--dt-ai-color,#7c3aed)}";
    (document.head || document.documentElement).appendChild(style);
    const report = (note) => {
      try {
        browser.runtime.sendMessage({ command: "dt-diag", note }).catch(() => {
        });
      } catch (_) {
      }
    };
    function mount() {
      const existing = document.getElementById("dt-fab-group");
      if (existing && group) return false;
      if (existing) existing.remove();
      group = mountFabGroup(document, {
        t,
        onOriginal: showOriginal,
        onTranslate: (engine) => translate(engine),
        // The width/position the reader picked last time.
        storage: browser.storage && browser.storage.local
      });
      refreshProviderState();
      return true;
    }
    function applyTextColours(sett) {
      if (!sett) return;
      const root = document.documentElement;
      if (sett.translatedColor) root.style.setProperty("--dt-google-color", sett.translatedColor);
      if (sett.aiTranslatedColor) root.style.setProperty("--dt-ai-color", sett.aiTranslatedColor);
    }
    async function refreshProviderState() {
      if (!group) return;
      settings = await readSettings(browser);
      applyTextColours(settings);
      if (busy) return;
      applyGroupProviderState(group, settings, t);
    }
    function showOriginal() {
      if (busy) return;
      removeAllTranslations(document);
      group.setIdle("original");
    }
    async function translate(engine) {
      if (busy) return;
      if (!group) mount();
      if (!group) return;
      if (document.querySelectorAll(".dt-translation").length > 0) removeAllTranslations(document);
      const blocks = collectTextBlocks(document);
      if (blocks.length === 0) {
        group.setError(t("errorNoTranslatableText"), "");
        return;
      }
      busy = true;
      group.setBusy(engine);
      try {
        const result = await requestViaStorage(browser, {
          command: "dt-translate",
          texts: blocks.map((block) => block.text),
          engine
        });
        if (!result || result.error) {
          group.setError(
            result && result.error || t("errorAiNoResponse"),
            result && result.errorDetail || ""
          );
          return;
        }
        let inserted = 0;
        blocks.forEach((block, index) => {
          if (result.translations[index]) {
            if (insertDualSpan(document, block.el, result.translations[index], result.engine)) inserted += 1;
          }
        });
        if (inserted === 0) {
          group.setError(t("errorNoTranslatableText"), "");
          return;
        }
        group.setIdle(result.engine === "ai" ? "ai" : "google");
        report(`translated ${inserted} block(s) via ${result.engine}`);
      } catch (error) {
        const message = error && error.message || String(error);
        group.setError(message, message);
      } finally {
        busy = false;
        if (settings) applyGroupProviderState(group, settings, t);
      }
    }
    if (mount()) report("fab mounted");
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        if (mount()) report("fab mounted after DOMContentLoaded");
      });
    }
    let remounts = 0;
    const remountTimer = setInterval(() => {
      remounts += 1;
      if (mount()) report("fab remounted");
      else refreshProviderState();
      if (remounts >= 30) clearInterval(remountTimer);
    }, 1e3);
    const smoke = false;
    if (smoke && !document.documentElement.hasAttribute("data-dt-smoke-auto")) {
      document.documentElement.setAttribute("data-dt-smoke-auto", "1");
      setTimeout(() => {
        report(`smoke auto-trigger, group=${!!group}`);
        if (group && !busy) translate("google");
      }, 6e3);
    }
  })();
})();
