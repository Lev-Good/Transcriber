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
    if (GEMINI_MODELS[value]) return value;
    if (LEGACY_MODEL_IDS[value]) return LEGACY_MODEL_IDS[value];
    const match = Object.values(GEMINI_MODELS).find((model) => model.id === value);
    return match ? match.key : safeFallback;
  }

  function getModel(value, fallback) {
    return GEMINI_MODELS[resolveModeKey(value, fallback)];
  }

  global.TorahModels = {
    GEMINI_MODELS,
    LEGACY_MODEL_IDS,
    resolveModeKey,
    getModel,
  };
})(window);
