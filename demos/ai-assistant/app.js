/* DocPilot demo — локальный RAG-интерфейс.
 * Если рядом работает backend (server.py), ответы генерирует LLM по найденным фрагментам.
 * На статичном хостинге работает браузерный поиск без LLM: он честно показывает найденные цитаты.
 */
(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const plural = (n, one, few, many) => { const n10 = n % 10, n100 = n % 100; return n10 === 1 && n100 !== 11 ? one : n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14) ? few : many; };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const state = { backend: false, status: null, documents: [], chunks: [], localIndex: null, busy: false };
  const els = {
    app: $(".app"), sidebarOverlay: $("#sidebarOverlay"), docsToggle: $("#docsToggle"), docList: $("#docList"), kbCount: $("#kbCount"), chunksCount: $("#chunksCount"),
    status: $("#statusBadge"), clear: $("#clearChatBtn"), welcome: $("#welcome"), messages: $("#messages"), chatScroll: $("#chatScroll"),
    form: $("#askForm"), input: $("#questionInput"), send: $("#sendBtn"), suggestions: $$(".suggestion"), toast: $("#toast")
  };
  const DOC_PALETTES = [
    { color: "#bbb1ff", bg: "rgba(139,125,255,.18)" },
    { color: "#8fe0be", bg: "rgba(87,196,153,.15)" },
    { color: "#ffc3a0", bg: "rgba(240,138,85,.17)" },
    { color: "#9bc6ff", bg: "rgba(93,156,245,.16)" },
    { color: "#f3c66f", bg: "rgba(232,168,62,.16)" }
  ];
  let toastTimer = null;
  function showToast(text) { clearTimeout(toastTimer); els.toast.textContent = text; els.toast.hidden = false; toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2600); }

  /* ----------------------- Browser-side fallback retrieval ----------------------- */
  const STOPWORDS = new Set(`и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь этом один почти мой тем чтобы нее сейчас были куда зачем всех никогда можно при наконец два об другой хоть после над больше тот через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно всю между также данный данная данные этом эта эти это который которые которая которое которых котором очень кроме например таких такие такая такое будут является являются либо однако поэтому тогда сейчас чтобы чем такая`.split(/\s+/));
  const RUSSIAN_SUFFIXES = [...new Set(`иями ями ами ого его ому ему ыми ими ения ению ением ении ать ять ить еть ует уют ешь ишь ете ите ут ют ат ят ах ях ов ев ей ий ый ой ая яя ое ее ые ие ую юю ом ем ам ям ка ки ко кой кого ком кем кую ким ких ться тся стся вшись вший вшая вшее вшие ших шим ости ость ный ная ное ные ных ным ного ному ого ную ой ами ья ье ью ьи ьё ия ии ию ией иям иях ий ие у ю а я ы и е ё о ь й`.split(/\s+/))].sort((a, b) => b.length - a.length);
  function normalizeText(text) { return String(text).toLowerCase().replace(/ё/g, "е").replace(/\u00a0/g, " "); }
  function stem(word) {
    word = normalizeText(word);
    if (!/^[а-я]+$/.test(word)) return word;
    for (const suffix of RUSSIAN_SUFFIXES) {
      if (word.length - suffix.length >= 4 && word.endsWith(suffix)) {
        const candidate = word.slice(0, -suffix.length);
        if (/[а-я]/.test(candidate) && (candidate.length >= 4 || /[аеёиоуыэюя]/.test(candidate))) return candidate;
      }
    }
    return word;
  }
  function tokenize(text) { return (normalizeText(text).match(/[а-яa-z0-9]+/g) || []).filter((word) => !STOPWORDS.has(word) && word.length > 1).map(stem); }
  function buildLocalIndex(chunks) {
    const docs = chunks.map((chunk) => { const tokens = tokenize(`${chunk.doc_title} ${chunk.section} ${chunk.text}`); const counts = new Map(); tokens.forEach((token) => counts.set(token, (counts.get(token) || 0) + 1)); return { counts, length: tokens.length }; });
    const df = new Map(); docs.forEach((doc) => doc.counts.forEach((_, term) => df.set(term, (df.get(term) || 0) + 1)));
    const idf = new Map(); df.forEach((freq, term) => idf.set(term, Math.log(1 + (docs.length - freq + 0.5) / (freq + 0.5))));
    return { docs, df, idf, vocab: [...df.keys()], avgdl: docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(1, docs.length) || 1, k1: 1.5, b: 0.72 };
  }
  function localVariants(term, index) {
    const variants = new Map();
    if (index.idf.has(term)) variants.set(term, 1);
    if (term.length < 4) return variants;
    const prefix = term.slice(0, Math.min(term.length, 5));
    for (const candidate of index.vocab) {
      if (candidate === term || candidate.length < 4) continue;
      if (candidate.startsWith(term) || term.startsWith(candidate) || candidate.slice(0, prefix.length) === prefix) variants.set(candidate, Math.max(variants.get(candidate) || 0, 0.62));
    }
    return variants;
  }
  function localSearch(query, topK = 4) {
    const index = state.localIndex; if (!index) return [];
    const queryTerms = [...new Set(tokenize(query))].filter((term) => term.length > 1);
    if (!queryTerms.length) return [];
    const scores = new Array(index.docs.length).fill(0);
    for (const original of queryTerms) {
      for (const [term, weight] of localVariants(original, index)) {
        if (!index.idf.has(term)) continue;
        index.docs.forEach((doc, i) => { const tf = doc.counts.get(term) || 0; if (!tf) return; const norm = 1 - index.b + index.b * (doc.length / index.avgdl); scores[i] += weight * index.idf.get(term) * (tf * (index.k1 + 1)) / (tf + index.k1 * norm); });
      }
    }
    const ranked = scores.map((score, i) => ({ score, i })).filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
    if (!ranked.length) return [];
    const maxScore = ranked[0].score;
    return ranked.slice(0, topK).map(({ score, i }) => { const chunk = state.chunks[i]; return { id: chunk.id, doc_id: chunk.doc_id, doc_title: chunk.doc_title, section: chunk.section, text: chunk.text, score: Number(score.toFixed(4)), relevance: Number((score / maxScore).toFixed(3)) }; });
  }
  function localAnswer(question) {
    const started = performance.now();
    const sources = localSearch(question, 4);
    if (!sources.length) return { answer: "В загруженных документах не нашлось информации по этому вопросу. Попробуйте переформулировать или уточнить, о каком формате, сроке или процессе идёт речь.", mode: "none", provider: "Локальный поиск", sources: [], latency_ms: Math.round(performance.now() - started), notice: "Совпадений в базе знаний не найдено." };
    const lines = ["Вот наиболее релевантный фрагмент из базы знаний:", "", sources[0].text, "", `Источник: [1] «${sources[0].doc_title}» → ${sources[0].section}.`];
    if (sources[1] && sources[1].relevance >= 0.82) lines.push("", "Дополнительно — связанный фрагмент:", "", sources[1].text, "", `Источник: [2] «${sources[1].doc_title}» → ${sources[1].section}.`);
    lines.push("", "Это демо-режим без языковой модели: показан найденный текст документа, а не пересказ.");
    return { answer: lines.join("\n"), mode: "extractive-local", provider: "Локальный поиск (браузер)", sources: sources.map((source, i) => ({ ...source, n: i + 1, cited: false })), latency_ms: Math.round(performance.now() - started), notice: "Демо-режим без LLM: показан наиболее релевантный фрагмент документа." };
  }

  /* ----------------------- Rendering helpers ----------------------- */
  function renderDocuments() {
    const count = state.documents.length, chunks = state.chunks.length;
    els.kbCount.textContent = `${count} ${plural(count, "документ", "документа", "документов")}`;
    els.chunksCount.textContent = `${chunks} ${plural(chunks, "фрагмент", "фрагмента", "фрагментов")}`;
    $("#docCountMeta").textContent = `${count} ${plural(count, "документ", "документа", "документов")}`;
    $("#chunkCountMeta").textContent = `${chunks} ${plural(chunks, "фрагмент", "фрагмента", "фрагментов")}`;
    els.docList.innerHTML = state.documents.map((doc, index) => {
      const palette = DOC_PALETTES[index % DOC_PALETTES.length];
      return `<div class="doc-item" style="--doc-color:${palette.color};--doc-bg:${palette.bg}">
        <span class="doc-item__icon" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
        <div class="doc-item__text"><span class="doc-item__title">${esc(doc.title)}</span><span class="doc-item__meta">${doc.sections} ${plural(doc.sections, "раздел", "раздела", "разделов")} · MD</span></div>
      </div>`;
    }).join("");
  }
  function renderStatus(status) {
    const mode = status.mode === "llm" ? "llm" : status.mode === "offline" ? "fallback" : "extractive";
    els.status.dataset.mode = mode;
    els.status.querySelector(".status__text").textContent = mode === "llm" ? (status.provider || "LLM подключена") : mode === "offline" ? "Демо-режим · поиск без LLM" : "Локальный поиск · без LLM";
    els.status.title = mode === "llm" ? `Ответы генерирует ${status.provider || "LLM"} по найденным фрагментам` : "Языковая модель не подключена: показываются найденные фрагменты документов";
  }
  function setBusy(busy) {
    state.busy = busy;
    els.send.disabled = busy || !els.input.value.trim();
    els.suggestions.forEach((button) => { button.disabled = busy; });
    els.clear.disabled = busy;
    els.clear.setAttribute("aria-disabled", String(busy));
  }
  function updateSendState() { els.send.disabled = state.busy || !els.input.value.trim(); }
  function autoResize() { els.input.style.height = "auto"; els.input.style.height = `${Math.min(els.input.scrollHeight, 138)}px`; }
  function scrollToBottom(instant = false) { requestAnimationFrame(() => { els.chatScroll.scrollTo({ top: els.chatScroll.scrollHeight, behavior: instant || reducedMotion ? "auto" : "smooth" }); }); }

  function renderRichText(text, validCitations) {
    const safe = esc(String(text || "").trim())
      .replace(/\r\n/g, "\n")
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[(\d{1,2})\]/g, (match, number) => validCitations.has(Number(number)) ? `<button class="cite-ref" type="button" data-cite="${number}" aria-label="Показать источник ${number}" title="Открыть источник ${number}">${number}</button>` : match);
    const lines = safe.split("\n");
    const html = [];
    let listType = null;
    const closeList = () => { if (listType) { html.push(`</${listType}>`); listType = null; } };
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) { closeList(); continue; }
      const unordered = line.match(/^[-•*]\s+(.+)$/);
      const ordered = line.match(/^\d+[.)]\s+(.+)$/);
      if (unordered) { if (listType !== "ul") { closeList(); listType = "ul"; html.push("<ul>"); } html.push(`<li>${unordered[1]}</li>`); }
      else if (ordered) { if (listType !== "ol") { closeList(); listType = "ol"; html.push("<ol>"); } html.push(`<li>${ordered[1]}</li>`); }
      else { closeList(); html.push(`<p>${line}</p>`); }
    }
    closeList();
    return html.join("");
  }

  function appendUserMessage(question) {
    const article = document.createElement("article"); article.className = "message message--user";
    const bubble = document.createElement("div"); bubble.className = "user-bubble"; bubble.textContent = question;
    article.appendChild(bubble); els.messages.appendChild(article);
  }
  function appendTyping() {
    const article = document.createElement("article"); article.className = "message message--assistant message--typing";
    article.setAttribute("aria-busy", "true");
    article.innerHTML = '<div class="ai-avatar" aria-hidden="true">✦</div><div class="assistant-body"><div class="answer-card answer-card--loading"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>Ищу ответ в документах…</span></div></div>';
    els.messages.appendChild(article); scrollToBottom(); return article;
  }
  function modeMeta(result) {
    if (result.mode === "llm") return { css: "message-meta__mode--llm", label: result.provider || "LLM" };
    if (result.mode === "none") return { css: "message-meta__mode--warn", label: "В документах нет ответа" };
    if (result.mode === "extractive-fallback") return { css: "message-meta__mode--warn", label: "Локальный поиск · LLM недоступен" };
    return { css: "", label: "Локальный поиск без LLM" };
  }
  function appendAssistantMessage(result) {
    const article = document.createElement("article"); article.className = "message message--assistant";
    const sources = Array.isArray(result.sources) ? result.sources : [];
    const validCitations = new Set(sources.map((source) => Number(source.n)).filter(Number.isFinite));
    const cited = sources.filter((source) => source.cited);
    const visibleSources = (cited.length ? cited : sources).slice(0, cited.length ? sources.length : 3);
    const meta = modeMeta(result);
    const seconds = result.latency_ms < 1000 ? `${result.latency_ms || 0} мс` : `${((result.latency_ms || 0) / 1000).toFixed(1).replace(".", ",")} с`;
    let html = `<div class="ai-avatar" aria-hidden="true">✦</div><div class="assistant-body"><div class="answer-card">${renderRichText(result.answer, validCitations)}</div>`;
    if (result.notice) html += `<div class="answer-notice${result.mode === "extractive-fallback" ? " answer-notice--warn" : ""}">${esc(result.notice)}</div>`;
    if (visibleSources.length) {
      const count = visibleSources.length;
      html += `<div class="sources"><div class="sources__head"><b>Источники</b><span>· ${count} ${plural(count, "фрагмент", "фрагмента", "фрагментов")}</span><span class="sources__line"></span></div><div class="source-list">`;
      visibleSources.forEach((source, index) => {
        html += `<details class="source-card" data-source="${Number(source.n)}"${index === 0 ? " open" : ""}>
          <summary><span class="source-card__num">[${Number(source.n)}]</span><span class="source-card__titles"><strong>${esc(source.section)}</strong><span>${esc(source.doc_title)}</span></span><span class="source-card__chevron" aria-hidden="true">⌄</span></summary>
          <div class="source-card__body">${esc(source.text)}<small>Фрагмент базы знаний · ${esc(source.doc_title)}</small></div>
        </details>`;
      });
      html += "</div></div>";
    }
    html += `<div class="message-meta"><span class="message-meta__mode ${meta.css}">${esc(meta.label)}</span><span>·</span><span>${esc(seconds)}</span>${result.mode === "llm" ? "<span>·</span><span>ответ по найденным фрагментам</span>" : ""}</div></div>`;
    article.innerHTML = html;
    els.messages.appendChild(article);
    // Если модель не поставила ни одной цитаты, оставляем источники видимыми как проверяемую опору.
    scrollToBottom();
  }

  /* ----------------------- Dialogue ----------------------- */
  async function askBackend(question) {
    const response = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ question }) });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || `Сервер ответил ошибкой ${response.status}`);
    if (!data || typeof data.answer !== "string") throw new Error("Некорректный ответ сервера");
    return data;
  }
  async function sendQuestion(question) {
    const text = String(question || "").trim();
    if (!text || state.busy) return;
    setBusy(true);
    els.welcome.hidden = true;
    appendUserMessage(text);
    scrollToBottom();
    const typing = appendTyping();
    let result;
    try {
      if (state.backend) {
        try {
          result = await askBackend(text);
        } catch (error) {
          console.warn("DocPilot backend error:", error);
          if (!state.localIndex) throw error;
          result = localAnswer(text);
          result.mode = "extractive-fallback";
          result.notice = "Сервер ассистента временно недоступен — показываю локальный поиск по документам.";
        }
      } else {
        await wait(260);
        result = localAnswer(text);
      }
      typing.remove();
      appendAssistantMessage(result);
    } catch (error) {
      console.error(error);
      typing.remove();
      const article = document.createElement("article"); article.className = "message message--assistant";
      article.innerHTML = '<div class="ai-avatar" aria-hidden="true">✦</div><div class="assistant-body"><div class="answer-card answer-card--error">Не получилось получить ответ. Попробуйте ещё раз или переставьте вопрос — я ищу только по загруженным документам.</div></div>';
      els.messages.appendChild(article); scrollToBottom();
    } finally {
      setBusy(false);
      if (!state.busy && !els.input.value.trim()) els.send.disabled = true;
      scrollToBottom();
    }
  }

  function clearChat() { if (state.busy) return; els.messages.innerHTML = ""; els.welcome.hidden = false; els.chatScroll.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" }); els.input.focus(); }
  function openSidebar() { els.app.classList.add("sidebar-open"); els.sidebarOverlay.hidden = false; els.docsToggle.setAttribute("aria-expanded", "true"); }
  function closeSidebar() { els.app.classList.remove("sidebar-open"); els.sidebarOverlay.hidden = true; els.docsToggle.setAttribute("aria-expanded", "false"); }

  function bindEvents() {
    els.form.addEventListener("submit", (event) => { event.preventDefault(); const question = els.input.value.trim(); if (!question || state.busy) return; els.input.value = ""; autoResize(); updateSendState(); sendQuestion(question); });
    els.input.addEventListener("input", () => { autoResize(); updateSendState(); });
    els.input.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); els.form.requestSubmit(); } });
    els.suggestions.forEach((button) => button.addEventListener("click", () => sendQuestion(button.dataset.question)));
    els.clear.addEventListener("click", clearChat);
    els.messages.addEventListener("click", (event) => { const button = event.target.closest("[data-cite]"); if (!button) return; const card = button.closest(".message--assistant")?.querySelector(`.source-card[data-source="${button.dataset.cite}"]`); if (!card) return; card.open = true; card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash"); card.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "nearest" }); setTimeout(() => card.classList.remove("flash"), 1400); });
    els.docsToggle.addEventListener("click", openSidebar); els.sidebarOverlay.addEventListener("click", closeSidebar);
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeSidebar(); });
  }

  async function init() {
    bindEvents(); autoResize(); updateSendState();
    try {
      const response = await fetch("data/knowledge.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`knowledge.json ${response.status}`);
      const knowledge = await response.json();
      state.documents = Array.isArray(knowledge.documents) ? knowledge.documents : [];
      state.chunks = Array.isArray(knowledge.chunks) ? knowledge.chunks : [];
      state.localIndex = buildLocalIndex(state.chunks);
      renderDocuments();
    } catch (error) { console.error("DocPilot knowledge load failed:", error); els.docList.innerHTML = '<div style="padding:12px 8px;color:#b4adcc;font-size:.68rem">Не удалось загрузить список документов.</div>'; }
    try {
      const response = await fetch("/api/status", { cache: "no-store", headers: { Accept: "application/json" } });
      const type = response.headers.get("content-type") || "";
      if (response.ok && type.includes("application/json")) {
        const status = await response.json(); if (status && status.mode === "llm") { state.backend = true; state.status = status; renderStatus(status); return; }
        if (status && status.mode === "extractive") { state.backend = true; state.status = status; renderStatus(status); return; }
      }
    } catch { /* статичный хостинг: /api/status отсутствует — это нормально */ }
    state.backend = false; renderStatus({ mode: "offline" });
  }
  init();
})();
