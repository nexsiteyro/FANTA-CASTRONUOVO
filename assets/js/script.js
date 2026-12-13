/* Fanta Castronuovo 2026/2027 - script principale.
   Contenuti dinamici (aggiornamenti, giornale, comunicati, archivio,
   albo, regolamento): assets/js/site-content.js (pannello ADMIN). */
document.addEventListener("DOMContentLoaded", () => {

  /* 1. Intro (una volta per sessione, si chiude anche con un clic) */
  let showIntro = true;
  try { showIntro = sessionStorage.getItem("fc-intro-shown") !== "true"; } catch (e) {}
  if (showIntro && document.body.dataset.intro === "true") {
    const intro = document.createElement("div");
    intro.className = "fc-intro";
    intro.innerHTML =
      '<img src="assets/img/logo.png" alt="Logo Fanta Castronuovo">' +
      '<span class="fc-intro-line"></span>' +
      '<p>Fanta Castronuovo</p>' +
      '<small>STAGIONE 2026/2027</small>';
    document.body.appendChild(intro);
    try { sessionStorage.setItem("fc-intro-shown", "true"); } catch (e) {}
    const close = () => { intro.classList.add("hide"); setTimeout(() => intro.remove(), 1200); };
    const timer = setTimeout(close, 2300);
    intro.addEventListener("click", () => { clearTimeout(timer); close(); });
  }

  /* 2. Menu mobile */
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".main-nav");
  if (toggle && nav) {
    const setOpen = open => {
      nav.classList.toggle("active", open);
      toggle.classList.toggle("active", open);
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", () => setOpen(!nav.classList.contains("active")));
    nav.querySelectorAll("a").forEach(a => a.addEventListener("click", () => setOpen(false)));
    document.addEventListener("click", e => {
      if (!nav.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
    });
  }

  /* 3. Anno nel footer */
  document.querySelectorAll("[data-year]").forEach(el => el.textContent = new Date().getFullYear());

  /* 4. Header con ombra allo scorrimento */
  const header = document.querySelector(".site-header");
  if (header) {
    const upd = () => header.classList.toggle("scrolled", window.scrollY > 30);
    upd();
    window.addEventListener("scroll", upd, { passive: true });
  }

  /* 5. Conto alla rovescia scadenza quote */
  const countEl = document.querySelector("[data-deadline-count]");
  const noticeEl = document.querySelector(".notice");
  if (countEl) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const deadline = new Date(2026, 11, 31);   // 31 dicembre 2026
    const days = Math.round((deadline - today) / 86400000);
    if (days > 1) countEl.textContent = "Mancano " + days + " giorni";
    else if (days === 1) countEl.textContent = "Scade domani";
    else if (days === 0) countEl.textContent = "Scade oggi";
    else if (noticeEl) noticeEl.hidden = true;
  }

  /* 6. Lightbox */
  const lb = document.createElement("div");
  lb.className = "lightbox";
  lb.setAttribute("role", "dialog");
  lb.setAttribute("aria-modal", "true");
  lb.setAttribute("aria-label", "Visualizzazione giornale");
  lb.innerHTML = '<button class="lightbox-close" aria-label="Chiudi immagine">&times;</button><img src="" alt="">';
  document.body.appendChild(lb);
  const lbImg = lb.querySelector("img"), lbClose = lb.querySelector("button");
  let lastFocus = null;
  const openLb = src => {
    lastFocus = document.activeElement;
    lbImg.src = src.src; lbImg.alt = src.alt;
    lb.classList.add("active"); document.body.classList.add("lightbox-open"); lbClose.focus();
  };
  const closeLb = () => {
    lb.classList.remove("active"); document.body.classList.remove("lightbox-open");
    if (lastFocus) lastFocus.focus();
  };
  document.addEventListener("click", e => {
    const btn = e.target.closest("[data-lightbox]");
    const img = btn && btn.querySelector("img");
    if (img) openLb(img);
  });
  lbClose.addEventListener("click", closeLb);
  lb.addEventListener("click", e => { if (e.target === lb) closeLb(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && lb.classList.contains("active")) closeLb(); });

  /* 9. Stampa */
  document.querySelectorAll("[data-print]").forEach(b => b.addEventListener("click", () => window.print()));

});
