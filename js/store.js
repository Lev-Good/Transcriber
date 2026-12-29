(function (global) {
  const KEY_API = "gemini_user_api_key";
  const KEY_SETTINGS = "torah_transcriber_settings";
  const DB_NAME = "torah-transcriber";
  const STORE = "history";

  function migrateApiKey() {
    const local = localStorage.getItem(KEY_API);
    const session = sessionStorage.getItem(KEY_API);
    if (!local && session) localStorage.setItem(KEY_API, session);
    if (session) sessionStorage.removeItem(KEY_API);
    return localStorage.getItem(KEY_API) || "";
  }

  function saveApiKey(value) {
    localStorage.setItem(KEY_API, value);
  }

  function clearApiKey() {
    localStorage.removeItem(KEY_API);
  }

  function loadSettings() {
    try {
      return JSON.parse(localStorage.getItem(KEY_SETTINGS) || "{}");
    } catch {
      return {};
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function listHistory() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        const rows = req.result || [];
        rows.sort((a, b) => b.createdAt - a.createdAt);
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function saveHistory(entry) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(entry);
      tx.oncomplete = () => resolve(entry);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteHistory(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearHistory() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  global.TorahStore = {
    migrateApiKey,
    saveApiKey,
    clearApiKey,
    loadSettings,
    saveSettings,
    listHistory,
    saveHistory,
    deleteHistory,
    clearHistory,
  };
})(window);
