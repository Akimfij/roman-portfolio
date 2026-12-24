/* VacancyRadar demo — читает реальный снимок data/vacancies.json, собранный radar.py. */
(() => {
  "use strict";
  const PAGE_SIZE = 10;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const numberFmt = new Intl.NumberFormat("ru-RU");
  const fmt = (value) => numberFmt.format(Number(value || 0));
  const plural = (n, one, few, many) => { const n10 = n % 10, n100 = n % 100; return n10 === 1 && n100 !== 11 ? one : n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14) ? few : many; };
  const SOURCE_COLORS = { trudvsem: "#ff6b3d", habr: "#759cff" };
  const SOURCE_LABELS = { trudvsem: "Работа России", habr: "Хабр Карьера" };
  const SKILL_COLORS = ["#ff6b3d", "#24ad93", "#648bf0", "#957ee0", "#d99a2d", "#ee8660", "#55a9cb", "#82aa46"];

  const state = { meta: {}, summary: {}, vacancies: [], digest: "", search: "", source: "all", sort: "new", remoteOnly: false, salaryOnly: false, limit: PAGE_SIZE, loaded: false };
  const els = {
    search: $("#searchInput"), source: $("#sourceFilter"), sort: $("#sortSelect"), remote: $("#remoteOnly"), salary: $("#salaryOnly"), reset: $("#resetFilters"),
    list: $("#vacancyList"), empty: $("#emptyState"), loadMoreWrap: $("#loadMoreWrap"), loadMore: $("#loadMoreBtn"), shown: $("#shownCount"), results: $("#resultsCount"),
    digest: $("#digestPreview"), copyDigest: $("#copyDigestBtn"), toast: $("#toast")
  };
  let toastTimer = null;

  function showToast(text) { clearTimeout(toastTimer); els.toast.textContent = text; els.toast.hidden = false; toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2800); }
  function safeUrl(value) { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : "#"; } catch { return "#"; } }
  function dayStart(input) { const d = new Date(input); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function formatShortDate(iso) {
    if (!iso) return "";
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    const diff = Math.round((dayStart(new Date()) - dayStart(d)) / 86400000);
    if (diff === 0) return "Сегодня";
    if (diff === 1) return "Вчера";
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).replace(".", "");
  }
  function snapshotDate(iso) { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" }); }
  function money(value) { return `${fmt(value)} ₽`; }
  function salaryText(vacancy) {
    const low = vacancy.salary_min, high = vacancy.salary_max;
    if (low != null && high != null) return low === high ? money(low) : `${fmt(low)} – ${fmt(high)} ₽`;
    if (low != null) return `от ${money(low)}`;
    if (high != null) return `до ${money(high)}`;
    return "не указана";
  }
  function salaryEstimate(vacancy) {
    const low = vacancy.salary_min, high = vacancy.salary_max;
    if (low != null && high != null) return Math.round((low + high) / 2);
    return low ?? high ?? null;
  }

  function renderMeta() {
    const meta = state.meta, summary = state.summary, counts = meta.counts || {};
    const dateText = snapshotDate(meta.generated_at);
    $("#snapshotDate").textContent = dateText;
    $("#footerDate").textContent = dateText;
    document.title = `VacancyRadar · ${summary.total} вакансий по запросу «${meta.query || ""}» · демо`;
    const total = summary.total || state.vacancies.length;
    const trud = counts.trudvsem || 0, habr = counts.habr || 0;
    ["#radarCount", "#kpiTotal"].forEach((id) => { $(id).textContent = fmt(total); });
    $("#heroTrudCount").textContent = fmt(trud); $("#heroHabrCount").textContent = fmt(habr);
    $("#kpiTotalHint").textContent = `${fmt(trud)} из «Работы России» + ${fmt(habr)} с Хабр Карьеры`;
    $("#kpiRemote").textContent = fmt(summary.remote);
    $("#kpiRemoteHint").textContent = `${summary.remote_share}% от всех вакансий среза`;
    $("#kpiMedian").textContent = summary.median_salary ? money(summary.median_salary) : "—";
    $("#kpiMedianHint").textContent = summary.median_salary ? `По ${fmt(summary.with_salary)} ${plural(summary.with_salary, "вакансии", "вакансиям", "вакансиям")}, где указана сумма` : "Зарплаты не указаны";
    const skills = summary.top_skills || [];
    if (skills.length) {
      $("#kpiSkill").textContent = skills[0].name;
      const second = skills[1];
      $("#kpiSkillHint").textContent = `${fmt(skills[0].count)} ${plural(skills[0].count, "упоминание", "упоминания", "упоминаний")}` + (second ? ` · дальше ${second.name} (${fmt(second.count)})` : "");
    } else { $("#kpiSkill").textContent = "—"; $("#kpiSkillHint").textContent = "Навыки не распознаны"; }
  }

  function renderSkills() {
    const skills = (state.summary.top_skills || []).slice(0, 8);
    const max = Math.max(1, ...skills.map((item) => item.count));
    $("#skillList").innerHTML = skills.map((item, index) => `
      <div class="skill-row">
        <span class="skill-row__rank">${String(index + 1).padStart(2, "0")}</span>
        <span class="skill-row__name" title="${esc(item.name)}">${esc(item.name)}</span>
        <div class="skill-row__track" role="img" aria-label="${esc(item.name)}: ${item.count} упоминаний"><div class="skill-row__fill" style="--w:${Math.round((item.count / max) * 100)};--bar:${SKILL_COLORS[index % SKILL_COLORS.length]}"></div></div>
        <span class="skill-row__count">${fmt(item.count)}</span>
      </div>`).join("");
  }

  function renderSources() {
    const counts = state.meta.counts || {};
    const total = state.summary.total || 1;
    $("#sourceStack").innerHTML = ["trudvsem", "habr"].map((key) => {
      const count = counts[key] || 0, pct = Math.round((count / total) * 100);
      return `<div class="source-row" style="--src:${SOURCE_COLORS[key]};--w:${pct}">
        <div class="source-row__top"><span class="source-row__dot"></span><span class="source-row__name">${SOURCE_LABELS[key]}</span><span class="source-row__pct">${pct}%</span><span class="source-row__count">${fmt(count)}</span></div>
        <div class="source-row__track"><div class="source-row__fill"></div></div>
      </div>`;
    }).join("");
  }

  function renderDigest() {
    const text = state.digest.trim();
    els.digest.textContent = text || "Дайджест пока не сформирован.";
  }

  function matchesSearch(vacancy) {
    const query = state.search.trim().toLowerCase();
    if (!query) return true;
    const haystack = [vacancy.title, vacancy.employer, vacancy.region, vacancy.source_label, vacancy.level, ...(vacancy.skills || [])].join(" ").toLowerCase();
    return query.split(/\s+/).every((part) => haystack.includes(part));
  }
  function filteredVacancies() {
    const result = state.vacancies.filter((vacancy) => {
      if (state.source !== "all" && vacancy.source !== state.source) return false;
      if (state.remoteOnly && !vacancy.remote) return false;
      if (state.salaryOnly && vacancy.salary_min == null && vacancy.salary_max == null) return false;
      return matchesSearch(vacancy);
    });
    if (state.sort === "salary") {
      result.sort((a, b) => (salaryEstimate(b) ?? -1) - (salaryEstimate(a) ?? -1) || String(b.published_at).localeCompare(String(a.published_at)));
    } else {
      result.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)) || String(a.title).localeCompare(String(b.title), "ru"));
    }
    return result;
  }
  function hasActiveFilters() { return Boolean(state.search.trim() || state.source !== "all" || state.remoteOnly || state.salaryOnly || state.sort !== "new"); }

  function vacancyHtml(vacancy) {
    const sourceClass = vacancy.source === "trudvsem" ? "trudvsem" : "habr";
    const knownSalary = vacancy.salary_min != null || vacancy.salary_max != null;
    const skills = (vacancy.skills || []).slice(0, 8).map((skill) => `<span class="skill-chip">${esc(skill)}</span>`).join("");
    const metaParts = [`<span>${esc(vacancy.employer || "Работодатель не указан")}</span>`, `<span>${esc(vacancy.region || "Регион не указан")}</span>`];
    if (vacancy.schedule && vacancy.schedule !== "Не указан") metaParts.push(`<span>${esc(vacancy.schedule)}</span>`);
    if (vacancy.level) metaParts.push(`<span>${esc(vacancy.level)}</span>`);
    return `<article class="vacancy-item" data-source="${esc(vacancy.source)}">
      <div class="vacancy-item__main">
        <div class="vacancy-item__eyebrow">
          <span class="source-pill source-pill--${sourceClass}">${esc(vacancy.source_label || SOURCE_LABELS[sourceClass])}</span>
          ${vacancy.remote ? '<span class="remote-pill">удалённо</span>' : ""}
          <span class="vacancy-date">${esc(formatShortDate(vacancy.published_at))}</span>
        </div>
        <h3><a href="${esc(safeUrl(vacancy.url))}" target="_blank" rel="noopener noreferrer">${esc(vacancy.title)} <span aria-hidden="true">↗</span></a></h3>
        <div class="vacancy-meta">${metaParts.join("")}</div>
        ${skills ? `<div class="vacancy-skills">${skills}</div>` : ""}
      </div>
      <div class="vacancy-salary${knownSalary ? "" : " vacancy-salary--unknown"}"><strong>${esc(knownSalary ? salaryText(vacancy) : "не указана")}</strong><small>${knownSalary ? "по тексту вакансии" : "работодатель не указал"}</small></div>
    </article>`;
  }

  function renderVacancies() {
    if (!state.loaded) return;
    const list = filteredVacancies();
    const visible = list.slice(0, state.limit);
    els.list.innerHTML = visible.map(vacancyHtml).join("");
    els.list.hidden = visible.length === 0;
    els.empty.hidden = list.length !== 0;
    els.loadMoreWrap.hidden = list.length <= state.limit;
    const totalWord = plural(list.length, "вакансия", "вакансии", "вакансий");
    els.results.textContent = list.length ? `Показано ${fmt(visible.length)} из ${fmt(list.length)} ${totalWord}` : "По вашему запросу ничего не найдено";
    els.shown.textContent = `Показано ${fmt(visible.length)} из ${fmt(list.length)} · всего в срезе ${fmt(state.vacancies.length)}`;
    els.reset.hidden = !hasActiveFilters();
  }

  function resetFilters() {
    state.search = ""; state.source = "all"; state.sort = "new"; state.remoteOnly = false; state.salaryOnly = false; state.limit = PAGE_SIZE;
    els.search.value = ""; els.source.value = "all"; els.sort.value = "new"; els.remote.checked = false; els.salary.checked = false;
    renderVacancies();
  }

  async function copyDigest() {
    const text = state.digest.trim();
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); showToast("Текст дайджеста скопирован"); return; }
      throw new Error("Clipboard API unavailable");
    } catch {
      try {
        const area = document.createElement("textarea"); area.value = text; area.style.position = "fixed"; area.style.opacity = "0"; document.body.appendChild(area); area.select(); const ok = document.execCommand("copy"); area.remove();
        showToast(ok ? "Текст дайджеста скопирован" : "Не удалось скопировать — выделите текст вручную");
      } catch { showToast("Не удалось скопировать — выделите текст вручную"); }
    }
  }

  function bindEvents() {
    let searchTimer = null;
    els.search.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { state.search = els.search.value; state.limit = PAGE_SIZE; renderVacancies(); }, 90);
    });
    els.source.addEventListener("change", () => { state.source = els.source.value; state.limit = PAGE_SIZE; renderVacancies(); });
    els.sort.addEventListener("change", () => { state.sort = els.sort.value; state.limit = PAGE_SIZE; renderVacancies(); });
    els.remote.addEventListener("change", () => { state.remoteOnly = els.remote.checked; state.limit = PAGE_SIZE; renderVacancies(); });
    els.salary.addEventListener("change", () => { state.salaryOnly = els.salary.checked; state.limit = PAGE_SIZE; renderVacancies(); });
    els.reset.addEventListener("click", resetFilters);
    $("#emptyResetBtn").addEventListener("click", resetFilters);
    els.loadMore.addEventListener("click", () => { state.limit += PAGE_SIZE; renderVacancies(); });
    els.copyDigest.addEventListener("click", copyDigest);
    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); els.search.focus(); els.search.select(); }
    });
  }

  async function init() {
    try {
      const [dataResponse, digestResponse] = await Promise.all([fetch("data/vacancies.json", { cache: "no-store" }), fetch("data/digest.txt", { cache: "no-store" })]);
      if (!dataResponse.ok) throw new Error(`Не удалось загрузить данные (${dataResponse.status})`);
      if (!digestResponse.ok) throw new Error(`Не удалось загрузить дайджест (${digestResponse.status})`);
      const data = await dataResponse.json();
      state.meta = data.meta || {};
      state.vacancies = Array.isArray(data.vacancies) ? data.vacancies : [];
      state.summary = state.meta.summary || { total: state.vacancies.length, remote: 0, remote_share: 0, with_salary: 0, median_salary: null, top_skills: [] };
      state.digest = await digestResponse.text();
      state.loaded = true;
      renderMeta(); renderSkills(); renderSources(); renderDigest(); renderVacancies(); bindEvents();
    } catch (error) {
      console.error(error);
      els.digest.textContent = "Не удалось загрузить данные демо.";
      els.list.innerHTML = `<div style="padding:44px 24px;text-align:center;color:#65767a"><b style="font-family:var(--font-display);color:#15252c">Демо-данные не загрузились</b><p style="margin-top:8px;font-size:.78rem">Откройте страницу через локальный веб-сервер (не file://) или обновите её. Сырые файлы лежат в папке data.</p></div>`;
      showToast("Ошибка загрузки данных демо");
    }
  }

  init();
})();
