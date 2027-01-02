(function (global) {
  const API_ROOT = "https://generativelanguage.googleapis.com/v1beta";
  const UPLOAD_ROOT = "https://generativelanguage.googleapis.com/upload/v1beta/files";

  function hebrewError(status, payload, fallback, modelId) {
    const apiMessage = payload?.error?.message || "";
    const modelLabel = modelId ? `"${modelId}"` : "המבוקש";
    if (status === 429) {
      return "חריגה ממכסת השימוש של המפתח (שגיאה 429). המתינו דקה ונסו שוב, או עברו למודל Lite/Helium בהגדרות.";
    }
    if (/API key not valid|API_KEY_INVALID/i.test(apiMessage) || status === 401) {
      return "מפתח ה-API שגוי או שאין לו הרשאה. פתחו הגדרות, הדביקו מפתח מלא מ-Google AI Studio ונסו שוב.";
    }
    if (status === 404 || /not found|NOT_FOUND|is not found for API version/i.test(apiMessage)) {
      return `המודל ${modelLabel} לא נמצא בשרתי גוגל. בדקו את מזהה המודל או בחרו מודל מהרשימה.`;
    }
    if (status === 403 || /PERMISSION_DENIED|not have access|does not have access/i.test(apiMessage)) {
      return `אין גישה למודל ${modelLabel}. ייתכן שהמפתח אינו מורשה למודל זה, או שהמודל אינו זמין בפרויקט.`;
    }
    if (status === 400 && /model/i.test(apiMessage)) {
      return `גוגל דחתה את מזהה המודל ${modelLabel}. בדקו את האיות ונסו שוב.`;
    }
    if (status === 413 || /too large|payload/i.test(apiMessage)) {
      return "הקובץ גדול מדי לשליחה ישירה. המערכת תנסה לפצל או להעלות אותו מחדש.";
    }
    if (/quota|RESOURCE_EXHAUSTED/i.test(apiMessage)) {
      return "מכסת ה-API נוצלה. בדקו את המכסה ב-Google AI Studio או המתינו לאיפוס.";
    }
    if (apiMessage) return apiMessage;
    return fallback || `שגיאת רשת (${status || "לא ידוע"}).`;
  }

  async function parseJsonSafe(response) {
    try {
      return await response.json();
    } catch {
      return {};
    }
  }

  async function fetchWithRetry(url, options, retries = 4) {
    const delays = [1000, 2000, 4000, 8000];
    let lastError;
    for (let i = 0; i < retries; i++) {
      try {
        const response = await fetch(url, options);
        if (!response.ok) {
          const payload = await parseJsonSafe(response);
          const error = new Error(hebrewError(response.status, payload, undefined, options.modelId));
          error.status = response.status;
          error.payload = payload;
          if ([400, 401, 403, 404, 413, 429].includes(response.status) || i === retries - 1) {
            throw error;
          }
          lastError = error;
        } else {
          return response;
        }
      } catch (error) {
        if (error.name === "AbortError") throw error;
        if (error.status) throw error;
        if (!navigator.onLine) {
          throw new Error("אין חיבור לאינטרנט. בדקו את הרשת ונסו שוב.");
        }
        lastError = new Error("שגיאת תקשורת מול שרתי גוגל. נסו שוב בעוד רגע.");
        if (i === retries - 1) throw lastError;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[i]));
    }
    throw lastError;
  }

  function extractText(data) {
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((part) => part && part.text && !part.thought)
      .map((part) => part.text)
      .join("")
      .trim();
    return text;
  }

  function audioPart(source) {
    if (source.fileUri) {
      return { fileData: { mimeType: source.mimeType, fileUri: source.fileUri } };
    }
    return { inlineData: { mimeType: source.mimeType, data: source.base64 } };
  }

  async function generateContent({ apiKey, model, prompt, systemText, audio, signal, thinkingLevel }) {
    const url = `${API_ROOT}/models/${model.id}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
      contents: [{ parts: [{ text: prompt }, audioPart(audio)] }],
      systemInstruction: { parts: [{ text: systemText }] },
      generationConfig: {
        thinkingConfig: { thinkingLevel: thinkingLevel || model.thinkingLevel },
      },
    };

    try {
      const response = await fetchWithRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
        modelId: model.id,
      });
      const data = await response.json();
      const text = extractText(data);
      if (!text) throw new Error(`לא התקבל טקסט מהמודל (${model.id}).`);
      return text;
    } catch (error) {
      if (error.status === 400 && /thinking/i.test(error.message + JSON.stringify(error.payload || {}))) {
        delete payload.generationConfig;
        const response = await fetchWithRetry(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
          modelId: model.id,
        });
        const data = await response.json();
        const text = extractText(data);
        if (!text) throw new Error(`לא התקבל טקסט מהמודל (${model.id}).`);
        return text;
      }
      throw error;
    }
  }

  async function waitForFile(apiKey, name, signal) {
    for (let i = 0; i < 30; i++) {
      const response = await fetchWithRetry(`${API_ROOT}/${name}?key=${encodeURIComponent(apiKey)}`, { signal });
      const data = await response.json();
      if (data.state === "ACTIVE") return data;
      if (data.state === "FAILED") throw new Error("גוגל נכשלה בעיבוד קובץ השמע שהועלה.");
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error("העלאת הקובץ לגוגל ארכה זמן רב מדי.");
  }

  async function uploadFile(apiKey, blob, mimeType, signal) {
    const response = await fetch(`${UPLOAD_ROOT}?key=${encodeURIComponent(apiKey)}&uploadType=media`, {
      method: "POST",
      headers: {
        "Content-Type": mimeType || "application/octet-stream",
        // Header values must be Latin-1, so a Hebrew file name here makes fetch() throw. Keep this constant.
        "X-Goog-Upload-File-Name": "shiur-audio",
      },
      body: blob,
      signal,
    });
    const data = await parseJsonSafe(response);
    if (!response.ok) {
      const error = new Error(hebrewError(response.status, data, "העלאת הקובץ ל-Files API נכשלה."));
      error.status = response.status;
      throw error;
    }
    const file = data.file || data;
    if (!file?.name || !file?.uri) {
      throw new Error("העלאת הקובץ הצליחה חלקית, אך לא התקבל מזהה קובץ.");
    }
    if (file.state && file.state !== "ACTIVE") {
      return waitForFile(apiKey, file.name, signal);
    }
    return file;
  }

  async function deleteFile(apiKey, name) {
    if (!name) return;
    try {
      await fetch(`${API_ROOT}/${name}?key=${encodeURIComponent(apiKey)}`, { method: "DELETE" });
    } catch {
      /* best-effort cleanup */
    }
  }

  global.TorahGemini = {
    generateContent,
    uploadFile,
    deleteFile,
    hebrewError,
  };
})(window);
