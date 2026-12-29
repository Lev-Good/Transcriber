/* Central Gemini model catalog. Update IDs here when Google releases replacements. */
(function (global) {
  const GEMINI_MODELS = {
    lite: {
      key: "lite",
      id: "gemini-3.5-flash-lite",
      label: "Lite 3.5",
      hint: "מהיר וחסכוני",
      thinkingLevel: "MINIMAL",
    },
    flash: {
      key: "flash",
      id: "gemini-helium",
      label: "Helium",
      hint: "ברירת המחדל לתמלול",
      thinkingLevel: "HIGH",
    },
    pro: {
      key: "pro",
      id: "gemini-4-carbon",
      label: "Carbon",
      hint: "מודל חושב לסיכום",
      thinkingLevel: "HIGH",
    },
  };

  const LEGACY_MODEL_IDS = {
    "gemini-3.1-flash-lite-preview": "lite",
    "gemini-3.1-flash-lite": "lite",
    "gemini-2.5-flash-lite": "lite",
    "gemini-2.5-flash": "lite",
    "gemini-3-flash-preview": "flash",
    "gemini-3.5-flash": "flash",
    "gemini-3.6-flash": "flash",
    "gemini-3.7-flash": "flash",
    "gemini-3.8-flash": "flash",
    "gemini-4-hydrogen": "flash",
    "gemini-3.1-pro-preview": "pro",
    "gemini-3-pro-preview": "pro",
    "gemini-2.5-pro": "pro",
    "gemini-4-argon": "pro",
    "gemini-4-neon": "pro",
  };

  function resolveModeKey(value, fallback) {
    const safeFallback = GEMINI_MODELS[fallback] ? fallback : "flash";
    if (!value) return safeFallback;
    if (value === "custom") return "custom";
    if (GEMINI_MODELS[value]) return value;
    if (LEGACY_MODEL_IDS[value]) return LEGACY_MODEL_IDS[value];
    const match = Object.values(GEMINI_MODELS).find((model) => model.id === value);
    return match ? match.key : safeFallback;
  }

  function normalizeCustomId(value) {
    return String(value || "")
      .trim()
      .replace(/^models\//i, "")
      .toLowerCase();
  }

  function isValidCustomId(value) {
    const id = normalizeCustomId(value);
    return /^[a-z0-9][a-z0-9._-]{1,80}$/.test(id);
  }

  function findPresetKeyById(value) {
    const id = normalizeCustomId(value);
    const match = Object.values(GEMINI_MODELS).find((model) => model.id === id);
    return match ? match.key : "";
  }

  function restoreSlot(mode, customId, fallback) {
    if (mode === "custom") {
      return { mode: "custom", customId: normalizeCustomId(customId) };
    }
    if (GEMINI_MODELS[mode]) {
      return { mode, customId: normalizeCustomId(customId) };
    }
    if (LEGACY_MODEL_IDS[mode]) {
      return { mode: LEGACY_MODEL_IDS[mode], customId: "" };
    }
    const preset = findPresetKeyById(mode);
    if (preset) return { mode: preset, customId: "" };
    if (isValidCustomId(mode)) {
      return { mode: "custom", customId: normalizeCustomId(mode) };
    }
    return { mode: resolveModeKey(fallback, "flash"), customId: "" };
  }

  function getModel(value, fallback, customId) {
    if (value === "custom") {
      const id = normalizeCustomId(customId);
      return {
        key: "custom",
        id,
        label: id || "מותאם אישית",
        hint: "מזהה שהוזן ידנית",
        thinkingLevel: "HIGH",
      };
    }
    return GEMINI_MODELS[resolveModeKey(value, fallback)];
  }

  global.TorahModels = {
    GEMINI_MODELS,
    LEGACY_MODEL_IDS,
    resolveModeKey,
    normalizeCustomId,
    isValidCustomId,
    findPresetKeyById,
    restoreSlot,
    getModel,
  };
})(window);
