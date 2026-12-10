(() => {
  const api = globalThis.messenger ?? globalThis.browser;
  const t = (key) => api.i18n.getMessage(key) || key;

  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }

  const $ = (id) => document.getElementById(id);
  const langSel = $("targetLang");
  const providerSel = $("provider");
  const hostAccess = $("hostAccess");
  const grantBtn = $("grantHostAccess");
  const modelSel = $("modelSelect");
  const modelInput = $("model");
  const customLabel = $("customModelLabel");
  const reasoningSel = $("reasoning");
  const baseInput = $("baseURL");
  const CUSTOM_MODEL = "__custom__";
  const CATALOG_KEY = "dtCatalog";
  const CATALOG_TTL = 24 * 60 * 60 * 1000;
  const LABEL_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

  /** Projected models.dev data: { providers, modelsById, reasoning }. */
  let catalog = { providers: [], modelsById: {}, reasoning: {} };
  let providerList = [];
  let providerApi = new Map();
  /** True once the endpoint holds something the user typed: stops the autofill. */
  let endpointDirty = false;
  /** Last real pick, so the disabled placeholder can never win a revert. */
  let lastProvider = "";

  function renderLanguages(selected) {
    langSel.innerHTML = "";
    for (const language of DualTranLanguages.languageOptions()) {
      const option = document.createElement("option");
      option.value = language.value;
      option.textContent = language.label;
      langSel.appendChild(option);
    }
    langSel.value = DualTranLanguages.normalizeCode(selected);
  }

  async function loadCatalog() {
    const stored = (await api.storage.local.get({ [CATALOG_KEY]: null }))[CATALOG_KEY];
    if (stored && Date.now() - stored.ts < CATALOG_TTL) {
      catalog = stored.data;
      return;
    }
    try {
      const res = await fetch(DualTranCatalog.MODELS_DEV_URL);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = DualTranCatalog.projectCatalog(await res.json());
      await api.storage.local.set({ [CATALOG_KEY]: { ts: Date.now(), data } });
      catalog = data;
    } catch (_) {
      catalog = (stored && stored.data) || { providers: [], modelsById: {}, reasoning: {} };
    }
  }

  function providerById(id) {
    return providerList.find((provider) => provider.id === id);
  }

  function devIdFor(providerId) {
    const builtIn = DualTranCatalog.BUILTINS.find((entry) => entry.id === providerId);
    return builtIn ? builtIn.dev : providerId;
  }

  function selectedModel() {
    return modelSel.value === CUSTOM_MODEL ? modelInput.value.trim() : modelSel.value;
  }

  function reasoningLevels() {
    const levels = catalog.reasoning[devIdFor(providerSel.value)] || {};
    return levels[selectedModel()] || [];
  }

  function renderProviders(selectedId) {
    providerList = DualTranCatalog.buildProviderList(catalog.providers, catalog.modelsById);
    // One flat list: built-ins and the catalogue merged, alias twins removed by
    // the catalog layer, ordered by what the user actually reads.
    providerList.sort((a, b) => LABEL_ORDER.compare(a.name, b.name));
    providerApi = new Map(providerList.map((provider) => [provider.id, provider.api]));
    providerSel.innerHTML = "";
    // SPEC 2.1: the empty pick is a disabled placeholder, not a provider. It
    // leads the list so a fresh install shows what to do, but it is never
    // sorted in and never offered as a choice (an empty provider stays empty;
    // the user cannot return to it after picking one).
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = t("providerPlaceholder");
    placeholder.disabled = true;
    providerSel.appendChild(placeholder);
    for (const provider of providerList) {
      const option = document.createElement("option");
      option.value = provider.id;
      option.textContent = provider.name;
      providerSel.appendChild(option);
    }
    // Stored values are never rewritten: an unknown id is appended and kept
    // selected rather than silently becoming another provider or an empty pick.
    const known = providerList.some((provider) => provider.id === selectedId);
    if (selectedId && !known) {
      const stored = document.createElement("option");
      stored.value = selectedId;
      stored.textContent = selectedId;
      providerSel.appendChild(stored);
    }
    providerSel.value = selectedId || "";
  }

  function providerChosen() {
    return providerSel.value !== "";
  }

  /** Autofill the endpoint for the current provider unless the user owns the value. */
  function syncEndpoint() {
    if (endpointDirty) return;
    baseInput.value = providerChosen() ? DualTranCatalog.endpointFor(providerSel.value, providerApi.get(providerSel.value)) : "";
  }

  /** Placeholder of the endpoint field: bare scheme until a provider exists. */
  function renderEndpointPlaceholder() {
    baseInput.placeholder = providerChosen() ? "" : "https://";
  }

  function toggleCustomModel() {
    const custom = providerChosen() && modelSel.value === CUSTOM_MODEL;
    modelInput.hidden = !custom;
    customLabel.hidden = !custom;
  }

  function renderModels(selectedModelId) {
    const provider = providerById(providerSel.value);
    const models = providerChosen() && provider ? provider.models.slice().sort((a, b) => LABEL_ORDER.compare(a.label, b.label)) : [];
    modelSel.innerHTML = "";
    if (!providerChosen()) {
      // Nothing to choose from until a provider is picked: one disabled row
      // says so, and the custom-model entry stays out of the way.
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = t("providerRequiredForModel");
      modelSel.appendChild(placeholder);
      modelSel.disabled = true;
      modelSel.value = "";
      modelInput.hidden = true;
      customLabel.hidden = true;
      return;
    }
    modelSel.disabled = false;
    for (const model of models) {
      const option = document.createElement("option");
      option.value = model.id;
      option.textContent = model.label;
      modelSel.appendChild(option);
    }
    const custom = document.createElement("option");
    custom.value = CUSTOM_MODEL;
    custom.textContent = t("optionCustomModel");
    modelSel.appendChild(custom);

    const known = models.some((model) => model.id === selectedModelId);
    if (known) modelSel.value = selectedModelId;
    else if (selectedModelId) modelSel.value = CUSTOM_MODEL;
    else modelSel.value = models.length ? models[0].id : CUSTOM_MODEL;
    if (modelSel.value === CUSTOM_MODEL) modelInput.value = selectedModelId || "";
    toggleCustomModel();
  }

  function renderReasoning(selected) {
    const levels = providerChosen() ? reasoningLevels() : [];
    const values = DualTranCatalog.LEVEL_ORDER.filter((level) => levels.includes(level));
    reasoningSel.innerHTML = "";
    const entries = [["lowest", t("optionReasoningLowest")], ["", t("optionReasoningDefault")]].concat(
      values.map((level) => [level, level])
    );
    for (const [value, label] of entries) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      reasoningSel.appendChild(option);
    }
    const known = entries.some(([value]) => value === selected);
    reasoningSel.value = known ? selected : "lowest";
    // SPEC 2.1: disabled until a provider is picked, but the stored sentinel
    // (`lowest`) is kept — the picker never invents a concrete level.
    reasoningSel.disabled = !providerChosen();
  }

  (async () => {
    await loadCatalog();
    const stored = (await api.storage.local.get({ dtSettings: {} })).dtSettings || {};
    const ai = stored.ai || {};
    // SPEC 2.1: no `|| "openai"` — an unset provider stays unset.
    renderProviders(ai.provider || "");
    renderLanguages(stored.targetLang);
    $("apiKey").value = ai.apiKey || "";
    renderModels(ai.model || "");
    renderReasoning(ai.reasoning || "lowest");
    // A stored endpoint is the user's own choice; otherwise show the provider's.
    baseInput.value = ai.baseURL || "";
    endpointDirty = Boolean(ai.baseURL);
    renderEndpointPlaceholder();
    syncEndpoint();
    // Same defaults the browser extension ships (src/lib/config.js).
    $("translatedColor").value = stored.translatedColor || "#1d4ed8";
    $("aiTranslatedColor").value = stored.aiTranslatedColor || "#7c3aed";
  })();
  refreshHostAccess();

  providerSel.addEventListener("change", () => {
    if (!providerChosen()) {
      // The placeholder is disabled; a synthetic change lands back on it.
      providerSel.value = lastProvider;
      return;
    }
    lastProvider = providerSel.value;
    // BYOK talks to arbitrary https hosts, so the manifest only asks for the
    // provider origin on demand. The change event is not a reliable user
    // gesture in Thunderbird: the options page shows an explicit grant button
    // instead (see #grantHostAccess).
    refreshHostAccess();
    renderEndpointPlaceholder();
    syncEndpoint();
    renderModels("");
    renderReasoning(reasoningSel.value);
    reasoningSel.disabled = false;
  });
  modelSel.addEventListener("change", () => {
    toggleCustomModel();
    renderReasoning(reasoningSel.value);
  });
  modelInput.addEventListener("input", () => renderReasoning(reasoningSel.value));
  baseInput.addEventListener("input", () => {
    endpointDirty = true;
  });

  /**
   * Persist the whole form. Chrome parity: there is no Save button - every
   * control writes on change, so a setting can never be left half-applied.
   */
  let saveTimer = null;
  let saving = false;

  function showStatus(text, isError) {
    const el = $("status");
    el.textContent = text;
    el.style.color = isError ? "#b91c1c" : "#666";
    clearTimeout(showStatus.timer);
    showStatus.timer = setTimeout(() => (el.textContent = ""), 2500);
  }

  const HOST_ORIGINS = ["https://*/*"];

  function refreshHostAccess() {
    // Thunderbird reports the declared optional origins from both
    // permissions.contains() and permissions.getAll(), so neither can tell
    // whether the user actually granted broad https access. Keep the grant
    // button visible; request() resolves true without a prompt when the
    // permission is already held, so a second click is harmless.
    hostAccess.hidden = false;
  }

  grantBtn.addEventListener("click", async () => {
    // The request must start inside the click gesture: no await before it.
    let granted = false;
    try {
      granted = await api.permissions.request({ origins: HOST_ORIGINS });
    } catch (_) {
      granted = false;
    }
    if (granted) {
      hostAccess.hidden = true;
      showStatus(t("optionSaved"), false);
    } else {
      showStatus(t("errorHostPermission"), true);
    }
  });

  /** Advisory form check; the engine refuses an insecure endpoint at request time. */
  function isValidEndpoint(value) {
    const raw = String(value || "").trim();
    if (!raw) return true;
    try {
      return new URL(raw).protocol === "https:";
    } catch (_) {
      return false;
    }
  }

  async function saveSettings() {
    if (saving) {
      // A save is in flight; run once more when it finishes so the last edit wins.
      saveSettings.pending = true;
      return;
    }
    saving = true;
    showStatus.saved = false;
    const patch = {
      targetLang: $("targetLang").value,
      translatedColor: $("translatedColor").value,
      aiTranslatedColor: $("aiTranslatedColor").value,
      ai: {
        provider: providerSel.value,
        reasoning: reasoningSel.value,
        apiKey: $("apiKey").value.trim(),
        // SPEC 2.1: store what the user picked, including "nothing picked yet".
        model: providerChosen() ? selectedModel() : "",
        baseURL: $("baseURL").value.trim(),
      },
    };
    try {
      await api.runtime.sendMessage({ command: "dt-save-settings", patch });
      refreshHostAccess();
      if (!isValidEndpoint(patch.ai.baseURL)) showStatus(t("errorInsecureEndpoint"), true);
      else showStatus(t("optionSaved"), false);
    } catch (error) {
      showStatus(t("optionSaveFailed"), true);
    } finally {
      saving = false;
      if (saveSettings.pending) {
        saveSettings.pending = false;
        saveSettings();
      }
    }
  }

  /** Typed fields fire on every keystroke; persist once the typing settles. */
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveSettings, 300);
  }

  // Dropdowns and colour pickers commit on change.
  for (const el of [
    $("targetLang"),
    providerSel,
    modelSel,
    reasoningSel,
    $("translatedColor"),
    $("aiTranslatedColor"),
  ]) {
    el.addEventListener("change", saveSettings);
  }

  // Text fields: change covers a blur, blur covers "typed then closed the tab".
  for (const el of [$("apiKey"), baseInput, modelInput]) {
    el.addEventListener("change", saveSettings);
    el.addEventListener("blur", saveSettings);
    el.addEventListener("input", saveSoon);
  }

  // Selecting a provider rewrites model and endpoint; persist the settled state.
  providerSel.addEventListener("change", () => {
    setTimeout(saveSettings, 0);
  });
  modelSel.addEventListener("change", () => {
    setTimeout(saveSettings, 0);
  });

  // ── Feedback (FEEDBACK SPEC 1.0.0) ──────────────────────────────────────
  // The options page is the entry. GitHub opens in the system browser; the
  // address opens a pre-filled compose window inside Thunderbird. Nothing is
  // sent until the user clicks (F4).
  const feedback = globalThis.DualTranFeedback;
  if (feedback) {
    // A bare host (the e2e harness) may not expose getManifest; a missing
    // version must not break the options page.
    const manifest =
      api.runtime && typeof api.runtime.getManifest === "function" ? api.runtime.getManifest() : { version: "0.0.0" };
    const info = () => ({ version: manifest.version, platform: feedback.detectPlatform() });

    const openExternally = async (url) => {
      try {
        if (api.windows && typeof api.windows.openDefaultBrowser === "function") {
          await api.windows.openDefaultBrowser(url);
          return;
        }
      } catch (error) {
        /* fall through to a content tab */
      }
      try {
        await api.tabs.create({ url });
      } catch (error) {
        /* nothing else the page can do */
      }
    };

    const issueButton = $("feedbackIssue");
    if (issueButton) {
      issueButton.addEventListener("click", () => openExternally(feedback.buildIssueUrl(info())));
    }
    const emailButton = $("feedbackEmail");
    if (emailButton) {
      emailButton.addEventListener("click", async () => {
        const current = info();
        try {
          await api.compose.beginNew({
            to: feedback.EMAIL,
            subject: feedback.buildSubject(current.version),
            body: feedback.formatDiagnostics(current),
          });
        } catch (error) {
          await openExternally(feedback.buildMailtoUrl(current));
        }
      });
    }
  }

})();
