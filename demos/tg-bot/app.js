/* ZapisBot — интерактивный прототип сценария. Без зависимостей; демо-записи в localStorage. */
(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const STORAGE_KEY = "zapisbot.demo.bookings.v1";
  const SERVICES = {
    haircut: { title: "Мужская стрижка", price: 2500, duration: 60, emoji: "✂️" },
    combo: { title: "Стрижка + борода", price: 3800, duration: 90, emoji: "⭐" },
    beard: { title: "Оформление бороды", price: 1800, duration: 45, emoji: "🧔" },
    kids: { title: "Детская стрижка", price: 1500, duration: 45, emoji: "🙂" }
  };
  const SLOTS = ["10:00", "12:00", "14:30", "16:30", "18:00"];
  const DAY_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const SEED_BOOKINGS = () => [
    { id: 101, name: "Алексей Смирнов", phone: "+7 999 111-22-33", serviceId: "haircut", title: SERVICES.haircut.title, price: 2500, date: todayKey(), time: "10:00", seed: true },
    { id: 102, name: "Дмитрий Орлов", phone: "+7 999 444-55-66", serviceId: "combo", title: SERVICES.combo.title, price: 3800, date: todayKey(), time: "16:30", seed: true }
  ];
  const state = { step: "start", service: null, date: null, time: null, name: null, phone: null, bookings: loadBookings(), busy: false, lastAdded: null };
  const els = { chat: $("#chat"), form: $("#msgForm"), input: $("#msgInput"), send: $("#sendBtn"), adminList: $("#adminList"), adminTotal: $("#adminTotal"), adminRevenue: $("#adminRevenue"), toast: $("#toast") };
  let toastTimer = null;

  function esc(value) { return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])); }
  const pad = (n) => String(n).padStart(2, "0");
  const isoDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  function todayKey() { return isoDate(new Date()); }
  function dateFromIso(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); }
  function dateLabel(iso) {
    const d = dateFromIso(iso); const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return `Сегодня, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
    if (diff === 1) return `Завтра, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
    return `${DAY_SHORT[d.getDay()][0].toUpperCase() + DAY_SHORT[d.getDay()].slice(1)}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  }
  function buttonDate(iso) {
    const d = dateFromIso(iso); const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return `Сегодня · ${d.getDate()} дек`;
    if (diff === 1) return `Завтра · ${d.getDate()} дек`;
    return `${DAY_SHORT[d.getDay()][0].toUpperCase() + DAY_SHORT[d.getDay()].slice(1)} · ${d.getDate()} дек`;
  }
  function price(value) { return `${new Intl.NumberFormat("ru-RU").format(value).replace(/\s/g, " ")} ₽`; }
  function duration(min) { if (min < 60) return `${min} мин`; const h = Math.floor(min / 60), m = min % 60; return m ? `${h} ч ${m} мин` : `${h} ч`; }
  function slotDate(slot, day = new Date()) { const [h, m] = slot.split(":").map(Number); const d = new Date(day); d.setHours(h, m, 0, 0); return d; }
  function bookableDates() {
    const now = new Date(); const result = [];
    for (let offset = 0; offset <= 8; offset += 1) {
      const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset);
      if (d.getDay() === 0) continue;
      if (offset === 0 && !SLOTS.some((slot) => slotDate(slot, d) > now)) continue;
      result.push(isoDate(d));
      if (result.length >= 7) break;
    }
    return result;
  }
  function normalizeName(raw) { const name = String(raw || "").replace(/\s+/g, " ").trim().replace(/[.,!?:;]+$/g, ""); return name.length >= 2 && name.length <= 40 && /[A-Za-zА-Яа-яЁё]/.test(name) ? name : null; }
  function normalizePhone(raw) { let digits = String(raw || "").replace(/\D/g, ""); if (digits.length === 10) digits = "7" + digits; if (digits.length === 11 && digits.startsWith("8")) digits = "7" + digits.slice(1); if (digits.length !== 11 || !digits.startsWith("7")) return null; return `+7 ${digits.slice(1, 4)} ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`; }
  function loadBookings() {
    try { const raw = localStorage.getItem(STORAGE_KEY); const parsed = raw ? JSON.parse(raw) : []; return Array.isArray(parsed) ? parsed.filter((b) => b && typeof b.id === "number" && SERVICES[b.serviceId] && /^\d{4}-\d{2}-\d{2}$/.test(b.date) && SLOTS.includes(b.time)) : []; }
    catch { return []; }
  }
  function saveBookings() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.bookings)); } catch { /* приватный режим */ } }
  function showToast(text) { clearTimeout(toastTimer); els.toast.textContent = text; els.toast.hidden = false; toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200); }
  function allUpcoming() {
    const today = todayKey();
    return [...SEED_BOOKINGS(), ...state.bookings].filter((b) => b.date >= today).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }
  function bookedTimes(iso) { return new Set(allUpcoming().filter((b) => b.date === iso).map((b) => b.time)); }
  function isAvailable(iso, slot) { return !bookedTimes(iso).has(slot); }

  /* ----------------------- Admin panel ----------------------- */
  function renderAdmin() {
    const items = allUpcoming();
    els.adminTotal.textContent = items.length;
    els.adminRevenue.textContent = price(items.reduce((sum, b) => sum + b.price, 0));
    els.adminList.innerHTML = items.map((b) => {
      const d = dateFromIso(b.date); const today = new Date(); today.setHours(0,0,0,0);
      const diff = Math.round((d - today) / 86400000);
      const when = diff === 0 ? "сегодня" : diff === 1 ? "завтра" : `${d.getDate()} ${MONTHS_GEN[d.getMonth()].slice(0, 3)}`;
      const shortName = b.name.split(/\s+/).slice(0, 2).join(" ");
      return `<div class="admin-item${b.id === state.lastAdded ? " is-new" : ""}" data-booking-id="${b.id}">
        <div class="admin-item__when"><small>${esc(when)}</small><b>${esc(b.time)}</b></div>
        <div class="admin-item__who"><b>${esc(shortName)}</b><span>${esc(b.title)}</span></div>
        <span class="admin-item__price">${esc(price(b.price))}</span>
      </div>`;
    }).join("") || '<div class="admin-note"><span>∅</span><p>Записей пока нет. Оформите первую в чате слева — она появится здесь.</p></div>';
  }

  /* ----------------------- Chat UI ----------------------- */
  function clock() { return new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }); }
  function scrollChat() { requestAnimationFrame(() => { els.chat.scrollTop = els.chat.scrollHeight; }); }
  function addMessage(who, text) {
    const node = document.createElement("div"); node.className = `msg msg--${who}`; node.textContent = text;
    const time = document.createElement("time"); time.textContent = clock(); node.appendChild(time);
    els.chat.appendChild(node); scrollChat(); return node;
  }
  function addTyping() {
    const node = document.createElement("div"); node.className = "msg msg--bot msg--typing"; node.setAttribute("aria-label", "Бот печатает");
    node.innerHTML = '<span class="typing" aria-hidden="true"><i></i><i></i><i></i></span>'; els.chat.appendChild(node); scrollChat(); return node;
  }
  function addKeyboard(rows) {
    const wrap = document.createElement("div"); wrap.className = "keyboard";
    rows.forEach((row) => {
      const rowNode = document.createElement("div"); rowNode.className = "keyboard__row";
      row.forEach((button) => {
        const node = document.createElement("button"); node.type = "button"; node.className = `kb-btn${button.kind ? " kb-btn--" + button.kind : ""}`; node.textContent = button.label; node.dataset.action = button.action;
        rowNode.appendChild(node);
      });
      wrap.appendChild(rowNode);
    });
    els.chat.appendChild(wrap); scrollChat(); return wrap;
  }
  function clearKeyboards() { els.chat.querySelectorAll(".keyboard").forEach((kb) => { kb.querySelectorAll("button").forEach((button) => { button.disabled = true; }); }); }
  function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
  function setBusy(value) {
    state.busy = value;
    els.input.disabled = value;
    els.send.disabled = value || !els.input.value.trim();
    $("#phoneResetBtn").disabled = value; $("#resetDemoBtn").disabled = value;
    els.chat.querySelectorAll(".kb-btn").forEach((button) => { button.disabled = value; });
    if (!value) updateInputForStep();
  }
  function updateInputForStep() {
    const placeholders = { name: "Напишите ваше имя…", phone: "Телефон: +7 999 123-45-67", confirm: "Нажмите кнопку подтверждения ниже", done: "Можно написать /start" };
    els.input.placeholder = placeholders[state.step] || "Сообщение";
    els.send.disabled = state.busy || !els.input.value.trim();
  }
  async function botSay(text, keyboard = null, delay = 430) {
    setBusy(true);
    const typing = addTyping();
    await sleep(delay);
    typing.remove();
    addMessage("bot", text);
    if (keyboard) addKeyboard(keyboard);
    setBusy(false);
  }

  /* ----------------------- Keyboards ----------------------- */
  const serviceKeyboard = () => Object.entries(SERVICES).map(([id, s]) => [{ label: `${s.emoji} ${s.title} · ${price(s.price)}`, action: `service:${id}` }]);
  const dateKeyboard = () => {
    const buttons = bookableDates().map((iso) => ({ label: buttonDate(iso), action: `date:${iso}` }));
    const rows = []; for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
    rows.push([{ label: "⬅ К услугам", action: "back_services", kind: "back" }]);
    return rows;
  };
  function timeKeyboard(iso) {
    const booked = bookedTimes(iso);
    const free = SLOTS.filter((slot) => !booked.has(slot)).map((slot) => ({ label: slot, action: `time:${slot}` }));
    const rows = []; for (let i = 0; i < free.length; i += 3) rows.push(free.slice(i, i + 3));
    rows.push([{ label: "⬅ Другой день", action: "back_dates", kind: "back" }]);
    return rows;
  }
  const confirmKeyboard = () => [[{ label: "✅ Подтвердить запись", action: "confirm", kind: "confirm" }], [{ label: "📅 Изменить дату", action: "back_dates", kind: "back" }, { label: "❌ Отмена", action: "cancel_flow", kind: "danger" }]];
  function myKeyboard() {
    const rows = state.bookings.filter((b) => b.date >= todayKey()).map((b) => [{ label: `Отменить запись #${b.id}`, action: `cancel:${b.id}`, kind: "danger" }]);
    rows.push([{ label: "➕ Новая запись", action: "new", kind: "confirm" }]); return rows;
  }

  /* ----------------------- Flow texts ----------------------- */
  function resetDraft() { state.service = null; state.date = null; state.time = null; state.name = null; state.phone = null; }
  function greeting() { return "Здравствуйте! Это Студия «Форма». 👋\n\nЯ помогу записаться онлайн за пару минут: выберите услугу, день и удобное время.\n\nС чего начнём?"; }
  function summary() {
    const s = SERVICES[state.service];
    return `Проверьте детали записи:\n\n💈 ${s.title}\n🗓 ${dateLabel(state.date)}\n🕐 ${state.time} · ${duration(s.duration)}\n👤 ${state.name}\n📞 ${state.phone}\n💰 ${price(s.price)}\n\nВсё верно? Нажмите «Подтвердить запись».`;
  }
  function myBookingsText() {
    const rows = state.bookings.filter((b) => b.date >= todayKey()).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    if (!rows.length) return "У вас пока нет активных записей. Нажмите «Новая запись», чтобы выбрать услугу и время.";
    return "Ваши активные записи:\n\n" + rows.map((b) => `#${b.id} · ${dateLabel(b.date)}, ${b.time} — ${b.title}, ${price(b.price)}`).join("\n") + "\n\nЕсли планы изменились, запись можно отменить кнопкой ниже.";
  }
  async function restart(withGreeting = true) {
    resetDraft(); state.step = "start"; state.lastAdded = null; clearKeyboards(); els.chat.innerHTML = ""; updateInputForStep();
    if (withGreeting) { addMessage("bot", greeting()); addKeyboard(serviceKeyboard()); }
  }

  /* ----------------------- Actions ----------------------- */
  async function handleAction(action) {
    if (state.busy) return;
    if (action === "new") { await restart(); return; }
    if (action === "back_services") { resetDraft(); state.step = "start"; await botSay("Хорошо, выберите услугу:", serviceKeyboard(), 300); return; }
    if (action === "back_dates") {
      if (!state.service) { await restart(); return; }
      state.step = "date"; state.date = null; state.time = null;
      await botSay(`${SERVICES[state.service].title} · выберите день:`, dateKeyboard(), 300); return;
    }
    if (action === "cancel_flow") { resetDraft(); state.step = "start"; addMessage("bot", "Хорошо, запись отменена. Если захотите вернуться — выберите услугу:"); addKeyboard(serviceKeyboard()); return; }
    if (action === "my") { addMessage("bot", myBookingsText()); addKeyboard(myKeyboard()); return; }
    if (action === "confirm") {
      if (state.step !== "confirm" || !state.service || !state.date || !state.time || !state.name || !state.phone) { await botSay("Данные записи устарели. Начнём заново — выберите услугу.", serviceKeyboard(), 300); state.step = "start"; return; }
      if (!isAvailable(state.date, state.time)) {
        state.step = "time"; state.time = null; state.name = null; state.phone = null;
        await botSay("Увы, это время только что заняли 😔 Выберите, пожалуйста, другое:", timeKeyboard(state.date), 350); return;
      }
      const s = SERVICES[state.service];
      const id = Math.max(102, ...state.bookings.map((b) => b.id)) + 1;
      const booking = { id, name: state.name, phone: state.phone, serviceId: state.service, title: s.title, price: s.price, date: state.date, time: state.time };
      state.bookings.push(booking); saveBookings(); state.lastAdded = id; renderAdmin();
      state.step = "done"; showToast(`🔔 Владелец получил уведомление о записи #${id}`);
      await botSay(`🎉 Готово! Вы записаны.\n\nНомер записи: #${id}\nУслуга: ${s.title}\nКогда: ${dateLabel(state.date)}, ${state.time}\nСтоимость: ${price(s.price)}\n\nЕсли планы изменятся, запись можно отменить в разделе «Мои записи». Ждём вас!`, [[{ label: "📋 Мои записи", action: "my", kind: "confirm" }]], 620);
      return;
    }
    if (action.startsWith("service:")) {
      const id = action.slice(8); const s = SERVICES[id]; if (!s) return;
      resetDraft(); state.service = id; state.step = "date";
      await botSay(`Отличный выбор: ${s.title} — ${price(s.price)}, ${duration(s.duration)}.\n\nНа какой день вам удобно?`, dateKeyboard(), 480); return;
    }
    if (action.startsWith("date:")) {
      const iso = action.slice(5); if (!state.service) { await restart(); return; }
      if (!bookableDates().includes(iso)) { showToast("Эта дата уже недоступна — выберите другой день"); return; }
      state.date = iso; state.time = null; state.step = "time";
      if (bookedTimes(iso).size >= SLOTS.length) { state.step = "date"; await botSay(`На ${dateLabel(iso).toLowerCase()} всё занято 😔 Выберите другой день:`, dateKeyboard(), 360); return; }
      await botSay(`${SERVICES[state.service].title}\n🗓 ${dateLabel(iso)}\n\nВыберите свободное время:`, timeKeyboard(iso), 390); return;
    }
    if (action.startsWith("time:")) {
      const slot = action.slice(5); if (!state.date || !state.service) { await restart(); return; }
      if (!isAvailable(state.date, slot)) { showToast("Это время уже занято — выберите другое"); addMessage("bot", "Это время уже занято. Выберите, пожалуйста, другое:"); addKeyboard(timeKeyboard(state.date)); return; }
      state.time = slot; state.step = "name"; updateInputForStep();
      await botSay(`Отлично, ${dateLabel(state.date).toLowerCase()} в ${slot}. 🕐\n\nКак к вам обращаться? Напишите имя одним сообщением.`, null, 390);
      if (!state.busy) els.input.focus(); return;
    }
    if (action.startsWith("cancel:")) {
      const id = Number(action.slice(7)); const index = state.bookings.findIndex((b) => b.id === id && b.date >= todayKey());
      if (index === -1) { showToast("Запись не найдена или уже отменена"); return; }
      const [removed] = state.bookings.splice(index, 1); saveBookings(); if (state.lastAdded === id) state.lastAdded = null; renderAdmin();
      showToast(`🔔 Администратор уведомлён об отмене #${id}`);
      addMessage("bot", `Запись #${id} отменена. Будем рады видеть вас снова!\n\n` + myBookingsText()); addKeyboard(myKeyboard()); return;
    }
  }

  async function handleUserText(raw) {
    const text = String(raw || "").trim(); if (!text || state.busy) return;
    addMessage("user", text); els.input.value = ""; els.send.disabled = true;
    const command = text.toLowerCase();
    if (command === "/start" || command === "start") { await restart(); return; }
    if (command === "/my" || command === "мои записи") { await botSay(myBookingsText(), myKeyboard(), 360); return; }
    if (state.step === "name") {
      const name = normalizeName(text);
      if (!name) { await botSay("Пожалуйста, напишите имя текстом: от 2 до 40 символов, например «Анна».", null, 350); return; }
      state.name = name; state.step = "phone"; updateInputForStep();
      await botSay(`Спасибо, ${name}! Оставьте, пожалуйста, номер телефона для подтверждения.\nНапример: +7 999 123-45-67`, null, 420); if (!state.busy) els.input.focus(); return;
    }
    if (state.step === "phone") {
      const phone = normalizePhone(text);
      if (!phone) { await botSay("Не похоже на российский номер 🤔 Напишите 10 или 11 цифр, например: +7 999 123-45-67.", null, 350); return; }
      state.phone = phone; state.step = "confirm"; updateInputForStep();
      await botSay(summary(), confirmKeyboard(), 480); return;
    }
    await botSay("Пожалуйста, выберите вариант кнопкой выше или отправьте /start, чтобы начать запись заново.", null, 380);
  }

  /* ----------------------- Events & init ----------------------- */
  els.form.addEventListener("submit", (event) => { event.preventDefault(); handleUserText(els.input.value); });
  els.input.addEventListener("input", () => { els.send.disabled = state.busy || !els.input.value.trim(); });
  els.chat.addEventListener("click", (event) => {
    const button = event.target.closest(".kb-btn"); if (!button || button.disabled || state.busy) return;
    clearKeyboards(); button.closest(".keyboard")?.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    handleAction(button.dataset.action);
  });
  $("#phoneResetBtn").addEventListener("click", () => { if (!state.busy) restart(); });
  $("#resetDemoBtn").addEventListener("click", () => { if (state.busy) return; state.bookings = []; state.lastAdded = null; try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ } renderAdmin(); restart(); showToast("Демо-сценарий и записи сброшены"); });
  renderAdmin(); restart();
})();
