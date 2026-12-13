/* FANTA CASTRONUOVO - Contenuti dinamici dal pannello ADMIN (Supabase).
   Se la lettura fallisce, resta il contenuto statico gia presente nelle pagine. */
(function () {
  "use strict";
  var SUPABASE_URL = "https://epjtumsfjqtubhunoani.supabase.co";
  var SUPABASE_KEY = "sb_publishable_RAQS8C_Ep9FCihS1dEMqYQ_YbWQbPLb";

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fmtData(iso) {
    if (!iso) return "";
    var p = String(iso).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("it-IT",
      { day: "numeric", month: "long", year: "numeric" });
  }
  function ageDays(iso) {
    if (!iso) return 9999;
    var p = String(iso).split("-").map(Number);
    var t0 = new Date(); t0.setHours(0, 0, 0, 0);
    return Math.round((t0 - new Date(p[0], p[1] - 1, p[2])) / 86400000);
  }
  function get(table, query) {
    return fetch(SUPABASE_URL + "/rest/v1/" + table + "?" + query, {
      headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY }
    }).then(function (r) {
      if (!r.ok) throw new Error(table + " " + r.status);
      return r.json();
    });
  }

  /* ---------- Aggiornamenti home (ultimi 7 giorni) ---------- */
  function applyUpdatesWindow() {
    var updates = document.querySelectorAll(".update[data-date]");
    if (!updates.length) return;
    var visible = 0;
    updates.forEach(function (el) {
      var age = ageDays(el.dataset.date);
      if (age > 7) el.hidden = true; else { el.hidden = false; visible++; }
    });
    var empty = document.querySelector("[data-updates-empty]");
    if (empty) empty.hidden = visible > 0;
  }
  function renderUpdates(rows) {
    var box = document.querySelector(".updates");
    if (!box || !rows.length) return;
    var html = rows.map(function (u) {
      var tagClass = (u.tag === "Il Giornale" || u.tag === "Torneo dei Rioni") ? "tag tag-news" : "tag";
      return '<a class="update" data-date="' + esc(u.data) + '" href="' + esc(u.href) + '">' +
        '<time datetime="' + esc(u.data) + '">' + esc(fmtData(u.data)) + "</time>" +
        '<span class="' + tagClass + '">' + esc(u.tag) + "</span>" +
        "<h3>" + esc(u.titolo) + '</h3><span class="go">Leggi</span></a>';
    }).join("");
    html += '<p class="updates-empty" data-updates-empty hidden>Nessun aggiornamento negli ultimi 7 giorni. Consulta l\'<a href="comunicati.html">archivio dei comunicati</a>.</p>';
    box.innerHTML = html;
  }

  /* ---------- Giornale in home ---------- */
  function resultsHtml(results) {
    if (!results || !results.length) return "";
    var out = '<div class="results">';
    var group = null;
    results.forEach(function (r) {
      if (r.group && r.group !== group) {
        group = r.group;
        out += '<div class="results-group">' + esc(group) + "</div>";
      }
      out += '<div class="result"><span>' + esc(r.home) + '</span><span class="score">' +
        esc(r.home_goals) + "-" + esc(r.away_goals) + "</span><span>" + esc(r.away) + "</span></div>";
    });
    return out + "</div>";
  }
  function reportsHtml(reports) {
    if (!reports || !reports.length) return "";
    return '<div class="reports">' + reports.map(function (r) {
      return '<div class="report"><h4>' + esc(r.title) + "</h4><p>" + (r.html || "") + "</p></div>";
    }).join("") + "</div>";
  }
  function standingsHtml(standings) {
    if (!standings || !standings.length) return "";
    var blocks = standings.map(function (s) {
      var rows = (s.rows || []).map(function (r, i) {
        return '<li><span class="st-pos">' + (i + 1) + '</span><span class="st-team">' + esc(r.team) +
          (r.note ? " <small>" + esc(r.note) + "</small>" : "") +
          '</span><span class="st-pts">' + esc(r.points) + "</span></li>";
      }).join("");
      return '<div class="standings"><h4>' + esc(s.title) + "</h4><ol>" + rows + "</ol></div>";
    });
    if (blocks.length > 1) return '<div class="standings-groups">' + blocks.join("") + "</div>";
    return blocks.join("");
  }
  function editionBody(g, tipo) {
    var tag = tipo === "torneo" ? "Edizione speciale" : "Ultima edizione";
    var meta = [g.giornata, fmtData(g.data)].filter(Boolean).join(" · ");
    var img = g.cover_home || g.immagine;
    var html = '<div class="edition-meta"><span class="tag tag-news">' + tag + "</span><span>" + esc(meta) + "</span></div>";
    html += "<h3>" + esc(g.home_title || g.titolo) + "</h3>";
    if (g.autore) html += '<p class="edition-author" style="margin:4px 0 10px;font-size:.92em;opacity:.78">✍️ di <strong>' + esc(g.autore) + "</strong></p>";
    if (g.sottotitolo) html += '<p class="edition-sub">' + esc(g.sottotitolo) + "</p>";
    if (g.lead) html += '<p class="edition-lead">' + esc(g.lead) + "</p>";
    html += resultsHtml(g.results);
    if (g.intro_html) html += g.intro_html;
    html += reportsHtml(g.reports);
    html += standingsHtml(g.standings);
    if (g.verdict_html || g.verdict_title) {
      html += '<div class="verdict">' + (g.verdict_title ? "<h4>" + esc(g.verdict_title) + "</h4>" : "") +
        (g.verdict_html || "") + "</div>";
    }
    if (img) html += '<a href="' + esc(img) + '" target="_blank" rel="noopener" class="btn btn-dark">Visualizza il giornale</a>';
    return html;
  }
  function teaserHtml(g, list, tipo) {
    var thumbs = list.filter(function (x) { return x.tipo === tipo; }).slice(0, 3).map(function (x) {
      return '<a class="teaser-card" href="archivio.html#' + esc(x.id) + '">' +
        '<img src="' + esc(x.immagine) + '" alt="' + esc(x.titolo) + '" loading="lazy">' +
        "<span>" + esc(x.giornata || "") + "</span></a>";
    }).join("");
    var meta = [g.giornata, fmtData(g.data)].filter(Boolean).join(" · ");
    return '<div class="archive-teaser"><p>L\'ultima edizione (' + esc(meta) +
      ') è passata nell\'archivio dei giornali.</p><div class="teaser-grid">' + thumbs +
      '</div><a class="btn btn-dark" href="archivio.html">Vai all\'archivio dei giornali</a></div>';
  }
  function renderEdition(selector, tipo, list) {
    var sec = document.querySelector(selector);
    if (!sec || !list.length) return;
    var mine = list.filter(function (g) { return g.tipo === tipo; });
    if (!mine.length) return;
    var g = mine[0];
    var container = sec.querySelector(".container");
    var heading = sec.querySelector(".section-heading");
    if (!container || !heading) return;
    var old = container.querySelector(".edition, .archive-teaser");
    var wrap = document.createElement("div");
    if (ageDays(g.data) > 4) {
      wrap.innerHTML = teaserHtml(g, list, tipo);
      wrap = wrap.firstElementChild;
    } else {
      var img = g.cover_home || g.immagine;
      var cover = '<figure class="cover"><button type="button" data-lightbox aria-label="Ingrandisci il giornale">' +
        '<img src="' + esc(img) + '" alt="' + esc(g.titolo) + '"></button>' +
        "<figcaption>Tocca l'immagine per ingrandirla.</figcaption></figure>";
      if (tipo === "torneo") {
        wrap.className = "edition reverse";
        wrap.innerHTML = '<div class="prose">' + editionBody(g, tipo) + "</div>" + cover;
      } else {
        wrap.className = "edition";
        wrap.innerHTML = cover + "<div>" + editionBody(g, tipo) + "</div>";
      }
    }
    if (old) old.replaceWith(wrap); else container.appendChild(wrap);
  }

  /* ---------- Comunicati ---------- */
  function renderComunicati(rows) {
    var list = document.querySelector(".communications-list");
    var nav = document.querySelector('.doc-index[aria-label="Elenco comunicati"]');
    if (!list || !rows.length) return;
    if (nav) {
      nav.innerHTML = rows.map(function (c) {
        return '<a href="#' + esc(c.id) + '">' + esc(fmtData(c.data)) + "<br>" +
          esc(c.indice || c.titolo) + "</a>";
      }).join("");
    }
    list.innerHTML = rows.map(function (c) {
      var brief = "";
      if (c.brief && c.brief.length) {
        brief = '<dl class="brief">' + c.brief.map(function (b) {
          return "<div><dt>" + esc(b.label) + "</dt><dd>" + esc(b.value) + "</dd></div>";
        }).join("") + "</dl>";
      }
      return '<article class="communication-card" id="' + esc(c.id) + '" data-spy>' +
        '<div class="communication-header"><span class="edition-label">' + esc(c.label) + "</span>" +
        '<span class="communication-date">' + esc(fmtData(c.data)) + "</span></div>" +
        '<div class="communication-body"><h2>' + esc(c.titolo) + "</h2>" + brief + (c.body_html || "") +
        '<div class="communication-signature"><strong>La Lega Fanta Castronuovo</strong></div>' +
        "</div></article>";
    }).join("");
  }

  /* ---------- Archivio giornali ---------- */
  function archiveCard(g) {
    return '<article class="arc-card" id="' + esc(g.id) + '">' +
      '<div class="arc-cover"><button type="button" data-lightbox aria-label="Ingrandisci: ' + esc(g.titolo) + '">' +
      '<img src="' + esc(g.immagine) + '" alt="Copertina: ' + esc(g.titolo) + '" loading="lazy"></button></div>' +
      '<div class="arc-body"><span class="tag' + (g.tipo === "campionato" ? " tag-news" : "") + '">' +
      (g.tipo === "campionato" ? "N. " + esc(g.numero) : "Torneo dei Rioni") + "</span>" +
      '<span class="arc-date">' + esc([g.giornata, fmtData(g.data)].filter(Boolean).join(" · ")) + "</span>" +
      "<h3>" + esc(g.titolo) + "</h3>" +
      (g.autore ? '<p class="arc-author" style="margin:2px 0 8px;font-size:.92em;opacity:.78">✍️ di <strong>' + esc(g.autore) + "</strong></p>" : "") +
      (g.sottotitolo ? "<p>" + esc(g.sottotitolo) + "</p>" : "") + "</div></article>";
  }
  function initArchive(items) {
    var arc = document.querySelector("[data-archive]");
    if (!arc) return;
    var status = document.querySelector("[data-archive-status]");
    var count = document.querySelector("[data-archive-count]");
    function render(filter) {
      var list = items.filter(function (g) { return filter === "tutti" || g.tipo === filter; });
      arc.innerHTML = list.map(archiveCard).join("");
      arc.querySelectorAll("img").forEach(function (img) {
        img.addEventListener("error", function () {
          var cover = img.closest(".arc-cover");
          if (cover) cover.innerHTML = '<div class="arc-missing">Copertina in arrivo</div>';
        });
      });
      if (count) count.textContent = list.length + (list.length === 1 ? " edizione" : " edizioni");
      if (status) {
        status.hidden = list.length > 0;
        status.textContent = "Nessuna edizione in questa categoria.";
      }
    }
    render("tutti");
    var target = location.hash && document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ block: "center" });
    document.querySelectorAll("[data-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll("[data-filter]").forEach(function (x) {
          x.setAttribute("aria-pressed", String(x === btn));
        });
        render(btn.dataset.filter);
      });
    });
  }

  /* ---------- Indice evidenziazione + ricerca regolamento ---------- */
  function initSpySearch() {
    document.querySelectorAll("[data-print]").forEach(function (b) {
      if (!b.dataset.bound) { b.dataset.bound = "1"; b.addEventListener("click", function () { window.print(); }); }
    });
    var targets = document.querySelectorAll("[data-spy]");
    var links = document.querySelectorAll(".doc-index a");
    if (targets.length && links.length && "IntersectionObserver" in window) {
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            links.forEach(function (l) {
              l.classList.toggle("active", l.getAttribute("href") === "#" + en.target.id);
            });
            var act = document.querySelector(".doc-index a.active");
            if (act && window.innerWidth <= 1060) {
              act.parentElement.scrollTo({ left: act.offsetLeft - 24, behavior: "smooth" });
            }
          }
        });
      }, { rootMargin: "-20% 0px -65% 0px" });
      targets.forEach(function (t) { obs.observe(t); });
    }
    var input = document.querySelector("[data-search]");
    if (input && !input.dataset.bound) {
      input.dataset.bound = "1";
      var items = Array.prototype.slice.call(document.querySelectorAll(".regulation-article"));
      var empty = document.querySelector(".no-results");
      var count = document.querySelector(".search-count");
      var originals = new Map(items.map(function (a) { return [a, a.innerHTML]; }));
      var escRe = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };
      input.addEventListener("input", function () {
        var q = input.value.trim();
        var found = 0;
        items.forEach(function (a) {
          a.innerHTML = originals.get(a);
          if (!q) { a.hidden = false; return; }
          var match = a.textContent.toLowerCase().indexOf(q.toLowerCase()) >= 0;
          a.hidden = !match;
          if (match) {
            found++;
            var re = new RegExp("(" + escRe(q) + ")", "gi");
            var walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
            var nodes = [];
            while (walker.nextNode()) nodes.push(walker.currentNode);
            nodes.forEach(function (n) {
              if (re.test(n.nodeValue)) {
                re.lastIndex = 0;
                var span = document.createElement("span");
                span.innerHTML = n.nodeValue.replace(/&/g, "&amp;").replace(/</g, "&lt;")
                  .replace(re, "<mark>$1</mark>");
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
  }

  /* ---------- Fallback statico ---------- */
  function staticFallback() {
    applyUpdatesWindow();
    // Teaser archivio dopo 4 giorni, come prima, dai meta statici + giornali.json
    var MESI = { gennaio: 0, febbraio: 1, marzo: 2, aprile: 3, maggio: 4, giugno: 5, luglio: 6, agosto: 7, settembre: 8, ottobre: 9, novembre: 10, dicembre: 11 };
    [["#ultimo-giornale", "campionato"], ["#torneo-dei-rioni", "torneo"]].forEach(function (pair) {
      var sec = document.querySelector(pair[0]);
      var wrap = sec && sec.querySelector(".edition");
      var meta = sec && sec.querySelector(".edition-meta");
      if (!wrap || !meta) return;
      var m = meta.textContent.toLowerCase().match(/(\d{1,2})\s+([a-zà]+)\s+(\d{4})/);
      if (!m || !(m[2] in MESI)) return;
      var dt = new Date(+m[3], MESI[m[2]], +m[1]);
      var t0 = new Date(); t0.setHours(0, 0, 0, 0);
      if (Math.round((t0 - dt) / 86400000) <= 4) return;
      var box = document.createElement("div");
      box.className = "archive-teaser";
      box.innerHTML = "<p>L'ultima edizione (" + esc(meta.lastElementChild.textContent.trim()) +
        ') è passata nell\'archivio dei giornali.</p><div class="teaser-grid"></div>' +
        '<a class="btn btn-dark" href="archivio.html">Vai all\'archivio dei giornali</a>';
      wrap.replaceWith(box);
      fetch("assets/data/giornali.json", { cache: "no-cache" })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) {
          var thumbs = box.querySelector(".teaser-grid");
          (d.giornali || []).filter(function (g) { return g.tipo === pair[1]; }).slice(0, 3)
            .forEach(function (g) {
              var a = document.createElement("a");
              a.className = "teaser-card"; a.href = "archivio.html#" + (g.id || "");
              a.innerHTML = '<img src="' + esc(g.immagine) + '" alt="' + esc(g.titolo) +
                '" loading="lazy"><span>' + esc(g.giornata || "") + "</span>";
              thumbs.appendChild(a);
            });
        }).catch(function () {});
    });
    if (document.querySelector("[data-archive]")) {
      fetch("assets/data/giornali.json", { cache: "no-cache" })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (d) {
          initArchive((d.giornali || []).map(function (g) {
            return { id: g.id, tipo: g.tipo, numero: g.numero, giornata: g.giornata,
                     data: g.data, titolo: g.titolo, sottotitolo: g.sottotitolo, immagine: g.immagine };
          }));
        })
        .catch(function () {
          var status = document.querySelector("[data-archive-status]");
          if (status) status.textContent = "Impossibile caricare l'archivio. Riprova più tardi.";
        });
    }
    initSpySearch();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var isHome = !!document.querySelector("#ultimo-giornale");
    var isComunicati = !!document.querySelector(".communications-list");
    var isArchivio = !!document.querySelector("[data-archive]");
    var main = document.querySelector("main#contenuto");
    var sectionKey = null;
    if (document.querySelector(".albo-block")) sectionKey = "albo";
    if (document.querySelector(".regulation-document")) sectionKey = "regolamento";

    var jobs = [];
    var data = {};
    if (isHome) {
      jobs.push(get("site_updates", "select=*&published=eq.true&order=data.desc,sort.asc")
        .then(function (r) { data.updates = r; }));
      jobs.push(get("site_giornali", "select=*&published=eq.true&order=sort.asc,data.desc.nullslast")
        .then(function (r) { data.giornali = r; }));
    }
    if (isComunicati) {
      jobs.push(get("site_comunicati", "select=*&published=eq.true&order=sort.asc,data.desc")
        .then(function (r) { data.comunicati = r; }));
    }
    if (isArchivio) {
      jobs.push(get("site_giornali", "select=*&published=eq.true&order=sort.asc,data.desc.nullslast")
        .then(function (r) { data.giornali = r; }));
    }
    if (sectionKey) {
      jobs.push(get("site_sections", "select=*&key=eq." + sectionKey)
        .then(function (r) { data.section = r[0]; }));
    }
    if (!jobs.length) { initSpySearch(); return; }

    Promise.all(jobs).then(function () {
      var used = false;
      if (data.updates && data.updates.length) { renderUpdates(data.updates); used = true; }
      applyUpdatesWindow();
      if (data.giornali && data.giornali.length) {
        if (isHome) {
          renderEdition("#ultimo-giornale", "campionato", data.giornali);
          renderEdition("#torneo-dei-rioni", "torneo", data.giornali);
        }
        if (isArchivio) initArchive(data.giornali);
        used = true;
      }
      if (data.comunicati && data.comunicati.length) { renderComunicati(data.comunicati); used = true; }
      if (data.section && data.section.html && main) { main.innerHTML = data.section.html; used = true; }
      if (!used) { staticFallback(); return; }
      initSpySearch();
      if (location.hash) {
        var t = document.getElementById(location.hash.slice(1));
        if (t && !isArchivio) t.scrollIntoView();
      }
    }).catch(function () { staticFallback(); });
  });
})();
