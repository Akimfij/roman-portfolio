/* LeadDesk — работающее демо мини-CRM. Без внешних зависимостей. */
(() => {
  "use strict";

  const STORAGE_KEY = "leaddesk.v1.leads";
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const STATUS_ORDER = ["new", "work", "waiting", "won", "lost"];
  const STATUSES = {
    new: { label: "Новая", color: "#b94722", bg: "#ffe5d9", solid: "#ee6a3d" },
    work: { label: "В работе", color: "#2848b7", bg: "#e4ebff", solid: "#4162e0" },
    waiting: { label: "Ждёт ответа", color: "#875d08", bg: "#fff0c3", solid: "#d9a326" },
    won: { label: "Успешно", color: "#176743", bg: "#dbf3e5", solid: "#2a9969" },
    lost: { label: "Отказ", color: "#606b63", bg: "#e8ece5", solid: "#9ba69c" }
  };
  const SOURCES = {
    telegram: { label: "Telegram", color: "#2b9dcc" },
    site: { label: "Сайт", color: "#ff6a3d" },
    avito: { label: "Авито", color: "#3c9a62" },
    referral: { label: "Рекомендация", color: "#9b6ee8" },
    other: { label: "Другое", color: "#9aa49c" }
  };
  const VIEW_TITLES = { overview: "Обзор", leads: "Заявки", board: "Канбан" };
  const AVATAR_TONES = ["orange", "lime", "blue", "yellow", "pink", "mint"];

  /* ---------- Utilities ---------- */
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const DAY = 24 * 60 * 60 * 1000;
  const startOfDay = (input = new Date()) => { const d = new Date(input); d.setHours(0, 0, 0, 0); return d; };
  const dateKey = (input) => { const d = new Date(input); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const hoursAgo = (hours, base = Date.now()) => new Date(base - hours * 3600 * 1000).toISOString();
  const dayOffset = (days, base = new Date()) => { const d = startOfDay(base); d.setDate(d.getDate() + days); return dateKey(d); };
  const makeId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `lead-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const moneyFormatter = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
  const fmtMoney = (value) => value === "" || value == null || Number.isNaN(Number(value)) ? "—" : `${moneyFormatter.format(Number(value))} ₽`;
  const fmtNumber = (value) => moneyFormatter.format(Number(value || 0));
  const plural = (n, one, few, many) => { const n10 = n % 10, n100 = n % 100; return n10 === 1 && n100 !== 11 ? one : n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14) ? few : many; };
  const avatarTone = (id) => { let hash = 0; for (const ch of String(id)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0; return AVATAR_TONES[hash % AVATAR_TONES.length]; };
  const initials = (name) => String(name || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join("") || "?";

  function fmtShortDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / DAY);
    if (diff === 0) return "Сегодня";
    if (diff === 1) return "Вчера";
    return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "");
  }
  function fmtDateTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / DAY);
    const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    if (diff === 0) return `Сегодня, ${time}`;
    if (diff === 1) return `Вчера, ${time}`;
    return `${d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "")}, ${time}`;
  }

  /* ---------- Seed demo data ---------- */
  function seedLeads(base = Date.now()) {
    const now = new Date(base);
    const lead = (n, name, contact, service, source, budget, status, hours, next, notes) => ({
      id: `seed-${n}`,
      name, contact, service, source, budget, status,
      createdAt: hoursAgo(hours, base),
      nextContact: next == null ? "" : dayOffset(next, now),
      notes: (notes || []).map((text, index) => ({ id: `seed-${n}-note-${index + 1}`, text, createdAt: hoursAgo(Math.max(0.2, hours - 1 - index * 0.4), base) }))
    });
    return [
      lead(1, "Анна Смирнова", "@anna_s", "Лендинг для студии маникюра", "telegram", 25000, "new", 3, 0, [
        "Написала в Telegram: нужен одностраничник с записью и портфолио работ.",
        "Отправил три вопроса по структуре и примерам. Жду ответ."
      ]),
      lead(2, "Михаил Орлов", "+7 999 214-18-64", "Telegram-бот для записи в барбершоп", "site", 32000, "work", 26, 1, [
        "Созвонились, обсудили услуги, мастеров и правила отмены записи.",
        "Подготовил структуру бота. В пятницу покажу прототип меню."
      ]),
      lead(3, "Елена Ковалёва", "@elena_kov", "Парсер поставщиков в Excel", "avito", 18000, "new", 5, 0, [
        "Хочет раз в день получать прайс поставщиков в Excel и уведомление о снижении цен."
      ]),
      lead(4, "Игорь Волков", "igor.volkov@mail.ru", "AI-ассистент по договорам", "referral", 45000, "waiting", 49, -1, [
        "Провели встречу. Отправил смету на два этапа: прототип и запуск.",
        "Уточняет, можно ли держать документы внутри его контура. Подтвердил: да, локальная модель."
      ]),
      lead(5, "Ольга Петрова", "@olga_psy", "Сайт-визитка для психолога", "telegram", 14000, "work", 50, 2, [
        "Согласовали тексты и спокойную палитру. Нужны страницы «Обо мне», «Услуги», «Контакты»."
      ]),
      lead(6, "Дмитрий Соколов", "+7 921 555-09-12", "Мини-CRM для отдела продаж", "site", 60000, "won", 77, null, [
        "Согласовали запуск и подписали акт.",
        "Передал исходники и инструкцию, договорились о поддержке в течение месяца."
      ]),
      lead(7, "Мария Лебедева", "@maria_course", "Лендинг для онлайн-курса", "avito", 22000, "waiting", 30, 1, [
        "Отправила материалы курса. Подготовил структуру и жду обратную связь по первому экрану."
      ]),
      lead(8, "Алексей Кузнецов", "@alex_kuz", "Парсер конкурентов + Telegram-отчёт", "telegram", 20000, "won", 95, null, [
        "Собрал и передал готовый парсер. Клиент доволен, попросил настроить второй регион."
      ]),
      lead(9, "Татьяна Морозова", "+7 985 101-33-45", "Telegram-бот с каталогом товаров", "referral", 28000, "work", 70, 3, [
        "Уточнили список товаров и способ доставки. Собираю каталог и корзину."
      ]),
      lead(10, "Сергей Попов", "s.popov@example.ru", "Доработка существующего сайта", "site", 8000, "lost", 118, null, [
        "После брифа клиент решил отложить задачу до следующего квартала. Вернуться к диалогу в январе."
      ]),
      lead(11, "Наталья Васильева", "@natalia_clinic", "Лендинг для клиники", "avito", 30000, "new", 2, 0, [
        "Нужен сайт с записью к специалистам. Уточняю, есть ли готовые тексты и фотографии."
      ]),
      lead(12, "Павел Никитин", "+7 903 781-22-30", "Автоматизация отчётов из Google Sheets", "telegram", 16000, "lost", 141, null, [
        "Клиент выбрал другое решение из-за необходимости встроить его в свою учётную систему."
      ])
    ];
  }

  function loadLeads() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.every((item) => item && typeof item.id === "string" && typeof item.name === "string" && STATUSES[item.status])) return parsed.map((item) => ({ ...item, notes: Array.isArray(item.notes) ? item.notes : [] }));
      }
    } catch (error) { console.warn("LeadDesk: не удалось прочитать localStorage", error); }
    const seeded = seedLeads();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded)); } catch { /* private mode etc. */ }
    return seeded;
  }

  /* ---------- State ---------- */
  const state = { leads: loadLeads(), view: "overview", filter: "all", search: "", editingId: null, lastFocus: null };
  let toastTimer = null;

  const els = {
    search: $("#searchInput"), filterTabs: $("#filterTabs"), recentBody: $("#recentBody"), leadsBody: $("#leadsBody"),
    leadsEmpty: $("#leadsEmpty"), leadsSummary: $("#leadsSummary"), filteredCount: $("#filteredCount"), totalCount: $("#totalCount"),
    board: $("#board"), activityChart: $("#activityChart"), pipelineList: $("#pipelineList"), pageTitle: $("#pageTitle"),
    statistics: { new: $("#statNew"), active: $("#statActive"), won: $("#statWon"), conversion: $("#statConversion") },
    statHints: { new: $("#statNewHint"), active: $("#statActiveHint"), won: $("#statWonHint"), conversion: $("#statConversionHint") },
    drawer: $("#leadDrawer"), backdrop: $("#drawerBackdrop"), form: $("#leadForm"), formError: $("#formError"),
    fields: { id: $("#leadId"), name: $("#fieldName"), contact: $("#fieldContact"), budget: $("#fieldBudget"), service: $("#fieldService"), source: $("#fieldSource"), status: $("#fieldStatus"), next: $("#fieldNext") },
    drawerTitle: $("#drawerTitle"), drawerEyebrow: $("#drawerEyebrow"), deleteBtn: $("#deleteLeadBtn"), saveBtn: $("#saveLeadBtn"),
    notesSection: $("#notesSection"), notesList: $("#notesList"), notesCount: $("#notesCount"), noteInput: $("#noteInput"), addNoteBtn: $("#addNoteBtn"),
    sidebar: $("#sidebar"), overlay: $("[data-sidebar-overlay]"), openSidebar: $("[data-sidebar-open]"), closeSidebar: $("[data-sidebar-close]"),
    toast: $("#toast")
  };

  function saveLeads() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.leads)); }
    catch { showToast("Не удалось сохранить данные в браузере"); }
  }
  function showToast(message) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2900);
  }
  function statusInfo(key) { return STATUSES[key] || STATUSES.new; }
  function sourceInfo(key) { return SOURCES[key] || SOURCES.other; }
  function matchesSearch(lead) {
    const query = state.search.trim().toLowerCase();
    if (!query) return true;
    const haystack = [lead.name, lead.contact, lead.service, sourceInfo(lead.source).label, statusInfo(lead.status).label, ...(lead.notes || []).map((note) => note.text)].join(" ").toLowerCase();
    return query.split(/\s+/).every((part) => haystack.includes(part));
  }
  function byNewest(a, b) { return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); }
  function counts() {
    const result = Object.fromEntries(STATUS_ORDER.map((status) => [status, 0]));
    state.leads.forEach((lead) => { if (result[lead.status] != null) result[lead.status] += 1; });
    return result;
  }
  function sumFor(status) { return state.leads.filter((lead) => lead.status === status).reduce((sum, lead) => sum + (Number(lead.budget) || 0), 0); }

  /* ---------- Render: overview ---------- */
  function renderWelcome() {
    const now = new Date();
    const date = now.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
    $("#todayLabel").textContent = date.charAt(0).toUpperCase() + date.slice(1);
    const hour = now.getHours();
    const greeting = hour < 5 ? "Доброй ночи" : hour < 12 ? "Доброе утро" : hour < 18 ? "Добрый день" : "Добрый вечер";
    $("#overviewGreeting").innerHTML = `${greeting}, Демьян <span aria-hidden="true">👋</span>`;
  }

  function renderStats() {
    const c = counts();
    const active = c.work + c.waiting;
    const wonSum = sumFor("won");
    const closed = c.won + c.lost;
    const conversion = closed ? Math.round((c.won / closed) * 100) : 0;
    els.statistics.new.textContent = fmtNumber(c.new);
    els.statistics.active.textContent = fmtNumber(active);
    els.statistics.won.textContent = fmtNumber(c.won);
    els.statistics.conversion.textContent = `${conversion}%`;
    els.statHints.new.textContent = c.new ? "Ждут первого ответа" : "Новых пока нет";
    els.statHints.active.textContent = `${c.work} в работе · ${c.waiting} ${plural(c.waiting, "ждёт", "ждут", "ждут")} ответа`;
    els.statHints.won.textContent = `Сумма — ${fmtMoney(wonSum)}`;
    els.statHints.conversion.textContent = `${c.won} из ${closed} ${plural(closed, "закрытой", "закрытых", "закрытых")}`;
    $("#navLeadsCount").textContent = state.leads.length;
  }

  function renderChart() {
    const today = startOfDay(new Date());
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(today); d.setDate(d.getDate() - offset);
      const key = dateKey(d);
      const count = state.leads.filter((lead) => dateKey(lead.createdAt) === key).length;
      const label = d.toLocaleDateString("ru-RU", { weekday: "short" }).replace(".", "");
      days.push({ key, count, label, isToday: offset === 0 });
    }
    const max = Math.max(1, ...days.map((day) => day.count));
    els.activityChart.innerHTML = days.map((day) => {
      const height = Math.max(6, Math.round((day.count / max) * 67));
      return `<div class="chart__col${day.isToday ? " is-today" : ""}" title="${esc(day.label)}: ${day.count}">
        <span class="chart__value">${day.count}</span>
        <div class="chart__bar" style="--h:${height}"></div>
        <span class="chart__label">${esc(day.label)}</span>
      </div>`;
    }).join("");
    els.activityChart.setAttribute("aria-label", `Заявки за последние 7 дней: ${days.map((day) => `${day.label} — ${day.count}`).join(", ")}`);
  }

  function renderPipeline() {
    const c = counts();
    const max = Math.max(1, ...Object.values(c));
    els.pipelineList.innerHTML = STATUS_ORDER.map((key) => {
      const info = statusInfo(key);
      return `<div class="pipeline-row" style="--status-color:${info.solid}">
        <div class="pipeline-row__top"><span class="pipeline-row__dot"></span><span class="pipeline-row__name">${info.label}</span><span class="pipeline-row__count">${c[key]} ${plural(c[key], "заявка", "заявки", "заявок")}</span></div>
        <div class="pipeline-row__track"><div class="pipeline-row__fill" style="--w:${Math.round((c[key] / max) * 100)}"></div></div>
      </div>`;
    }).join("");
  }

  function statusBadge(status) {
    const info = statusInfo(status);
    return `<span class="status-badge" style="--status-color:${info.color};--status-bg:${info.bg}">${info.label}</span>`;
  }
  function sourceCell(key) {
    const info = sourceInfo(key);
    return `<span class="source" style="--source-color:${info.color}"><i></i>${info.label}</span>`;
  }
  function clientCell(lead) {
    return `<div class="client"><span class="avatar avatar--${avatarTone(lead.id)}" aria-hidden="true">${esc(initials(lead.name))}</span><span class="client__text"><span class="client__name">${esc(lead.name)}</span><span class="client__contact">${esc(lead.contact)}</span></span></div>`;
  }
  function rowHtml(lead, withAction = false) {
    return `<tr data-lead-id="${esc(lead.id)}" tabindex="0" aria-label="Открыть заявку: ${esc(lead.name)}">
      <td>${clientCell(lead)}</td>
      <td><div class="service-cell">${esc(lead.service || "Запрос не указан")}</div></td>
      <td>${sourceCell(lead.source)}</td>
      <td><span class="money">${fmtMoney(lead.budget)}</span></td>
      <td>${statusBadge(lead.status)}</td>
      <td><span class="date-cell">${fmtShortDate(lead.createdAt)}</span></td>
      ${withAction ? '<td><button class="row-action" type="button" aria-label="Открыть карточку" tabindex="-1">↗</button></td>' : ""}
    </tr>`;
  }

  function renderRecent() {
    const recent = [...state.leads].sort(byNewest).slice(0, 5);
    els.recentBody.innerHTML = recent.map((lead) => rowHtml(lead, false)).join("");
  }

  /* ---------- Render: leads ---------- */
  function renderFilterTabs() {
    const c = counts();
    const all = state.leads.length;
    const items = [{ key: "all", label: "Все", count: all }, ...STATUS_ORDER.map((key) => ({ key, label: STATUSES[key].label, count: c[key] }))];
    els.filterTabs.innerHTML = items.map((item) => `<button class="filter-tab${state.filter === item.key ? " is-active" : ""}" type="button" data-filter="${item.key}" aria-pressed="${state.filter === item.key}">${item.label} <small>${item.count}</small></button>`).join("");
  }

  function filteredLeads() {
    return state.leads.filter((lead) => (state.filter === "all" || lead.status === state.filter) && matchesSearch(lead)).sort(byNewest);
  }

  function renderLeads() {
    renderFilterTabs();
    const list = filteredLeads();
    els.leadsBody.innerHTML = list.map((lead) => rowHtml(lead, true)).join("");
    const table = $(".leads-table--full", $('[data-view-panel="leads"]'));
    table.hidden = list.length === 0;
    els.leadsEmpty.hidden = list.length !== 0;
    els.leadsSummary.textContent = `${state.leads.length} ${plural(state.leads.length, "заявка", "заявки", "заявок")} в демо-базе · изменения сохраняются автоматически`;
    els.filteredCount.textContent = list.length;
    els.totalCount.textContent = state.leads.length;
  }

  /* ---------- Render: board ---------- */
  function boardCardHtml(lead) {
    const info = sourceInfo(lead.source);
    const dueToday = lead.nextContact && lead.nextContact <= dateKey(new Date()) && !["won", "lost"].includes(lead.status);
    return `<article class="board-card" draggable="true" data-lead-id="${esc(lead.id)}" tabindex="0" aria-label="Заявка ${esc(lead.name)}, ${statusInfo(lead.status).label}. Открыть карточку.">
      <div class="board-card__top"><span class="avatar avatar--${avatarTone(lead.id)}" aria-hidden="true">${esc(initials(lead.name))}</span><span class="board-card__name">${esc(lead.name)}</span></div>
      <p class="board-card__service">${esc(lead.service || "Запрос не указан")}</p>
      <div class="board-card__money">${fmtMoney(lead.budget)}</div>
      ${dueToday ? '<div class="board-card__next">● связаться сегодня</div>' : ""}
      <div class="board-card__foot"><span class="source" style="--source-color:${info.color}"><i></i>${info.label}</span><span class="date-cell">${fmtShortDate(lead.createdAt)}</span></div>
    </article>`;
  }

  function renderBoard() {
    const queryLeads = state.leads.filter((lead) => matchesSearch(lead));
    els.board.innerHTML = STATUS_ORDER.map((status) => {
      const info = statusInfo(status);
      const items = queryLeads.filter((lead) => lead.status === status).sort(byNewest);
      const total = items.reduce((sum, lead) => sum + (Number(lead.budget) || 0), 0);
      return `<section class="board-column" data-status="${status}" style="--status-color:${info.solid}" aria-label="${info.label}: ${items.length}">
        <header class="board-column__head"><span class="board-column__dot"></span><span class="board-column__title">${info.label}</span><span class="board-column__count">${items.length}</span></header>
        <div class="board-column__sum">${fmtMoney(total)}</div>
        <div class="board-column__cards">${items.length ? items.map(boardCardHtml).join("") : '<div class="board-empty">Перетащите сюда карточку или добавьте новую заявку</div>'}</div>
      </section>`;
    }).join("");
  }

  function renderAll() {
    renderWelcome();
    renderStats();
    renderChart();
    renderPipeline();
    renderRecent();
    renderLeads();
    renderBoard();
  }

  /* ---------- View switching ---------- */
  function showView(name) {
    if (!VIEW_TITLES[name]) return;
    state.view = name;
    $$("[data-view-panel]").forEach((panel) => { panel.hidden = panel.dataset.viewPanel !== name; });
    $$(".side-link[data-view]").forEach((button) => {
      const active = button.dataset.view === name;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
    });
    els.pageTitle.textContent = VIEW_TITLES[name];
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  function navigate(name) {
    state.search = "";
    els.search.value = "";
    showView(name);
    if (name === "leads") renderLeads(); else if (name === "board") renderBoard(); else renderAll();
    closeSidebar();
  }

  /* ---------- Drawer ---------- */
  function buildSelects() {
    els.fields.status.innerHTML = STATUS_ORDER.map((key) => `<option value="${key}">${STATUSES[key].label}</option>`).join("");
    els.fields.source.innerHTML = Object.entries(SOURCES).map(([key, info]) => `<option value="${key}">${info.label}</option>`).join("");
  }

  function renderNotes(lead) {
    const notes = [...(lead.notes || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    els.notesCount.textContent = notes.length;
    els.notesList.innerHTML = notes.length ? notes.map((note) => `<div class="note-item"><time datetime="${esc(note.createdAt)}">${fmtDateTime(note.createdAt)}</time>${esc(note.text)}</div>`).join("") : '<p class="notes__empty">Заметок пока нет. Добавьте итог звонка или следующий шаг — они сохранятся вместе с заявкой.</p>';
  }

  function openDrawer(id = null) {
    state.lastFocus = document.activeElement;
    const lead = id ? state.leads.find((item) => item.id === id) : null;
    if (id && !lead) { showToast("Заявка не найдена"); return; }
    state.editingId = lead ? lead.id : null;
    buildSelects();
    els.form.reset();
    setInvalid(false);
    els.formError.hidden = true;
    els.fields.id.value = lead ? lead.id : "";
    els.fields.name.value = lead ? lead.name : "";
    els.fields.contact.value = lead ? lead.contact : "";
    els.fields.budget.value = lead ? lead.budget : "";
    els.fields.service.value = lead ? lead.service : "";
    els.fields.source.value = lead ? lead.source : "telegram";
    els.fields.status.value = lead ? lead.status : "new";
    els.fields.next.value = lead ? lead.nextContact || "" : dayOffset(0);
    els.drawerTitle.textContent = lead ? lead.name : "Новая заявка";
    els.drawerEyebrow.textContent = lead ? "Карточка заявки" : "Добавляем в воронку";
    els.deleteBtn.hidden = !lead;
    els.notesSection.hidden = !lead;
    els.saveBtn.textContent = lead ? "Сохранить изменения" : "Добавить заявку";
    if (lead) renderNotes(lead);
    els.noteInput.value = "";
    els.drawer.hidden = false;
    els.backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(() => els.fields.name.focus(), 40);
  }

  function closeDrawer() {
    if (els.drawer.hidden) return;
    els.drawer.hidden = true;
    els.backdrop.hidden = true;
    state.editingId = null;
    document.body.style.overflow = "";
    setInvalid(false);
    if (state.lastFocus && typeof state.lastFocus.focus === "function" && document.contains(state.lastFocus)) state.lastFocus.focus();
  }

  function setInvalid(flag) {
    for (const field of [els.fields.name, els.fields.contact]) field.setAttribute("aria-invalid", flag ? "true" : "false");
  }
  function showFormError(message) { els.formError.textContent = message; els.formError.hidden = false; }

  function saveForm(event) {
    event.preventDefault();
    const name = els.fields.name.value.trim();
    const contact = els.fields.contact.value.trim();
    if (!name || !contact) {
      setInvalid(true);
      showFormError("Заполните имя клиента и контакт — хотя бы один способ связи.");
      (!name ? els.fields.name : els.fields.contact).focus();
      return;
    }
    let budget = Math.max(0, Number(String(els.fields.budget.value).replace(",", ".")) || 0);
    const data = {
      name, contact,
      budget,
      service: els.fields.service.value.trim() || "Запрос не указан",
      source: SOURCES[els.fields.source.value] ? els.fields.source.value : "other",
      status: STATUSES[els.fields.status.value] ? els.fields.status.value : "new",
      nextContact: els.fields.next.value || ""
    };
    if (state.editingId) {
      const lead = state.leads.find((item) => item.id === state.editingId);
      if (!lead) { showToast("Заявка не найдена"); closeDrawer(); return; }
      Object.assign(lead, data, { updatedAt: new Date().toISOString() });
      saveLeads(); renderAll(); closeDrawer(); showToast(`Заявка «${lead.name}» обновлена`);
    } else {
      const newLead = { id: makeId(), ...data, createdAt: new Date().toISOString(), notes: [] };
      state.leads.push(newLead);
      saveLeads(); renderAll(); closeDrawer(); showToast(`Новая заявка «${newLead.name}» добавлена`);
    }
  }

  function deleteCurrentLead() {
    const lead = state.leads.find((item) => item.id === state.editingId);
    if (!lead) return;
    if (!window.confirm(`Удалить заявку «${lead.name}»? Это действие нельзя отменить.`)) return;
    state.leads = state.leads.filter((item) => item.id !== lead.id);
    saveLeads(); renderAll(); closeDrawer(); showToast("Заявка удалена");
  }

  function addNote() {
    const lead = state.leads.find((item) => item.id === state.editingId);
    if (!lead) return;
    const text = els.noteInput.value.trim();
    if (!text) { els.noteInput.focus(); showToast("Напишите текст заметки"); return; }
    lead.notes = lead.notes || [];
    lead.notes.push({ id: makeId(), text, createdAt: new Date().toISOString() });
    lead.updatedAt = new Date().toISOString();
    saveLeads(); renderAll(); renderNotes(lead); els.noteInput.value = ""; showToast("Заметка добавлена");
  }

  function changeStatus(id, status) {
    const lead = state.leads.find((item) => item.id === id);
    if (!lead || !STATUSES[status] || lead.status === status) return;
    lead.status = status;
    lead.updatedAt = new Date().toISOString();
    saveLeads(); renderAll(); showToast(`${lead.name}: статус «${STATUSES[status].label}»`);
  }

  /* ---------- Export ---------- */
  function csvCell(value) { return `"${String(value ?? "").replace(/"/g, '""')}"`; }
  function exportCsv() {
    const headers = ["Имя", "Контакт", "Услуга", "Источник", "Бюджет, ₽", "Статус", "Создана", "Следующий контакт", "Заметки"];
    const rows = [...state.leads].sort(byNewest).map((lead) => [
      lead.name, lead.contact, lead.service, sourceInfo(lead.source).label, lead.budget, statusInfo(lead.status).label,
      fmtDateTime(lead.createdAt), lead.nextContact || "", (lead.notes || []).map((note) => `${fmtDateTime(note.createdAt)} — ${note.text}`).join("\n")
    ]);
    const csv = "\uFEFF" + [headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `leaddesk-zayavki-${dateKey(new Date())}.csv`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Экспортировано заявок: ${state.leads.length}`);
  }

  function resetDemo() {
    if (!window.confirm("Сбросить демо-данные? Все добавленные и изменённые заявки будут заменены исходным примером.")) return;
    state.leads = seedLeads();
    state.filter = "all"; state.search = "";
    els.search.value = "";
    saveLeads(); renderAll(); showToast("Демо-данные восстановлены");
  }

  /* ---------- Mobile sidebar ---------- */
  function openSidebar() {
    els.sidebar.classList.add("is-open");
    els.overlay.hidden = false;
    els.openSidebar.setAttribute("aria-expanded", "true");
  }
  function closeSidebar() {
    els.sidebar.classList.remove("is-open");
    els.overlay.hidden = true;
    els.openSidebar.setAttribute("aria-expanded", "false");
  }

  /* ---------- Events ---------- */
  function bindEvents() {
    $$(".side-link[data-view]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.view)));
    $$("[data-goto-view]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.gotoView)));
    $("#newLeadBtn").addEventListener("click", () => openDrawer());
    $("#newLeadBtnBoard").addEventListener("click", () => openDrawer());
    $("#exportBtn").addEventListener("click", exportCsv);
    $("#resetBtn").addEventListener("click", resetDemo);

    els.search.addEventListener("input", () => {
      state.search = els.search.value;
      if (state.view !== "leads") showView("leads");
      renderLeads();
      if (state.view === "board") renderBoard();
    });
    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); els.search.focus(); els.search.select(); }
      if (event.key === "Escape") {
        if (!els.drawer.hidden) closeDrawer();
        else if (els.sidebar.classList.contains("is-open")) closeSidebar();
      }
    });

    const handleRowClick = (event) => {
      if (event.target.closest("[data-filter], [data-goto-view]")) return;
      const row = event.target.closest("[data-lead-id]");
      if (row) openDrawer(row.dataset.leadId);
    };
    els.recentBody.addEventListener("click", handleRowClick);
    els.leadsBody.addEventListener("click", handleRowClick);
    for (const tbody of [els.recentBody, els.leadsBody]) {
      tbody.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") { const row = event.target.closest("[data-lead-id]"); if (row) { event.preventDefault(); openDrawer(row.dataset.leadId); } }
      });
    }

    els.filterTabs.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]"); if (!button) return;
      state.filter = button.dataset.filter; renderLeads();
    });
    $("#clearFiltersBtn").addEventListener("click", () => { state.filter = "all"; state.search = ""; els.search.value = ""; renderLeads(); });

    /* Kanban opening + drag & drop */
    els.board.addEventListener("click", (event) => { const card = event.target.closest(".board-card"); if (card) openDrawer(card.dataset.leadId); });
    els.board.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { const card = event.target.closest(".board-card"); if (card) { event.preventDefault(); openDrawer(card.dataset.leadId); } } });
    els.board.addEventListener("dragstart", (event) => {
      const card = event.target.closest(".board-card"); if (!card) return;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", card.dataset.leadId);
      requestAnimationFrame(() => card.classList.add("is-dragging"));
    });
    els.board.addEventListener("dragend", (event) => {
      event.target.closest?.(".board-card")?.classList.remove("is-dragging");
      $$(".board-column.is-dragover", els.board).forEach((col) => col.classList.remove("is-dragover"));
    });
    els.board.addEventListener("dragover", (event) => {
      const column = event.target.closest(".board-column"); if (!column) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      $$(".board-column.is-dragover", els.board).forEach((col) => { if (col !== column) col.classList.remove("is-dragover"); });
      column.classList.add("is-dragover");
    });
    els.board.addEventListener("dragleave", (event) => {
      const column = event.target.closest(".board-column"); if (!column) return;
      if (!event.relatedTarget || !column.contains(event.relatedTarget)) column.classList.remove("is-dragover");
    });
    els.board.addEventListener("drop", (event) => {
      const column = event.target.closest(".board-column"); if (!column) return;
      event.preventDefault();
      column.classList.remove("is-dragover");
      const id = event.dataTransfer.getData("text/plain");
      changeStatus(id, column.dataset.status);
    });

    /* Drawer */
    $("#drawerClose").addEventListener("click", closeDrawer);
    $("#cancelDrawerBtn").addEventListener("click", closeDrawer);
    els.backdrop.addEventListener("click", closeDrawer);
    els.form.addEventListener("submit", saveForm);
    els.deleteBtn.addEventListener("click", deleteCurrentLead);
    els.addNoteBtn.addEventListener("click", addNote);
    for (const field of [els.fields.name, els.fields.contact]) field.addEventListener("input", () => { setInvalid(false); els.formError.hidden = true; });

    /* Mobile sidebar */
    els.openSidebar.addEventListener("click", openSidebar);
    els.closeSidebar.addEventListener("click", closeSidebar);
    els.overlay.addEventListener("click", closeSidebar);
  }

  /* ---------- Init ---------- */
  buildSelects();
  renderAll();
  showView("overview");
  bindEvents();
})();
