(function () {
  const Models = window.TorahModels;
  const Gemini = window.TorahGemini;
  const AudioTools = window.TorahAudio;
  const Text = window.TorahText;
  const Export = window.TorahExport;
  const Store = window.TorahStore;

  const DEFAULT_FAST = "אנא תמלל את קובץ השמע המצורף. זהו שיעור תורני. עליך לספק תמלול רציף, מדויק ונאמן למקור ככל הניתן. הקפד לתקן שגיאות כתיב קלות ולשמור על חלוקה הגיונית למשפטים, אך אל תשנה את הניסוח המקורי של הדובר.";
  const DEFAULT_DEEP = "אנא תמלל את קובץ השמע המצורף. זהו שיעור תורני מעמיק. עליך לפעול מתוך הבנה רחבה של הסוגיה הנדונה, כאילו אתה 'תלמיד חכם' המאזין לשיעור. שים דגש מיוחד על זיהוי נכון של מונחים תלמודיים, ארמית, ראשי תיבות וציטוטים ממקורות (גמרא, ראשונים, אחרונים). אם מילה נשמעת לא ברורה, השתמש בהקשר ההלכתי והלוגי של המשפט כדי להכריע מהי המילה הנכונה ביותר.";
  const MERGE_PRO = "המטרה שלך היא להשוות בין כל הגרסאות השונות, ובו זמנית **להאזין קשב רב לקובץ השמע המקורי המצורף**, כדי להכריע איזו גרסה תואמת בצורה המדויקת ביותר למקור.\n\nעליך ליצור מסמך סופי משולב ורציף.\nחשוב מאוד: חובה עליך להציג את כל שינויי הנוסחאות שעלו מכל הגרסאות השונות! בכל מקום שבו יש הבדל, השתמש בדיוק בתחביר הבא (סוגריים מרובעים כפולים וקו מפריד): [[המילה המקורית שבחרת|החלופה הראשונה|החלופה השנייה]]. \nלדוגמה: 'והנה דין [[שור תם|שור דם|שור רם]] מובא בגמרא'. \n\nאנא החזר רק את התמלול הסופי, ללא שום הקדמות או סימני Markdown של קוד.";
  const MERGE_FAST = "המטרה שלך היא לאחד בין הגרסאות השונות במהירות ליצירת טקסט רציף, אחיד וברור.\nהיעזר בקובץ השמע כדי לפתור סתירות בין הגרסאות במידה וישנן, והתעלם משגיאות פליטת קולמוס או שגיאות כתיב אקראיות.\n\nאנא החזר רק את התמלול הסופי בשלמותו. אל תכתוב הערות שוליים, אל תכניס חלופות, ואל תכתוב שום הקדמה.";

  const state = {
    apiKey: "",
    file: null,
    duration: null,
    iterations: 3,
    globalMode: "flash",
    audioModels: Array(10).fill("flash"),
    mergeModel: "pro",
    audioPrompts: Array(10).fill(DEFAULT_FAST),
    mergePrompt: MERGE_PRO,
    drafts: [],
    finalHtml: "",
    fontSize: 20,
    abort: null,
    uploadedFiles: [],
    startedAt: 0,
    timer: null,
  };

  const $ = (id) => document.getElementById(id);

  function showBanner(message, kind) {
    const banner = $("banner");
    banner.textContent = message || "";
    banner.className = "banner" + (kind ? " " + kind : "") + (message ? "" : " hidden");
  }

  function setStep(step) {
    document.querySelectorAll(".step").forEach((el) => {
      const n = Number(el.dataset.step);
      el.classList.toggle("active", n === step);
      el.classList.toggle("done", n < step);
    });
    $("setupView").classList.toggle("hidden", step !== 1);
    $("progressView").classList.toggle("hidden", step !== 2);
    $("compareView").classList.toggle("hidden", step !== 3);
    $("finalView").classList.toggle("hidden", step !== 4);
  }

  function persistSettings() {
    Store.saveSettings({
      iterations: state.iterations,
      globalMode: state.globalMode,
      audioModels: state.audioModels,
      mergeModel: state.mergeModel,
      dark: document.documentElement.classList.contains("dark"),
    });
  }

  function applySavedSettings() {
    const saved = Store.loadSettings();
    state.iterations = Math.min(10, Math.max(2, Number(saved.iterations) || 3));
    state.globalMode = Models.resolveModeKey(saved.globalMode, "flash");
    state.mergeModel = Models.resolveModeKey(saved.mergeModel, "pro");
    state.audioModels = Array.from({ length: 10 }, (_, i) => Models.resolveModeKey(saved.audioModels?.[i], state.globalMode));
    if (saved.dark) document.documentElement.classList.add("dark");
    $("iterations").value = String(state.iterations);
    $("iterationsValue").textContent = String(state.iterations);
  }

  function renderModels() {
    const wrap = $("globalModels");
    wrap.innerHTML = "";
    Object.values(Models.GEMINI_MODELS).forEach((model) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "model-card" + (state.globalMode === model.key ? " active" : "");
      btn.innerHTML = `<strong>${model.label}</strong><small>${model.hint}</small>`;
      btn.onclick = () => {
        state.globalMode = model.key;
        state.audioModels = Array(10).fill(model.key);
        state.audioPrompts = Array(10).fill(model.key === "pro" ? DEFAULT_DEEP : DEFAULT_FAST);
        state.mergeModel = model.key;
        state.mergePrompt = model.key === "pro" ? MERGE_PRO : MERGE_FAST;
        persistSettings();
        renderModels();
        renderAdvanced();
      };
      wrap.appendChild(btn);
    });
    $("modelHelp").textContent = "Lite 3.5 לחסכון, Helium לתמלול שוטף, Carbon להשוואה מעמיקה. אפשר לערבב מודלים בהגדרות המתקדמות.";
  }

  function modelOptions(selected) {
    return Object.values(Models.GEMINI_MODELS)
      .map((model) => `<option value="${model.key}" ${selected === model.key ? "selected" : ""}>${model.label}</option>`)
      .join("");
  }

  function renderAdvanced() {
    const box = $("advancedBox");
    const rows = Array.from({ length: state.iterations }, (_, i) => `
      <div class="progress-card">
        <div class="progress-head">
          <strong>חזרה ${i + 1}</strong>
          <select data-iter-model="${i}">${modelOptions(state.audioModels[i])}</select>
        </div>
        <textarea data-iter-prompt="${i}">${Text.escapeHtml(state.audioPrompts[i])}</textarea>
      </div>
    `).join("");
    box.innerHTML = `
      ${rows}
      <div class="field">
        <label>מודל מסכם</label>
        <select id="mergeModelSelect">${modelOptions(state.mergeModel)}</select>
      </div>
      <div class="field">
        <label>הנחיית איחוד והשוואה</label>
        <textarea id="mergePromptInput">${Text.escapeHtml(state.mergePrompt)}</textarea>
      </div>
    `;
    box.querySelectorAll("[data-iter-model]").forEach((select) => {
      select.onchange = () => {
        const i = Number(select.dataset.iterModel);
        state.audioModels[i] = Models.resolveModeKey(select.value, "flash");
        state.audioPrompts[i] = state.audioModels[i] === "pro" ? DEFAULT_DEEP : DEFAULT_FAST;
        persistSettings();
        renderAdvanced();
      };
    });
    box.querySelectorAll("[data-iter-prompt]").forEach((area) => {
      area.oninput = () => {
        state.audioPrompts[Number(area.dataset.iterPrompt)] = area.value;
      };
    });
    $("mergeModelSelect").onchange = (event) => {
      state.mergeModel = Models.resolveModeKey(event.target.value, "pro");
      state.mergePrompt = state.mergeModel === "pro" ? MERGE_PRO : MERGE_FAST;
      persistSettings();
      renderAdvanced();
    };
    $("mergePromptInput").oninput = (event) => {
      state.mergePrompt = event.target.value;
    };
  }

  function updateStartEnabled() {
    $("startBtn").disabled = !(state.file && state.apiKey);
  }

  async function setFile(file) {
    if (!file) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i.test(file.name)) {
      showBanner("אנא העלו קובץ שמע בלבד.", "error");
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      showBanner("הקובץ גדול מ-500MB. פצלו את ההקלטה או דחסו אותה לפני ההעלאה.", "error");
      return;
    }
    state.file = file;
    state.duration = await AudioTools.readDuration(file);
    $("dropzone").classList.add("has-file");
    const minutes = state.duration ? ` · ${Math.round(state.duration / 60)} דק'` : "";
    $("fileMeta").textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(2)} MB${minutes}`;
    showBanner("");
    updateStartEnabled();
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  function renderProgress() {
    $("progressList").innerHTML = state.drafts.map((draft) => `
      <article class="progress-card">
        <div class="progress-head">
          <strong>${draft.title}</strong>
          <span>${draft.statusLabel}</span>
        </div>
        <div class="bar"><i style="width:${draft.percent}%"></i></div>
        ${draft.text ? `<div class="draft-text">${Text.escapeHtml(draft.text)}</div>` : ""}
      </article>
    `).join("");
  }

  function setOverall(percent) {
    $("overallBar").style.width = `${percent}%`;
  }

  async function prepareAudioSources(signal) {
    const mimeType = AudioTools.normalizeMime(state.file);
    const duration = state.duration;
    const needsChunk = AudioTools.shouldChunk(state.file, duration);
    const sources = [];

    if (!needsChunk && state.file.size <= AudioTools.INLINE_SAFE_BYTES) {
      sources.push({
        mimeType,
        base64: await AudioTools.blobToBase64(state.file),
        label: "הקלטה מלאה",
      });
      return sources;
    }

    if (!needsChunk) {
      try {
        const uploaded = await Gemini.uploadFile(state.apiKey, state.file, state.file.name, mimeType, signal);
        state.uploadedFiles.push(uploaded.name);
        sources.push({ mimeType: uploaded.mimeType || mimeType, fileUri: uploaded.uri, label: "הקלטה מלאה" });
        return sources;
      } catch (error) {
        showBanner("העלאה ל-Files API לא זמינה בדפדפן זה. מפצלים את ההקלטה לקטעים.", "");
      }
    }

    let built;
    try {
      built = await AudioTools.buildChunks(state.file);
    } catch (error) {
      if (state.file.size <= AudioTools.INLINE_SAFE_BYTES) {
        sources.push({
          mimeType,
          base64: await AudioTools.blobToBase64(state.file),
          label: "הקלטה מלאה",
        });
        return sources;
      }
      throw new Error("לא ניתן לפצל את קובץ השמע בדפדפן זה. נסו קובץ קצר או דחוס יותר.");
    }
    state.duration = built.duration;
    for (const chunk of built.chunks) {
      if (chunk.blob.size <= AudioTools.INLINE_SAFE_BYTES) {
        sources.push({
          mimeType: "audio/wav",
          base64: await AudioTools.blobToBase64(chunk.blob),
          label: `${chunk.label} (${formatTime(chunk.start)}-${formatTime(chunk.end)})`,
          start: chunk.start,
          end: chunk.end,
        });
      } else {
        const uploaded = await Gemini.uploadFile(state.apiKey, chunk.blob, `${state.file.name}-${chunk.index}.wav`, "audio/wav", signal);
        state.uploadedFiles.push(uploaded.name);
        sources.push({
          mimeType: "audio/wav",
          fileUri: uploaded.uri,
          label: `${chunk.label} (${formatTime(chunk.start)}-${formatTime(chunk.end)})`,
          start: chunk.start,
          end: chunk.end,
        });
      }
    }
    return sources;
  }

  function systemFor(mode, merge) {
    if (merge) {
      return mode === "pro"
        ? "אתה מומחה על בעריכת טקסטים תורניים. עליך לפעול כ'מודל חושב' (Reasoning). נתח את הגרסאות צעד-אחר-צעד, האזן לשמע המקורי במקומות בהם יש מחלוקת בין הגרסאות, והפעל שיקול דעת הלכתי עמוק כדי להבין מה הרב באמת אמר. הרכב תמלול סופי, השלם והרציף."
        : "אתה מומחה בעריכת טקסטים תורניים. תפקידך לאחד במהירות מספר תמלולים לכדי תמלול סופי תוך היעזרות בשמע המקורי.";
    }
    return mode === "pro"
      ? "אתה עוזר וירטואלי מומחה לתמלול טקסטים תורניים, שיעורי תורה, גמרא והלכה. עליך לבצע ניתוח מעמיק, להבין את ההקשר של הסוגיה, לשמור על שפה נקייה ומכובדת, ולדייק בצורה קיצונית במונחים."
      : "אתה עוזר וירטואלי מומחה לתמלול טקסטים תורניים, שיעורי תורה, גמרא והלכה. שמור על שפה נקייה ומכובדת, ודייק במונחים.";
  }

  async function transcribeSource(source, prompt, modeKey, signal) {
    const model = Models.getModel(modeKey, "flash");
    const chunkNote = source.start != null
      ? `\nזהו קטע מתוך שיעור ארוך, מהשנייה ${Math.floor(source.start)} עד ${Math.floor(source.end)}. תמלל רק את מה שנאמר בקטע זה.`
      : "";
    return Gemini.generateContent({
      apiKey: state.apiKey,
      model,
      prompt: prompt + chunkNote,
      systemText: systemFor(modeKey, false),
      audio: source,
      signal,
    });
  }

  async function mergeSource(source, drafts, signal) {
    const model = Models.getModel(state.mergeModel, "pro");
    let prompt = `להלן ${drafts.length} גרסאות של תמלול של קובץ השמע המצורף לבקשה זו.\n\n${state.mergePrompt}\n\n--- גרסאות התמלול לבדיקה והשוואה מול השמע ---\n`;
    drafts.forEach((text, index) => {
      prompt += `\n>>> תחילת גרסה ${index + 1} <<<\n${text}\n>>> סוף גרסה ${index + 1} <<<\n`;
    });
    return Gemini.generateContent({
      apiKey: state.apiKey,
      model,
      prompt,
      systemText: systemFor(state.mergeModel, true),
      audio: source,
      signal,
      thinkingLevel: "HIGH",
    });
  }

  async function startTranscription() {
    if (!state.file || !state.apiKey) {
      showBanner("יש לבחור קובץ ולהזין מפתח API בהגדרות.", "error");
      return;
    }
    state.abort = new AbortController();
    state.uploadedFiles = [];
    state.startedAt = Date.now();
    setStep(2);
    showBanner("");
    $("progressTitle").textContent = "מעבד נתונים...";
    state.timer = setInterval(() => {
      $("progressMeta").textContent = `זמן שעבר: ${formatTime((Date.now() - state.startedAt) / 1000)}`;
    }, 500);

    try {
      $("progressList").innerHTML = `<article class="progress-card"><strong>מכין את קובץ השמע...</strong></article>`;
      const sources = await prepareAudioSources(state.abort.signal);
      const iterationTexts = Array.from({ length: state.iterations }, () => []);
      state.drafts = Array.from({ length: state.iterations }, (_, i) => ({
        title: `גרסה ${i + 1} · ${Models.getModel(state.audioModels[i]).label}`,
        statusLabel: "ממתין",
        percent: 0,
        text: "",
      }));
      renderProgress();

      const totalJobs = state.iterations * sources.length + sources.length;
      let doneJobs = 0;

      for (let i = 0; i < state.iterations; i++) {
        state.drafts[i].statusLabel = "מעבד...";
        renderProgress();
        for (let s = 0; s < sources.length; s++) {
          const piece = await transcribeSource(
            sources[s],
            state.audioPrompts[i] || DEFAULT_FAST,
            state.audioModels[i] || "flash",
            state.abort.signal
          );
          iterationTexts[i].push(piece);
          state.drafts[i].text = iterationTexts[i].join("\n\n");
          state.drafts[i].percent = Math.round(((s + 1) / sources.length) * 100);
          doneJobs += 1;
          setOverall(Math.round((doneJobs / totalJobs) * 100));
          renderProgress();
        }
        state.drafts[i].statusLabel = "הושלם";
        renderProgress();
      }

      const mergedPieces = [];
      state.drafts.push({ title: `סנכרון סופי · ${Models.getModel(state.mergeModel).label}`, statusLabel: "מעבד...", percent: 10, text: "" });
      renderProgress();
      for (let s = 0; s < sources.length; s++) {
        const pieceDrafts = iterationTexts.map((parts) => parts[s]);
        const merged = await mergeSource(sources[s], pieceDrafts, state.abort.signal);
        mergedPieces.push(Text.cleanModelText(merged));
        doneJobs += 1;
        setOverall(Math.round((doneJobs / totalJobs) * 100));
      }
      const mergedText = mergedPieces.join("\n\n");
      state.drafts[state.drafts.length - 1].statusLabel = "הושלם";
      state.drafts[state.drafts.length - 1].percent = 100;
      state.drafts[state.drafts.length - 1].text = mergedText;
      renderProgress();

      const html = Text.variationsToHtml(mergedText);
      const temp = document.createElement("div");
      temp.innerHTML = html;
      Text.decorateMarks(temp);
      state.finalHtml = temp.innerHTML;
      state.iterationTexts = iterationTexts.map((parts) => parts.join("\n\n"));
      renderCompare();
      setStep(3);
      await Store.saveHistory({
        id: `h_${Date.now()}`,
        createdAt: Date.now(),
        filename: state.file.name,
        drafts: state.iterationTexts,
        finalHtml: state.finalHtml,
      });
    } catch (error) {
      if (error.name === "AbortError") return;
      showBanner(error.message || "אירעה שגיאה לא צפויה בתהליך.", "error");
      $("progressTitle").textContent = "שגיאה";
    } finally {
      clearInterval(state.timer);
      state.uploadedFiles.forEach((name) => Gemini.deleteFile(state.apiKey, name));
    }
  }

  function renderCompare() {
    const drafts = state.iterationTexts || [];
    $("compareGrid").innerHTML = drafts.map((text, i) => `
      <article class="compare-col">
        <header>גרסה ${i + 1} · ${Models.getModel(state.audioModels[i]).label}</header>
        <div class="compare-body">${i === 0 ? Text.escapeHtml(text) : Text.renderDiffHtml(drafts[0], text)}</div>
      </article>
    `).join("");
  }

  function openFinal() {
    $("editor").innerHTML = state.finalHtml;
    $("editor").style.fontSize = `${state.fontSize}px`;
    setStep(4);
  }

  function currentHtml() {
    return $("editor").innerHTML;
  }

  function handleEditorClick(event) {
    if (event.target.classList.contains("delete-mark")) {
      event.preventDefault();
      const mark = event.target.closest("mark");
      const prev = mark?.previousElementSibling;
      if (prev && prev.classList.contains("original-text")) prev.replaceWith(...prev.childNodes);
      mark?.remove();
      state.finalHtml = currentHtml();
    } else if (event.target.closest("mark")) {
      event.preventDefault();
      const mark = event.target.closest("mark");
      const prev = mark.previousElementSibling;
      const textNode = Array.from(mark.childNodes).find((n) => n.nodeType === Node.TEXT_NODE);
      if (prev && prev.classList.contains("original-text") && textNode) {
        const currentOriginal = prev.textContent;
        prev.textContent = textNode.nodeValue;
        textNode.nodeValue = currentOriginal;
        state.finalHtml = currentHtml();
      }
    }
  }

  async function renderHistory() {
    const rows = await Store.listHistory();
    $("historyList").innerHTML = rows.length
      ? rows.map((row) => `
        <div class="history-item">
          <strong>${Text.escapeHtml(row.filename)}</strong>
          <div class="muted">${new Date(row.createdAt).toLocaleString("he-IL")}</div>
          <button class="btn" data-open-history="${row.id}" type="button">פתח</button>
          <button class="btn" data-del-history="${row.id}" type="button">מחק</button>
        </div>
      `).join("")
      : `<p class="muted">אין עדיין תמלולים שמורים.</p>`;
    $("historyList").querySelectorAll("[data-open-history]").forEach((btn) => {
      btn.onclick = async () => {
        const rowsNow = await Store.listHistory();
        const row = rowsNow.find((item) => item.id === btn.dataset.openHistory);
        if (!row) return;
        state.iterationTexts = row.drafts || [];
        state.finalHtml = row.finalHtml || "";
        renderCompare();
        openFinal();
        closeDrawers();
      };
    });
    $("historyList").querySelectorAll("[data-del-history]").forEach((btn) => {
      btn.onclick = async () => {
        await Store.deleteHistory(btn.dataset.delHistory);
        renderHistory();
      };
    });
  }

  function openDrawer(id) {
    $("drawerBackdrop").classList.remove("hidden");
    $(id).classList.remove("hidden");
  }
  function closeDrawers() {
    $("drawerBackdrop").classList.add("hidden");
    $("settingsDrawer").classList.add("hidden");
    $("historyDrawer").classList.add("hidden");
  }

  function resetAll() {
    state.abort?.abort();
    clearInterval(state.timer);
    state.file = null;
    state.drafts = [];
    state.finalHtml = "";
    $("fileInput").value = "";
    $("dropzone").classList.remove("has-file");
    $("fileMeta").textContent = "עדיין לא נבחר קובץ";
    setOverall(0);
    setStep(1);
    updateStartEnabled();
  }

  function bind() {
    $("year").textContent = String(new Date().getFullYear());
    $("themeBtn").onclick = () => {
      document.documentElement.classList.toggle("dark");
      persistSettings();
    };
    $("settingsBtn").onclick = () => {
      $("apiKeyInput").value = state.apiKey;
      openDrawer("settingsDrawer");
    };
    $("historyBtn").onclick = async () => {
      await renderHistory();
      openDrawer("historyDrawer");
    };
    $("closeSettingsBtn").onclick = closeDrawers;
    $("closeHistoryBtn").onclick = closeDrawers;
    $("drawerBackdrop").onclick = closeDrawers;
    $("saveKeyBtn").onclick = () => {
      const value = $("apiKeyInput").value.trim();
      if (value.length <= 10) {
        showBanner("אנא הזינו מפתח API תקין.", "error");
        return;
      }
      state.apiKey = value;
      Store.saveApiKey(value);
      updateStartEnabled();
      showBanner("המפתח נשמר בדפדפן זה בלבד.", "ok");
      closeDrawers();
    };
    $("clearKeyBtn").onclick = () => {
      state.apiKey = "";
      Store.clearApiKey();
      $("apiKeyInput").value = "";
      updateStartEnabled();
    };
    $("clearHistoryBtn").onclick = async () => {
      await Store.clearHistory();
      showBanner("ההיסטוריה המקומית נמחקה.", "ok");
    };
    $("iterations").oninput = (event) => {
      state.iterations = Number(event.target.value);
      $("iterationsValue").textContent = String(state.iterations);
      persistSettings();
      renderAdvanced();
    };
    $("advancedToggle").onclick = () => $("advancedBox").classList.toggle("hidden");
    $("dropzone").onclick = () => $("fileInput").click();
    $("fileInput").onchange = (event) => setFile(event.target.files[0]);
    ["dragenter", "dragover"].forEach((name) => {
      $("dropzone").addEventListener(name, (event) => {
        event.preventDefault();
        $("dropzone").classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((name) => {
      $("dropzone").addEventListener(name, (event) => {
        event.preventDefault();
        $("dropzone").classList.remove("dragover");
      });
    });
    $("dropzone").addEventListener("drop", (event) => setFile(event.dataTransfer.files[0]));
    $("startBtn").onclick = startTranscription;
    $("cancelBtn").onclick = resetAll;
    $("restartBtn").onclick = resetAll;
    $("toFinalBtn").onclick = openFinal;
    $("backCompareBtn").onclick = () => setStep(3);
    $("editor").onclick = handleEditorClick;
    $("editor").onblur = () => {
      state.finalHtml = currentHtml();
    };
    $("fontUp").onclick = () => {
      state.fontSize = Math.min(32, state.fontSize + 2);
      $("editor").style.fontSize = `${state.fontSize}px`;
    };
    $("fontDown").onclick = () => {
      state.fontSize = Math.max(14, state.fontSize - 2);
      $("editor").style.fontSize = `${state.fontSize}px`;
    };
    $("copyBtn").onclick = async () => {
      await Export.copyText(Text.htmlToPlain(currentHtml(), true));
      showBanner("הטקסט הועתק.", "ok");
    };
    $("txtBtn").onclick = () => Export.downloadTxt(Text.htmlToPlain(currentHtml(), true), "תמלול_סופי.txt");
    $("docxBtn").onclick = () => Export.downloadDocx("תמלול תורני", Text.paragraphsFromHtml(currentHtml()), "תמלול_סופי.docx");
    $("printBtn").onclick = () => window.print();
  }

  function init() {
    state.apiKey = Store.migrateApiKey();
    applySavedSettings();
    bind();
    renderModels();
    renderAdvanced();
    updateStartEnabled();
    if (!state.apiKey) showBanner("פתחו הגדרות והזינו מפתח API כדי להתחיל.", "");
  }

  init();
})();
