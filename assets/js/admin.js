/* FANTA CASTRONUOVO - Pannello ADMIN del sito ufficiale (Supabase). */
(function () {
  "use strict";
  var SUPABASE_URL = "https://epjtumsfjqtubhunoani.supabase.co";
  var SUPABASE_KEY = "sb_publishable_RAQS8C_Ep9FCihS1dEMqYQ_YbWQbPLb";
  var token = sessionStorage.getItem("fc-admin-token") || "";
  var state = { giornali: [], comunicati: [], updates: [], sections: {} };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function msg(id, text, ok) {
    var el = $(id);
    el.textContent = text;
    el.className = "admin-msg " + (ok ? "ok" : "err");
  }
  function api(path, opts) {
    opts = opts || {};
    var headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json",
      Prefer: "return=representation" };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(SUPABASE_URL + path, {
      method: opts.method || "GET", headers: headers,
      body: opts.body != null ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = t; }
        if (!r.ok) {
          var m = (data && (data.message || data.msg || data.error_description || data.error)) || ("Errore " + r.status);
          throw new Error(m);
        }
        return data;
      });
    });
  }
  function rest(table, query) { return api("/rest/v1/" + table + "?" + query); }
  function upsert(table, row) {
    return api("/rest/v1/" + table + "?on_conflict=id", {
      method: "POST", body: row
    }).catch(function (e) {
      // on_conflict richiede header merge: riprova con PATCH se esiste
      return api("/rest/v1/" + table + "?id=eq." + encodeURIComponent(row.id), {
        method: "PATCH", body: row
      }).then(function (r) {
        if (r && r.length) return r;
        throw e;
      });
    });
  }
  // upsert vero con resolution=merge-duplicates
  function saveRow(table, row) {
    var headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json",
      Authorization: "Bearer " + token,
      Prefer: "return=representation,resolution=merge-duplicates" };
    return fetch(SUPABASE_URL + "/rest/v1/" + table + "?on_conflict=id", {
      method: "POST", headers: headers, body: JSON.stringify(row)
    }).then(function (r) {
      return r.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = t; }
        if (!r.ok) throw new Error((data && data.message) || ("Errore " + r.status));
        return data;
      });
    });
  }
  function deleteRow(table, id) {
    return api("/rest/v1/" + table + "?id=eq." + encodeURIComponent(id), { method: "DELETE" });
  }
  function today() { return new Date().toISOString().slice(0, 10); }
  function slug(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  }
  function paragraphsToHtml(text, verdict) {
    var t = String(text || "").trim();
    if (!t) return "";
    if (/<p[\s>]/.test(t)) return t;
    return t.split(/\n\s*\n/).map(function (p, i) {
      var h = esc(p.trim()).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
      var style = verdict && i > 0 ? ' style="margin-top:10px"' : "";
      return "<p" + style + ">" + h + "</p>";
    }).join("\n");
  }
  function htmlToParagraphs(html) {
    var t = String(html || "").trim();
    if (!t) return "";
    var parts = [];
    var re = /<p[^>]*>([\s\S]*?)<\/p>/g, m;
    while ((m = re.exec(t))) {
      parts.push(m[1].replace(/<strong>([\s\S]*?)<\/strong>/g, "**$1**")
        .replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim());
    }
    return parts.length ? parts.join("\n\n") : t;
  }
  function bodyToHtml(text) {
    var t = String(text || "").trim();
    if (!t) return "";
    if (/<(p|ul|ol|div)[\s>]/.test(t)) return t;
    return t.split(/\n\s*\n/).map(function (p) {
      var raw = p.trim();
      var h = esc(raw).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
      if (/^[A-ZÀÈÉÌÒÙ0-9 ,.'’\-]{4,}$/.test(raw) && raw.indexOf("\n") < 0) {
        return "<p><strong>" + h + "</strong></p>";
      }
      return "<p>" + h + "</p>";
    }).join("\n");
  }

  /* ---------- Login ---------- */
  function showPanel(username) {
    $("admin-login").hidden = true;
    $("admin-panel").hidden = false;
    $("admin-who").textContent = username || "ADMIN";
    loadAll();
  }
  function verifyAdmin() {
    return rest("site_admin_users", "select=username").then(function (rows) {
      if (!rows || !rows.length) throw new Error("Questo account non è abilitato come ADMIN del sito.");
      return rows[0].username;
    });
  }
  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var user = $("login-user").value.trim();
    var email = user.indexOf("@") >= 0 ? user.toLowerCase()
      : user.toLowerCase().replace(/[^a-z0-9]+/g, ".") + "@teams.fantacastronuovo.it";
    api("/auth/v1/token?grant_type=password", {
      method: "POST", body: { email: email, password: $("login-pass").value }
    }).then(function (a) {
      token = a.access_token;
      return verifyAdmin();
    }).then(function (username) {
      sessionStorage.setItem("fc-admin-token", token);
      showPanel(username);
    }).catch(function (err) {
      token = "";
      msg("login-msg", "Accesso non riuscito: " + err.message, false);
    });
  });
  $("logout-btn").addEventListener("click", function () {
    token = "";
    sessionStorage.removeItem("fc-admin-token");
    $("admin-panel").hidden = true;
    $("admin-login").hidden = false;
  });
  document.querySelectorAll(".admin-tabs button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".admin-tabs button").forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      document.querySelectorAll(".admin-section").forEach(function (s) {
        s.classList.toggle("active", s.id === "tab-" + btn.dataset.tab);
      });
    });
  });

  /* ---------- Caricamento dati ---------- */
  function loadAll() {
    return Promise.all([
      rest("site_giornali", "select=*&order=sort.asc,data.desc.nullslast"),
      rest("site_comunicati", "select=*&order=sort.asc,data.desc"),
      rest("site_updates", "select=*&order=data.desc,sort.asc"),
      rest("site_sections", "select=*")
    ]).then(function (r) {
      state.giornali = r[0] || [];
      state.comunicati = r[1] || [];
      state.updates = r[2] || [];
      state.sections = {};
      (r[3] || []).forEach(function (s) { state.sections[s.key] = s; });
      renderLists();
      loadSection();
      suggestNumero();
    }).catch(function (e) { msg("g-msg", "Caricamento dati non riuscito: " + e.message, false); });
  }
  function draftBadge(p) { return p ? "" : '<span class="badge-draft">BOZZA</span>'; }
  function renderLists() {
    $("giornali-list").innerHTML = state.giornali.map(function (g) {
      return '<div class="admin-item"><div><strong>' + esc(g.titolo) + draftBadge(g.published) +
        "</strong><small>" + esc(g.tipo === "torneo" ? "Torneo dei Rioni" : "Campionato") + " · " +
        esc(g.giornata) + (g.data ? " · " + esc(g.data) : "") + "</small></div>" +
        '<div class="ops"><button class="btn-small" data-edit-g="' + esc(g.id) + '">Modifica</button>' +
        '<button class="btn-small danger" data-del-g="' + esc(g.id) + '">Elimina</button></div></div>';
    }).join("") || "<p>Nessuna edizione.</p>";
    $("comunicati-list").innerHTML = state.comunicati.map(function (c) {
      return '<div class="admin-item"><div><strong>' + esc(c.titolo) + draftBadge(c.published) +
        "</strong><small>" + esc(c.data) + " · " + esc(c.label) + "</small></div>" +
        '<div class="ops"><button class="btn-small" data-edit-c="' + esc(c.id) + '">Modifica</button>' +
        '<button class="btn-small danger" data-del-c="' + esc(c.id) + '">Elimina</button></div></div>';
    }).join("") || "<p>Nessun comunicato.</p>";
    $("updates-list").innerHTML = state.updates.map(function (u) {
      return '<div class="admin-item"><div><strong>' + esc(u.titolo) + draftBadge(u.published) +
        "</strong><small>" + esc(u.data) + " · " + esc(u.tag) + " · " + esc(u.href) + "</small></div>" +
        '<div class="ops"><button class="btn-small" data-edit-u="' + esc(u.id) + '">Modifica</button>' +
        '<button class="btn-small danger" data-del-u="' + esc(u.id) + '">Elimina</button></div></div>';
    }).join("") || "<p>Nessuna notizia.</p>";
    bindListButtons();
  }
  function bindListButtons() {
    document.querySelectorAll("[data-edit-g]").forEach(function (b) {
      b.addEventListener("click", function () { editGiornale(b.dataset.editG); });
    });
    document.querySelectorAll("[data-del-g]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!confirm("Eliminare questa edizione dall'archivio?")) return;
        deleteRow("site_giornali", b.dataset.delG).then(loadAll)
          .then(function () { msg("a-msg", "Edizione eliminata.", true); })
          .catch(function (e) { msg("a-msg", e.message, false); });
      });
    });
    document.querySelectorAll("[data-edit-c]").forEach(function (b) {
      b.addEventListener("click", function () { editComunicato(b.dataset.editC); });
    });
    document.querySelectorAll("[data-del-c]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!confirm("Eliminare questo comunicato?")) return;
        deleteRow("site_comunicati", b.dataset.delC).then(loadAll)
          .catch(function (e) { msg("c-msg", e.message, false); });
      });
    });
    document.querySelectorAll("[data-edit-u]").forEach(function (b) {
      b.addEventListener("click", function () { editUpdate(b.dataset.editU); });
    });
    document.querySelectorAll("[data-del-u]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!confirm("Eliminare questa notizia?")) return;
        deleteRow("site_updates", b.dataset.delU).then(loadAll)
          .catch(function (e) { msg("u-msg", e.message, false); });
      });
    });
  }
  function addUpdate(data, tag, titolo, href) {
    return saveRow("site_updates", {
      id: "update-" + data + "-" + slug(titolo), data: data, tag: tag,
      titolo: titolo, href: href, published: true,
      sort: Math.min.apply(null, [0].concat(state.updates.map(function (u) { return u.sort || 0; }))) - 1,
      updated_at: new Date().toISOString()
    });
  }

  /* ---------- Giornale ---------- */
  function suggestNumero() {
    if ($("g-id").value) return;
    var tipo = $("g-tipo").value;
    var nums = state.giornali.filter(function (g) { return g.tipo === tipo && g.numero; })
      .map(function (g) { return g.numero; });
    $("g-numero").value = nums.length ? Math.max.apply(null, nums) + 1 : 1;
    if (!$("g-data").value) $("g-data").value = today();
  }
  $("g-tipo").addEventListener("change", suggestNumero);
  function parseResults(text) {
    var out = [], group = "";
    String(text || "").split("\n").forEach(function (line) {
      var l = line.trim();
      if (!l) return;
      var m = l.match(/^(.+?)\s+(\d+)\s*[-–]\s*(\d+)\s+(.+)$/);
      if (!m) { group = l; return; }
      out.push({ group: group, home: m[1].trim(), home_goals: +m[2],
                 away_goals: +m[3], away: m[4].trim() });
    });
    return out;
  }
  function resultsToText(results) {
    var out = [], group = null;
    (results || []).forEach(function (r) {
      if (r.group && r.group !== group) { group = r.group; out.push(group); }
      out.push(r.home + " " + r.home_goals + "-" + r.away_goals + " " + r.away);
    });
    return out.join("\n");
  }
  function parseStandings(text) {
    var groups = [], byTitle = {};
    String(text || "").split("\n").forEach(function (line) {
      var parts = line.split("|").map(function (x) { return x.trim(); });
      if (parts.length < 3 || !parts[1]) return;
      var title = parts[0] || "Classifica";
      if (!byTitle[title]) { byTitle[title] = { title: title, rows: [] }; groups.push(byTitle[title]); }
      byTitle[title].rows.push({ team: parts[1], points: parseInt(parts[2], 10) || 0, note: parts[3] || "" });
    });
    groups.forEach(function (g) { g.rows.sort(function (a, b) { return b.points - a.points; }); });
    return groups;
  }
  function standingsToText(standings) {
    var out = [];
    (standings || []).forEach(function (s) {
      (s.rows || []).forEach(function (r) {
        out.push([s.title, r.team, r.points, r.note || ""].join(" | "));
      });
    });
    return out.join("\n");
  }
  function parseReports(text) {
    return String(text || "").split(/\n---\n/).map(function (block) {
      var lines = block.trim().split("\n");
      if (!lines.length || !lines[0].trim()) return null;
      var title = lines.shift().trim();
      var html = esc(lines.join("\n").trim()).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      return { title: title, html: html };
    }).filter(Boolean);
  }
  function reportsToText(reports) {
    return (reports || []).map(function (r) {
      var body = String(r.html || "").replace(/<strong>([\s\S]*?)<\/strong>/g, "**$1**")
        .replace(/<[^>]+>/g, "").trim();
      return r.title + "\n" + body;
    }).join("\n---\n");
  }
  $("g-calc").addEventListener("click", function () {
    var tipo = $("g-tipo").value;
    var currentId = $("g-id").value;
    var prev = state.giornali.filter(function (g) {
      return g.tipo === tipo && g.published && g.id !== currentId && g.standings && g.standings.length;
    })[0];
    var results = parseResults($("g-results").value);
    if (!results.length) { msg("g-msg", "Inserisci prima i risultati.", false); return; }
    var tables = {};
    var order = [];
    function ensure(title) {
      if (!tables[title]) { tables[title] = {}; order.push(title); }
      return tables[title];
    }
    if (prev) {
      prev.standings.forEach(function (s) {
        var t = ensure(s.title);
        (s.rows || []).forEach(function (r) { t[r.team] = { team: r.team, points: +r.points || 0, note: "" }; });
      });
    }
    var giornata = $("g-giornata").value.trim().toLowerCase();
    results.forEach(function (r) {
      var title;
      if (r.group) {
        var existing = order.filter(function (t) { return t.toLowerCase().indexOf(r.group.toLowerCase()) >= 0; })[0];
        title = existing || (r.group + (giornata ? " · dopo la " + giornata : ""));
      } else {
        title = order[0] || ("La classifica dopo la " + (giornata || "giornata"));
      }
      var t = ensure(title);
      [r.home, r.away].forEach(function (team) {
        if (!t[team]) t[team] = { team: team, points: 0, note: "" };
      });
      if (r.home_goals > r.away_goals) t[r.home].points += 3;
      else if (r.home_goals < r.away_goals) t[r.away].points += 3;
      else { t[r.home].points += 1; t[r.away].points += 1; }
    });
    // aggiorna i titoli con la giornata corrente
    var standings = order.map(function (title) {
      var newTitle = title;
      if (giornata) {
        if (/dopo la/i.test(title)) newTitle = title.replace(/dopo la.*/i, "dopo la " + giornata);
        else if (tipo === "campionato") newTitle = "La classifica dopo la " + giornata;
      }
      return { title: newTitle,
        rows: Object.values(tables[title]).sort(function (a, b) { return b.points - a.points; }) };
    });
    $("g-standings").value = standingsToText(standings);
    msg("g-msg", "Classifica calcolata" + (prev ? " dalla precedente (" + prev.giornata + ")" : " da zero") +
      ". Controlla i punti e correggi se serve.", true);
  });
  function resetGiornale() {
    $("giornale-form").reset();
    $("g-id").value = "";
    $("g-form-title").textContent = "Nuova edizione del giornale";
    $("g-published").checked = true;
    $("g-add-update").checked = true;
    suggestNumero();
  }
  $("g-reset").addEventListener("click", resetGiornale);
  function editGiornale(id) {
    var g = state.giornali.filter(function (x) { return x.id === id; })[0];
    if (!g) return;
    document.querySelector('[data-tab="giornale"]').click();
    $("g-id").value = g.id;
    $("g-form-title").textContent = "Modifica edizione: " + g.titolo;
    $("g-tipo").value = g.tipo;
    $("g-numero").value = g.numero || "";
    $("g-data").value = g.data || "";
    $("g-giornata").value = g.giornata || "";
    $("g-home-title").value = g.home_title || "";
    $("g-titolo").value = g.titolo || "";
    $("g-sottotitolo").value = g.sottotitolo || "";
    $("g-lead").value = g.lead || "";
    $("g-immagine").value = g.immagine || "";
    $("g-results").value = resultsToText(g.results);
    $("g-standings").value = standingsToText(g.standings);
    $("g-reports").value = reportsToText(g.reports);
    $("g-verdict-title").value = g.verdict_title || "";
    $("g-intro").value = htmlToParagraphs(g.intro_html);
    $("g-verdict").value = htmlToParagraphs(g.verdict_html);
    $("g-published").checked = !!g.published;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function uploadImage(file, id) {
    var ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    var path = "giornali/" + id + "-" + Date.now() + "." + ext;
    return fetch(SUPABASE_URL + "/storage/v1/object/site-media/" + path, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token,
        "Content-Type": file.type || "image/jpeg", "x-upsert": "true" },
      body: file
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error("Caricamento immagine non riuscito: " + t.slice(0, 160)); });
      return SUPABASE_URL + "/storage/v1/object/public/site-media/" + path;
    });
  }
  $("giornale-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var tipo = $("g-tipo").value;
    var numero = parseInt($("g-numero").value, 10) || null;
    var id = $("g-id").value || ((tipo === "torneo" ? "torneo-" : "giornale-") + (numero || slug($("g-giornata").value)));
    var file = $("g-file").files[0];
    var imagePromise = file ? uploadImage(file, id) : Promise.resolve($("g-immagine").value.trim());
    imagePromise.then(function (img) {
      var row = {
        id: id, tipo: tipo, numero: numero,
        giornata: $("g-giornata").value.trim(), data: $("g-data").value || null,
        titolo: $("g-titolo").value.trim(), sottotitolo: $("g-sottotitolo").value.trim(),
        lead: $("g-lead").value.trim(),
        intro_html: paragraphsToHtml($("g-intro").value),
        immagine: img,
        cover_home: (function () { var ex = state.giornali.filter(function (g) { return g.id === id; })[0]; return ex && ex.cover_home && img === ex.immagine ? ex.cover_home : img; })(),
        home_title: $("g-home-title").value.trim(),
        results: parseResults($("g-results").value),
        reports: parseReports($("g-reports").value),
        standings: parseStandings($("g-standings").value),
        verdict_title: $("g-verdict-title").value.trim(),
        verdict_html: paragraphsToHtml($("g-verdict").value, true),
        published: $("g-published").checked,
        sort: $("g-id").value ? (state.giornali.filter(function (g) { return g.id === id; })[0] || {}).sort || 0 : Math.min.apply(null, [0].concat(state.giornali.map(function (g) { return g.sort || 0; }))) - 1,
        updated_at: new Date().toISOString()
      };
      return saveRow("site_giornali", row).then(function () { return row; });
    }).then(function (row) {
      var done = function () {
        msg("g-msg", "Edizione salvata" + (row.published ? " e pubblicata: home, archivio e aggiornamenti sono aggiornati." : " come bozza."), true);
        loadAll();
      };
      if (row.published && $("g-add-update").checked) {
        var tag = row.tipo === "torneo" ? "Torneo dei Rioni" : "Il Giornale";
        var href = row.tipo === "torneo" ? "#torneo-dei-rioni" : "#ultimo-giornale";
        // la notizia in home punta alla sezione del giornale
        href = "index.html" + href;
        addUpdate(row.data || today(), tag, row.giornata + ": " + row.titolo, href).then(done, done);
      } else done();
    }).catch(function (err) { msg("g-msg", "Salvataggio non riuscito: " + err.message, false); });
  });

  /* ---------- Comunicati ---------- */
  function resetComunicato() {
    $("comunicato-form").reset();
    $("c-id").value = "";
    $("c-form-title").textContent = "Nuovo comunicato";
    $("c-data").value = today();
    $("c-published").checked = true;
    $("c-add-update").checked = true;
  }
  $("c-reset").addEventListener("click", resetComunicato);
  function editComunicato(id) {
    var c = state.comunicati.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    document.querySelector('[data-tab="comunicati"]').click();
    $("c-id").value = c.id;
    $("c-form-title").textContent = "Modifica comunicato: " + c.titolo;
    $("c-data").value = c.data || "";
    $("c-label").value = c.label || "";
    $("c-indice").value = c.indice || "";
    $("c-titolo").value = c.titolo || "";
    [1, 2, 3].forEach(function (i) {
      var b = (c.brief || [])[i - 1] || {};
      $("c-b" + i + "l").value = b.label || "";
      $("c-b" + i + "v").value = b.value || "";
    });
    $("c-body").value = /<(ul|ol|div|a)\b/.test(c.body_html || "") ? c.body_html : htmlToParagraphs(c.body_html);
    $("c-published").checked = !!c.published;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  $("comunicato-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var existing = state.comunicati.filter(function (c) { return c.id === $("c-id").value; })[0];
    var numero = existing ? existing.numero
      : Math.max.apply(null, [0].concat(state.comunicati.map(function (c) { return c.numero || 0; }))) + 1;
    var id = $("c-id").value || ("comunicato-" + numero);
    var brief = [1, 2, 3].map(function (i) {
      return { label: $("c-b" + i + "l").value.trim(), value: $("c-b" + i + "v").value.trim() };
    }).filter(function (b) { return b.label && b.value; });
    var row = {
      id: id, numero: numero,
      label: $("c-label").value.trim() || "COMUNICATO UFFICIALE",
      data: $("c-data").value, titolo: $("c-titolo").value.trim(),
      indice: $("c-indice").value.trim(), brief: brief,
      body_html: bodyToHtml($("c-body").value),
      published: $("c-published").checked,
      sort: existing ? existing.sort : 100 - numero,
      updated_at: new Date().toISOString()
    };
    saveRow("site_comunicati", row).then(function () {
      var done = function () {
        msg("c-msg", "Comunicato salvato" + (row.published ? " e pubblicato." : " come bozza."), true);
        loadAll();
      };
      if (row.published && $("c-add-update").checked) {
        addUpdate(row.data, "Comunicato", row.titolo, "comunicati.html#" + id).then(done, done);
      } else done();
    }).catch(function (err) { msg("c-msg", "Salvataggio non riuscito: " + err.message, false); });
  });

  /* ---------- Sezioni albo / regolamento ---------- */
  function loadSection() {
    var key = $("s-key").value;
    var s = state.sections[key];
    $("s-html").value = s ? s.html : "";
    $("s-preview").innerHTML = s ? s.html : "";
  }
  $("s-key").addEventListener("change", loadSection);
  $("s-preview-btn").addEventListener("click", function () {
    $("s-preview").innerHTML = $("s-html").value;
  });
  $("s-save").addEventListener("click", function () {
    var key = $("s-key").value;
    var headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json",
      Authorization: "Bearer " + token,
      Prefer: "return=representation,resolution=merge-duplicates" };
    fetch(SUPABASE_URL + "/rest/v1/site_sections?on_conflict=key", {
      method: "POST", headers: headers,
      body: JSON.stringify({ key: key, titolo: key === "albo" ? "Albo d'oro" : "Regolamento",
        html: $("s-html").value, updated_at: new Date().toISOString() })
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(t.slice(0, 200)); });
      msg("s-msg", "Sezione salvata e pubblicata.", true);
      loadAll();
    }).catch(function (e) { msg("s-msg", "Salvataggio non riuscito: " + e.message, false); });
  });

  /* ---------- Aggiornamenti ---------- */
  function resetUpdate() {
    $("update-form").reset();
    $("u-id").value = "";
    $("u-data").value = today();
  }
  $("u-reset").addEventListener("click", resetUpdate);
  function editUpdate(id) {
    var u = state.updates.filter(function (x) { return x.id === id; })[0];
    if (!u) return;
    $("u-id").value = u.id;
    $("u-data").value = u.data || "";
    $("u-tag").value = u.tag || "Comunicato";
    $("u-href").value = u.href || "";
    $("u-titolo").value = u.titolo || "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  $("update-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var existing = state.updates.filter(function (u) { return u.id === $("u-id").value; })[0];
    var row = {
      id: $("u-id").value || ("update-" + $("u-data").value + "-" + slug($("u-titolo").value)),
      data: $("u-data").value, tag: $("u-tag").value,
      titolo: $("u-titolo").value.trim(), href: $("u-href").value.trim(),
      published: existing ? existing.published : true,
      sort: existing ? existing.sort : -1,
      updated_at: new Date().toISOString()
    };
    saveRow("site_updates", row).then(function () {
      msg("u-msg", "Notizia salvata.", true);
      loadAll();
    }).catch(function (err) { msg("u-msg", err.message, false); });
  });

  /* ---------- Avvio ---------- */
  $("c-data").value = today();
  $("u-data").value = today();
  $("g-data").value = today();
  if (token) {
    verifyAdmin().then(showPanel).catch(function () {
      token = "";
      sessionStorage.removeItem("fc-admin-token");
    });
  }
})();
