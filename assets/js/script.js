/* Fanta Castronuovo 2026/2027 - script principale */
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

  /* Utilità per le date */
  const MESI = { gennaio: 0, febbraio: 1, marzo: 2, aprile: 3, maggio: 4, giugno: 5, luglio: 6, agosto: 7, settembre: 8, ottobre: 9, novembre: 10, dicembre: 11 };
  const parseIt = txt => {
    const m = (txt || "").toLowerCase().match(/(\d{1,2})\s+([a-zà]+)\s+(\d{4})/);
    return m && m[2] in MESI ? new Date(+m[3], MESI[m[2]], +m[1]) : null;
  };
  const fmtData = iso => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
  };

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

  /* 5b. Aggiornamenti: spariscono dopo 7 giorni dalla data indicata */
  const MAX_DAYS = 7;
  const updates = document.querySelectorAll(".update[data-date]");
  if (updates.length) {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    let visible = 0;
    updates.forEach(el => {
      const [y, m, d] = el.dataset.date.split("-").map(Number);
      const age = Math.round((t0 - new Date(y, m - 1, d)) / 86400000);
      if (age > MAX_DAYS) el.hidden = true; else visible++;
    });
    const emptyMsg = document.querySelector("[data-updates-empty]");
    if (emptyMsg) emptyMsg.hidden = visible > 0;
  }

  /* 5c. Home: dopo ARCHIVE_DAYS giorni il giornale passa nell'archivio */
  const ARCHIVE_DAYS = 4;
  [["#ultimo-giornale", "campionato"], ["#torneo-dei-rioni", "torneo"]].forEach(([sel, tipo]) => {
    const sec = document.querySelector(sel);
    const wrap = sec && sec.querySelector(".edition");
    const meta = sec && sec.querySelector(".edition-meta");
    if (!wrap || !meta) return;
    const dt = parseIt(meta.textContent);
    if (!dt) return;
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    if (Math.round((t0 - dt) / 86400000) <= ARCHIVE_DAYS) return;
    const box = document.createElement("div");
    box.className = "archive-teaser";
    const p = document.createElement("p");
    p.textContent = "L'ultima edizione (" + meta.lastElementChild.textContent.trim() + ") è passata nell'archivio dei giornali.";
    const thumbs = document.createElement("div");
    thumbs.className = "teaser-grid";
    const btn = document.createElement("a");
    btn.className = "btn btn-dark"; btn.href = "archivio.html"; btn.textContent = "Vai all'archivio dei giornali";
    box.append(p, thumbs, btn);
    wrap.replaceWith(box);
    fetch("assets/data/giornali.json", { cache: "no-cache" })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => {
        (d.giornali || []).filter(g => g.tipo === tipo).slice(0, 3).forEach(g => {
          const a = document.createElement("a");
          a.className = "teaser-card"; a.href = "archivio.html#" + (g.id || "");
          const img = document.createElement("img");
          img.src = g.immagine; img.alt = g.titolo; img.loading = "lazy"; img.onerror = () => a.remove();
          const cap = document.createElement("span"); cap.textContent = g.giornata || "";
          a.append(img, cap); thumbs.appendChild(a);
        });
      }).catch(() => {});
  });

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

  /* 7. Indice con evidenziazione (regolamento e comunicati) */
  const targets = document.querySelectorAll("[data-spy]");
  const links = document.querySelectorAll(".doc-index a");
  if (targets.length && links.length && "IntersectionObserver" in window) {
    const obs = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          links.forEach(l => l.classList.toggle("active", l.getAttribute("href") === "#" + en.target.id));
          const act = document.querySelector(".doc-index a.active");
          if (act && window.innerWidth <= 1060) {
            const box = act.parentElement;
            box.scrollTo({ left: act.offsetLeft - 24, behavior: "smooth" });
          }
        }
      });
    }, { rootMargin: "-20% 0px -65% 0px" });
    targets.forEach(t => obs.observe(t));
  }

  /* 8. Ricerca nel regolamento */
  const input = document.querySelector("[data-search]");
  if (input) {
    const items = [...document.querySelectorAll(".regulation-article")];
    const empty = document.querySelector(".no-results");
    const count = document.querySelector(".search-count");
    const originals = new Map(items.map(a => [a, a.innerHTML]));
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    input.addEventListener("input", () => {
      const q = input.value.trim();
      let found = 0;
      items.forEach(a => {
        a.innerHTML = originals.get(a);
        if (!q) { a.hidden = false; return; }
        const match = a.textContent.toLowerCase().includes(q.toLowerCase());
        a.hidden = !match;
        if (match) {
          found++;
          const re = new RegExp("(" + esc(q) + ")", "gi");
          const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
          const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
          nodes.forEach(n => {
            if (re.test(n.nodeValue)) {
              re.lastIndex = 0;
              const span = document.createElement("span");
              span.innerHTML = n.nodeValue.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(re, "<mark>$1</mark>");
              n.replaceWith(span);
            }
            re.lastIndex = 0;
          });
        }
      });
      if (count) count.textContent = q ? (found === 1 ? "1 articolo trovato" : found + " articoli trovati") : "";
      if (empty) empty.classList.toggle("show", !!q && found === 0);
    });
  }

  /* 9. Stampa */
  document.querySelectorAll("[data-print]").forEach(b => b.addEventListener("click", () => window.print()));

  /* 10. Archivio giornali (pagina archivio.html) */
  const arc = document.querySelector("[data-archive]");
  if (arc) {
    const status = document.querySelector("[data-archive-status]");
    const count = document.querySelector("[data-archive-count]");
    let items = [];
    const card = g => {
      const el = document.createElement("article");
      el.className = "arc-card"; if (g.id) el.id = g.id;
      const cover = document.createElement("div"); cover.className = "arc-cover";
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("data-lightbox", ""); b.setAttribute("aria-label", "Ingrandisci: " + g.titolo);
      const img = document.createElement("img");
      img.src = g.immagine; img.alt = "Copertina: " + g.titolo; img.loading = "lazy";
      img.onerror = () => {
        cover.textContent = "";
        const m = document.createElement("div"); m.className = "arc-missing"; m.textContent = "Copertina in arrivo";
        cover.appendChild(m);
      };
      b.appendChild(img); cover.appendChild(b);
      const body = document.createElement("div"); body.className = "arc-body";
      const tag = document.createElement("span");
      tag.className = "tag" + (g.tipo === "campionato" ? " tag-news" : "");
      tag.textContent = g.tipo === "campionato" ? "N. " + g.numero : "Torneo dei Rioni";
      const dd = document.createElement("span"); dd.className = "arc-date";
      dd.textContent = [g.giornata, fmtData(g.data)].filter(Boolean).join(" · ");
      const h = document.createElement("h3"); h.textContent = g.titolo;
      body.append(tag, dd, h);
      if (g.sottotitolo) { const sp = document.createElement("p"); sp.textContent = g.sottotitolo; body.appendChild(sp); }
      el.append(cover, body);
      return el;
    };
    const render = filter => {
      arc.textContent = "";
      const list = items.filter(g => filter === "tutti" || g.tipo === filter);
      list.forEach(g => arc.appendChild(card(g)));
      if (count) count.textContent = list.length + (list.length === 1 ? " edizione" : " edizioni");
      if (status) { status.hidden = list.length > 0; status.textContent = "Nessuna edizione in questa categoria."; }
    };
    fetch("assets/data/giornali.json", { cache: "no-cache" })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => {
        items = d.giornali || [];
        render("tutti");
        const target = location.hash && document.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView({ block: "center" });
      })
      .catch(() => { if (status) status.textContent = "Impossibile caricare l'archivio. Riprova più tardi."; });
    document.querySelectorAll("[data-filter]").forEach(btn => btn.addEventListener("click", () => {
      document.querySelectorAll("[data-filter]").forEach(x => x.setAttribute("aria-pressed", String(x === btn)));
      render(btn.dataset.filter);
    }));
  }
});
