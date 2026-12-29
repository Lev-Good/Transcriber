(function (global) {
  function tokenize(text) {
    return String(text || "")
      .replace(/\r/g, "")
      .split(/(\s+)/)
      .filter((token) => token.length);
  }

  function lcsMatrix(a, b) {
    const rows = a.length;
    const cols = b.length;
    const dp = Array.from({ length: rows + 1 }, () => new Uint16Array(cols + 1));
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = cols - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    return dp;
  }

  function diffTokens(baseText, otherText) {
    const a = tokenize(baseText).filter((t) => !/^\s+$/.test(t));
    const b = tokenize(otherText).filter((t) => !/^\s+$/.test(t));
    const dp = lcsMatrix(a, b);
    const marks = [];
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        marks.push({ type: "same", text: b[j] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        marks.push({ type: "miss", text: a[i] });
        i++;
      } else {
        marks.push({ type: "extra", text: b[j] });
        j++;
      }
    }
    while (i < a.length) marks.push({ type: "miss", text: a[i++] });
    while (j < b.length) marks.push({ type: "extra", text: b[j++] });
    return marks;
  }

  function renderDiffHtml(baseText, otherText) {
    if (!baseText) return escapeHtml(otherText || "");
    return diffTokens(baseText, otherText)
      .map((part) => {
        const safe = escapeHtml(part.text);
        if (part.type === "miss") return `<span class="diff-miss" title="חסר ביחס לגרסה הראשונה">${safe}</span>`;
        if (part.type === "extra") return `<span class="diff-extra" title="שונה מהגרסה הראשונה">${safe}</span>`;
        return safe;
      })
      .join(" ");
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function cleanModelText(text) {
    return String(text || "")
      .replace(/```[a-z]*\n?/gi, "")
      .replace(/```/g, "")
      .trim();
  }

  function variationsToHtml(text) {
    let html = cleanModelText(text)
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
    html = html.replace(/\[\[([\s\S]*?)\|([\s\S]*?)\]\]/g, (_, original, variations) => {
      const varsFormatted = variations.replace(/\|/g, " / ");
      return `<span class="original-text">${escapeHtml(original.trim())}</span><mark class="variation-mark">${escapeHtml(varsFormatted.trim())}</mark>`;
    });
    html = html.replace(/(?:\r\n|\r|\n)/g, "<br>");
    return html;
  }

  function decorateMarks(root) {
    root.querySelectorAll("mark").forEach((mark) => {
      if (mark.querySelector(".delete-mark")) return;
      const delBtn = document.createElement("span");
      delBtn.className = "delete-mark";
      delBtn.contentEditable = "false";
      delBtn.textContent = "✕";
      delBtn.title = "מחק חלופה זו";
      mark.classList.add("variation-mark");
      mark.title = "לחץ כאן כדי להחליף בין הגרסאות";
      mark.appendChild(delBtn);
    });
  }

  function htmlToPlain(html, forTxt) {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = html || "";
    wrapper.querySelectorAll("mark").forEach((mark) => {
      const del = mark.querySelector(".delete-mark");
      if (del) del.remove();
      if (forTxt) {
        mark.prepend(" [");
        mark.append("] ");
      }
    });
    wrapper.querySelectorAll(".original-text").forEach((node) => node.replaceWith(...node.childNodes));
    return (wrapper.innerText || wrapper.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
  }

  function paragraphsFromHtml(html) {
    const plain = htmlToPlain(html, true);
    return plain
      .split(/\n{2,}/)
      .map((block) => block.replace(/\n/g, " ").trim())
      .filter(Boolean);
  }

  global.TorahText = {
    renderDiffHtml,
    escapeHtml,
    cleanModelText,
    variationsToHtml,
    decorateMarks,
    htmlToPlain,
    paragraphsFromHtml,
  };
})(window);
