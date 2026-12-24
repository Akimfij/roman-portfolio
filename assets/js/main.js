(() => {
  "use strict";

  const cfg = window.SITE_CONFIG || {};
  const contacts = cfg.contacts || {};
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ---------- Public data from site-config.js ---------- */
  $$("[data-owner-name]").forEach((node) => {
    if (cfg.ownerName) node.textContent = cfg.ownerName;
  });

  const launchNote = $("[data-launch-note]");
  if (launchNote && cfg.pricing?.launchNote) launchNote.textContent = cfg.pricing.launchNote;

  const normalizeUrl = (key, raw) => {
    const value = String(raw || "").trim();
    if (!value) return "";
    if (/^(https?:|mailto:|tel:)/i.test(value)) return value;
    if (key === "email") return "mailto:" + value;
    if (key === "telegram" || key === "telegramChannel") return "https://t.me/" + value.replace(/^@/, "");
    return "https://" + value;
  };

  $$("[data-contact]").forEach((node) => {
    const key = node.dataset.contact;
    const url = normalizeUrl(key, contacts[key]);
    if (!url) {
      if (node.classList.contains("btn")) node.hidden = true;
      return;
    }
    node.href = url;
    node.hidden = false;
    if (/^https?:/i.test(url)) {
      node.target = "_blank";
      node.rel = "noopener noreferrer";
    }
  });

  /* ---------- Header state ---------- */
  const header = $("[data-header]");
  const onScroll = () => header?.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ---------- Mobile menu ---------- */
  const toggle = $("[data-menu-toggle]");
  const nav = $("#main-nav");
  const setMenu = (open) => {
    if (!toggle || !nav) return;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
    nav.classList.toggle("is-open", open);
    document.body.classList.toggle("menu-open", open);
  };

  toggle?.addEventListener("click", () => {
    setMenu(toggle.getAttribute("aria-expanded") !== "true");
  });

  $$("a", nav).forEach((link) => link.addEventListener("click", () => setMenu(false)));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setMenu(false);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 740) setMenu(false);
  });
  window.matchMedia("(max-width: 740px)").addEventListener?.("change", (event) => {
    if (!event.matches) setMenu(false);
  });

  /* ---------- Scroll reveal ---------- */
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const revealNodes = $$(".reveal");
  if (reducedMotion || !("IntersectionObserver" in window)) {
    revealNodes.forEach((node) => node.classList.add("is-visible"));
  } else {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -5% 0px" });
    revealNodes.forEach((node) => observer.observe(node));
  }

  /* ---------- Only one FAQ item stays open ---------- */
  const faqItems = $$(".faq-item");
  faqItems.forEach((item) => {
    item.addEventListener("toggle", () => {
      if (!item.open) return;
      faqItems.forEach((other) => {
        if (other !== item) other.open = false;
      });
    });
  });

  /* ---------- Smooth anchor offset for browsers without scroll-padding ---------- */
  $$('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      const href = link.getAttribute("href");
      if (!href || href === "#") return;
      const target = document.querySelector(href);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      if (history.replaceState) history.replaceState(null, "", href);
    });
  });
})();
