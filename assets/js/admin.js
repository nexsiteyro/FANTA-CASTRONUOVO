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

  /* ---------- Identità al momento dell'azione + registro attività ----------
     Il nome si chiede SOLO quando si pubblica/modifica/elimina, mai all'ingresso.
     Nel registro finiscono solo le azioni di scrittura riuscite, niente accessi. */
  var IDENTITY_TEAMS = ["FC Manca", "ACD Allegrettihad", "Bulfaro Spa", "Lukania BS",
    "Cazz che t futt", "Messi Malen FC", "Borgo Castronuovo", "AL-NASK"];
  var identityResolve = null;
  function askIdentity(title, detail, confirmLabel) {
    return new Promise(function (resolve) {
      identityResolve = resolve;
      $("identity-title").textContent = title;
      $("identity-detail").textContent = detail || "";
      $("identity-confirm").textContent = confirmLabel || "Conferma";
      $("identity-msg").className = "admin-msg"; $("identity-msg").textContent = "";
      var input = $("identity-name");
      input.value = localStorage.getItem("fc-admin-name") || "";
      var box = $("identity-teams");
      if (!box.children.length) {
        box.innerHTML = IDENTITY_TEAMS.map(function (t) {
          return '<button type="button" data-identity-team="' + esc(t) + '">' + esc(t) + "</button>";
        }).join("");
        box.querySelectorAll("[data-identity-team]").forEach(function (b) {
          b.addEventListener("click", function () { input.value = b.dataset.identityTeam; input.focus(); });
        });
      }
      $("identity-overlay").hidden = false;
      setTimeout(function () { input.focus(); input.select(); }, 50);
    });
  }
  function closeIdentity(name) {
    $("identity-overlay").hidden = true;
    var r = identityResolve; identityResolve = null;
    if (r) r(name);
  }
  $("identity-confirm").addEventListener("click", function () {
    var name = $("identity-name").value.trim();
    if (!name) { msg("identity-msg", "Scrivi il tuo nome (o tocca la tua squadra) per continuare.", false); return; }
    localStorage.setItem("fc-admin-name", name);
    closeIdentity(name);
  });
  $("identity-cancel").addEventListener("click", function () { closeIdentity(null); });
  $("identity-overlay").addEventListener("click", function (e) {
    if (e.target === this) closeIdentity(null);
  });
  $("identity-name").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); $("identity-confirm").click(); }
    if (e.key === "Escape") closeIdentity(null);
  });
  function logActivity(name, action, section, detail) {
    if (!name) return;
    api("/rest/v1/site_activity_logs", { method: "POST", body: {
      admin_name: name, action: action, section: section || "", detail: detail || ""
    } }).then(function () { loadActivity(); }).catch(function () { /* il registro non blocca mai l'azione */ });
  }
  function fmtWhen(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) +
      ", ore " + d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  }
  function renderActivity(rows) {
    var html = (rows || []).map(function (r) {
      return '<div class="admin-item activity-item"><div><span class="who">' + esc(r.admin_name) +
        '</span> <span class="what">— ' + esc(r.action) +
        (r.detail ? ": <strong>" + esc(r.detail) + "</strong>" : "") +
        (r.section ? " <small>(" + esc(r.section) + ")</small>" : "") +
        '</span></div><div class="when">' + esc(fmtWhen(r.created_at)) + "</div></div>";
    }).join("") || "<p>Nessuna attività registrata per ora. Qui compariranno pubblicazioni, modifiche ed eliminazioni.</p>";
    if ($("activity-list")) $("activity-list").innerHTML = html;
    if ($("simple-activity-list")) $("simple-activity-list").innerHTML = html;
  }
  function loadActivity() {
    if (!token) return Promise.resolve();
    return rest("site_activity_logs", "select=*&order=created_at.desc&limit=100")
      .then(renderActivity)
      .catch(function () {
        var html = "<p>Registro non disponibile in questo momento.</p>";
        if ($("activity-list")) $("activity-list").innerHTML = html;
        if ($("simple-activity-list")) $("simple-activity-list").innerHTML = html;
      });
  }
  if ($("activity-refresh")) $("activity-refresh").addEventListener("click", loadActivity);
  function today() { return new Date().toISOString().slice(0, 10); }
  function slug(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  }
  /* ---------- Testo ricco: round-trip senza perdere la formattazione ----------
     Regola generale: modificare un contenuto non deve schiacciarlo.
     - Se il testo semplice non cambia, si salva l'HTML originale byte per byte.
     - Gli a capo del sorgente HTML sono spazi, NON <br>: diventano <br> solo
       gli a capo espliciti già presenti o scritti dall'admin in un paragrafo.
     - Paragrafi, elenchi, titoli, grassetto/corsivo e link restano; i blocchi
       complessi (tabelle, div con classi, immagini...) sono protetti e, se
       l'admin prova a rimuoverli/alterarli dalla modalità semplice, il
       salvataggio si blocca e rimanda alla modalità avanzata. */
  var richOriginals = {};
  function normalizeSimpleText(text) {
    return String(text || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/)
      .map(function (b) { return b.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).join("\n"); })
      .filter(Boolean).join("\n\n").trim();
  }
  function parseFragment(html) {
    var box = document.createElement("div");
    box.innerHTML = String(html || "");
    return box;
  }
  function inlineToSimple(node) {
    var out = "", ok = true;
    Array.prototype.forEach.call(node.childNodes, function (child) {
      if (!ok) return;
      if (child.nodeType === 3) { out += child.nodeValue.replace(/\s+/g, " "); return; }
      if (child.nodeType !== 1) return;
      var tag = child.tagName.toLowerCase();
      if (tag === "br") { out += "\n"; return; }
      var inner = inlineToSimple(child);
      if (inner === null) { ok = false; return; }
      if (tag === "strong" || tag === "b") out += "**" + inner.trim() + "**";
      else if (tag === "em" || tag === "i") out += "*" + inner.trim() + "*";
      else if (tag === "u") out += "__" + inner.trim() + "__";
      else if (tag === "code") out += "`" + inner.trim() + "`";
      else if (tag === "a") {
        var href = child.getAttribute("href") || "";
        out += href ? "[" + inner.trim() + "](" + href + ")" : inner;
      } else if (tag === "span" && !child.attributes.length) out += inner;
      else ok = false;
    });
    return ok ? out : null;
  }
  function isComplexBlock(el) {
    var tag = el.tagName.toLowerCase();
    if (["table","figure","img","iframe","video","audio","form","pre","hr","section","article"].indexOf(tag) >= 0) return true;
    if (tag === "div" && (el.className || el.id || el.getAttribute("style"))) return true;
    if (el.querySelector("table,figure,img,iframe,video,audio,form,pre,div,section,article")) return true;
    return false;
  }
  function originalBlocks(html) {
    var root = parseFragment(html), blocks = [], protectedCount = 0;
    Array.prototype.forEach.call(root.childNodes, function (node) {
      if (node.nodeType === 3) {
        var t = node.nodeValue.replace(/\s+/g, " ").trim();
        if (t) blocks.push({ type: "p", simple: t, element: null, complex: false });
        return;
      }
      if (node.nodeType !== 1) return;
      var tag = node.tagName.toLowerCase();
      if (tag === "ul" || tag === "ol") {
        var items = [], complex = false;
        Array.prototype.forEach.call(node.children, function (li) {
          if (li.tagName.toLowerCase() !== "li" || isComplexBlock(li)) complex = true;
          var simple = inlineToSimple(li);
          if (simple === null) complex = true;
          items.push(simple === null ? "" : simple.replace(/\s*\n\s*/g, " ").trim());
        });
        if (complex) {
          protectedCount++;
          blocks.push({ type: "protected", simple: "[[BLOCCO ORIGINALE " + protectedCount + " — non modificare questa riga]]", element: node.cloneNode(true), complex: true });
        } else {
          blocks.push({ type: "list", ordered: tag === "ol", items: items,
            simple: items.map(function (x) { return "- " + x; }).join("\n"),
            element: node.cloneNode(true), complex: false });
        }
        return;
      }
      var simple = isComplexBlock(node) ? null : inlineToSimple(node);
      if (simple === null) {
        protectedCount++;
        blocks.push({ type: "protected", simple: "[[BLOCCO ORIGINALE " + protectedCount + " — non modificare questa riga]]", element: node.cloneNode(true), complex: true });
        return;
      }
      simple = simple.split("\n").map(function (l) { return l.replace(/[ \t]+/g, " ").trim(); }).filter(Boolean).join("\n");
      if (!simple) return;
      var type = /^h[2-6]$/.test(tag) ? "heading" : tag === "blockquote" ? "quote" : "p";
      var prefix = type === "heading" ? (tag === "h2" ? "## " : "### ") : type === "quote" ? "> " : "";
      blocks.push({ type: type, tag: tag, simple: prefix + simple, element: node.cloneNode(true), complex: false });
    });
    return blocks;
  }
  function htmlToParagraphs(html) {
    if (!String(html || "").trim()) return "";
    return originalBlocks(html).map(function (b) { return b.simple; }).join("\n\n");
  }
  function inlineFromSimple(text, originalElement) {
    var links = {};
    if (originalElement) Array.prototype.forEach.call(originalElement.querySelectorAll("a[href]"), function (a) {
      if (!links[a.getAttribute("href")]) links[a.getAttribute("href")] = a;
    });
    function render(raw) {
      var token = /(\*\*[\s\S]+?\*\*|__[\s\S]+?__|\*[^*\n]+?\*|`[^`\n]+?`|\[[^\]\n]+?\]\([^)\s]+?\))/g;
      var out = "", last = 0, m;
      while ((m = token.exec(raw))) {
        out += esc(raw.slice(last, m.index));
        var part = m[0];
        if (part.indexOf("**") === 0) out += "<strong>" + render(part.slice(2, -2)) + "</strong>";
        else if (part.indexOf("__") === 0) out += "<u>" + render(part.slice(2, -2)) + "</u>";
        else if (part.charAt(0) === "*") out += "<em>" + render(part.slice(1, -1)) + "</em>";
        else if (part.charAt(0) === "`") out += "<code>" + esc(part.slice(1, -1)) + "</code>";
        else {
          var link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
          var original = links[link[2]];
          var attrs = "";
          if (original) Array.prototype.forEach.call(original.attributes, function (a) {
            if (a.name.toLowerCase().indexOf("on") !== 0) attrs += " " + a.name + '="' + esc(a.value) + '"';
          });
          else attrs = ' href="' + esc(link[2]) + '"';
          out += "<a" + attrs + ">" + render(link[1]) + "</a>";
        }
        last = m.index + part.length;
      }
      return out + esc(raw.slice(last));
    }
    return String(text || "").split("\n").map(function (line) { return render(line.trim()); }).join("<br>");
  }
  function editedBlocks(text) {
    return normalizeSimpleText(text).split(/\n\n+/).filter(Boolean).map(function (block) {
      var lines = block.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
      if (lines.length && lines.every(function (l) { return l.indexOf("- ") === 0; })) {
        return { type: "list", items: lines.map(function (l) { return l.slice(2).trim(); }), simple: block };
      }
      if (/^#{2,3}\s+/.test(block)) return { type: "heading", tag: block.indexOf("### ") === 0 ? "h3" : "h2", simple: block };
      if (lines.length && lines.every(function (l) { return l.indexOf("> ") === 0; })) return { type: "quote", simple: block };
      if (/^\[\[BLOCCO ORIGINALE \d+/.test(block)) return { type: "protected", simple: block };
      return { type: "p", simple: block };
    });
  }
  function blockTextWithoutPrefix(block) {
    if (block.type === "heading") return block.simple.replace(/^#{2,3}\s+/, "");
    if (block.type === "quote") return block.simple.split("\n").map(function (l) { return l.replace(/^>\s?/, ""); }).join("\n");
    return block.simple;
  }
  function preservingHtml(text, originalHtml, options) {
    options = options || {};
    var cleanText = normalizeSimpleText(text);
    if (!cleanText) return "";
    if (/<(p|ul|ol|div|table|h[2-6])[\s>]/i.test(cleanText)) return String(text).trim();
    var original = String(originalHtml || "");
    if (original && cleanText === normalizeSimpleText(htmlToParagraphs(original))) return original;
    var before = original ? originalBlocks(original) : [];
    var after = editedBlocks(cleanText);
    var used = {}, pairs = new Array(after.length);
    after.forEach(function (block, i) {
      for (var j = 0; j < before.length; j++) {
        if (!used[j] && before[j].simple === block.simple) { used[j] = true; pairs[i] = before[j]; break; }
      }
    });
    var freeBefore = before.filter(function (_, j) { return !used[j]; });
    var freeAfter = after.map(function (b, i) { return i; }).filter(function (i) { return !pairs[i]; });
    var protectedMissing = freeBefore.some(function (b) { return b.complex; });
    if (protectedMissing) {
      throw new Error("Questo contenuto contiene un blocco con formattazione speciale (tabella, riquadro o immagine) che la modalità semplice non può modificare senza rischiare di rovinarlo. Non ho salvato nulla: usa la modalità avanzata oppure lascia invariata la riga «BLOCCO ORIGINALE».");
    }
    freeAfter.forEach(function (afterIndex, pos) {
      var candidate = freeBefore[pos];
      if (candidate && (candidate.type === after[afterIndex].type ||
          (candidate.type === "p" && after[afterIndex].type === "p"))) pairs[afterIndex] = candidate;
    });
    return after.map(function (block, i) {
      var source = pairs[i];
      if (source && source.simple === block.simple && source.element) return source.element.outerHTML;
      if (block.type === "protected") {
        throw new Error("Riga «BLOCCO ORIGINALE» non riconosciuta: non ho salvato nulla per non perdere la formattazione. Ricarica la pagina o usa la modalità avanzata.");
      }
      if (block.type === "list") {
        var list = source && source.element && /^(UL|OL)$/.test(source.element.tagName)
          ? source.element.cloneNode(false) : document.createElement(source && source.ordered ? "ol" : "ul");
        block.items.forEach(function (item, itemIndex) {
          var oldLi = source && source.element ? source.element.children[itemIndex] : null;
          var li = oldLi ? oldLi.cloneNode(false) : document.createElement("li");
          li.innerHTML = inlineFromSimple(item, oldLi);
          list.appendChild(li);
        });
        return list.outerHTML;
      }
      var tag = block.type === "heading" ? block.tag : block.type === "quote" ? "blockquote" : "p";
      var el = source && source.element && source.type === block.type
        ? source.element.cloneNode(false) : document.createElement(tag);
      if (options.verdict && i > 0 && !source && !el.getAttribute("style")) el.setAttribute("style", "margin-top:10px");
      el.innerHTML = inlineFromSimple(blockTextWithoutPrefix(block), source && source.element);
      return el.outerHTML;
    }).join("\n");
  }
  function setRichField(id, html) {
    richOriginals[id] = String(html || "");
    $(id).value = htmlToParagraphs(html);
  }
  function clearRichField(id) { richOriginals[id] = ""; if ($(id)) $(id).value = ""; }
  function richFieldHtml(id, options) {
    return preservingHtml($(id).value, richOriginals[id] || "", options);
  }
  function paragraphsToHtml(text, verdict) { return preservingHtml(text, "", { verdict: !!verdict }); }
  function bodyToHtml(text) { return preservingHtml(text, ""); }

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
      if (btn.dataset.tab === "registro") loadActivity();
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
      loadActivity();
      loadSection();
      suggestNumero();
      if (!sgEditingId && !$("sg-titolo").value) resetSimpleGiornale();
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
    if (typeof renderSimpleLists === "function") renderSimpleLists();
  }
  function bindListButtons() {
    document.querySelectorAll("[data-edit-g]").forEach(function (b) {
      b.addEventListener("click", function () { editGiornale(b.dataset.editG); });
    });
    document.querySelectorAll("[data-del-g]").forEach(function (b) {
      b.addEventListener("click", function () {
        var g = state.giornali.filter(function (x) { return x.id === b.dataset.delG; })[0] || {};
        askIdentity("Chi sta eliminando?", "Stai per eliminare il giornale \u00ab" + (g.titolo || "") + "\u00bb (" + (g.giornata || "") + ").", "Conferma ed elimina")
          .then(function (name) {
            if (!name) return;
            deleteRow("site_giornali", b.dataset.delG).then(loadAll)
              .then(function () { msg("a-msg", "Edizione eliminata.", true);
                logActivity(name, "Giornale eliminato", "Archivio", (g.titolo || "") + " · " + (g.giornata || "")); })
              .catch(function (e) { msg("a-msg", e.message, false); });
          });
      });
    });
    document.querySelectorAll("[data-edit-c]").forEach(function (b) {
      b.addEventListener("click", function () { editComunicato(b.dataset.editC); });
    });
    document.querySelectorAll("[data-del-c]").forEach(function (b) {
      b.addEventListener("click", function () {
        var c = state.comunicati.filter(function (x) { return x.id === b.dataset.delC; })[0] || {};
        askIdentity("Chi sta eliminando?", "Stai per eliminare il comunicato \u00ab" + (c.titolo || "") + "\u00bb.", "Conferma ed elimina")
          .then(function (name) {
            if (!name) return;
            deleteRow("site_comunicati", b.dataset.delC).then(loadAll)
              .then(function () { logActivity(name, "Comunicato eliminato", "Comunicati", c.titolo || ""); })
              .catch(function (e) { msg("c-msg", e.message, false); });
          });
      });
    });
    document.querySelectorAll("[data-edit-u]").forEach(function (b) {
      b.addEventListener("click", function () { editUpdate(b.dataset.editU); });
    });
    document.querySelectorAll("[data-del-u]").forEach(function (b) {
      b.addEventListener("click", function () {
        var u = state.updates.filter(function (x) { return x.id === b.dataset.delU; })[0] || {};
        askIdentity("Chi sta eliminando?", "Stai per eliminare la notizia \u00ab" + (u.titolo || "") + "\u00bb.", "Conferma ed elimina")
          .then(function (name) {
            if (!name) return;
            deleteRow("site_updates", b.dataset.delU).then(loadAll)
              .then(function () { logActivity(name, "Notizia eliminata", "Notizie home", u.titolo || ""); })
              .catch(function (e) { msg("u-msg", e.message, false); });
          });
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
  function parseReports(text, results) {
    var raw = String(text || "");
    if (raw.indexOf("\n---") < 0 && results && results.length > 1) {
      var paras = raw.split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (paras.length > 1) {
        return paras.map(function (para, i) {
          var r = results[i];
          var title = r ? (r.home + " " + r.home_goals + "-" + r.away_goals + " " + r.away) : ("Partita " + (i + 1));
          var lines = para.split("\n");
          if (lines.length > 1 && lines[0].trim().length <= 90) { title = lines.shift().trim(); para = lines.join("\n").trim(); }
          return { title: title, html: esc(para).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>") };
        });
      }
    }
    return raw.split(/\n---\n/).map(function (block) {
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
    $("g-autore").value = localStorage.getItem("fc-giornale-autore") || "";
    richOriginals["g-intro"] = ""; richOriginals["g-verdict"] = "";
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
    $("g-autore").value = g.autore || localStorage.getItem("fc-giornale-autore") || "";
    $("g-lead").value = g.lead || "";
    $("g-immagine").value = g.immagine || "";
    $("g-results").value = resultsToText(g.results);
    $("g-standings").value = standingsToText(g.standings);
    $("g-reports").value = reportsToText(g.reports);
    $("g-verdict-title").value = g.verdict_title || "";
    setRichField("g-intro", g.intro_html);
    setRichField("g-verdict", g.verdict_html);
    $("g-published").checked = !!g.published;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function fileToJpegBase64(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var maxW = 1600;
        var scale = Math.min(1, maxW / img.naturalWidth);
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.88).split(",")[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Immagine non leggibile.")); };
      img.src = url;
    });
  }
  // Copertina su GitHub (giornale-ultima.jpg + copia archivio) tramite Edge
  // Function: la chiave GitHub resta lato server. Se GitHub non risponde,
  // ripiega sullo Storage Supabase senza perdere il salvataggio.
  function uploadCover(file, id, tipo, numero) {
    if (!numero) return uploadImage(file, id).then(function (u) { return { immagine: u, cover_home: u, via: "supabase" }; });
    return fileToJpegBase64(file).then(function (b64) {
      return fetch(SUPABASE_URL + "/functions/v1/github-cover", {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: tipo, numero: numero, contentType: "image/jpeg", imageBase64: b64 })
      });
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok || !d.ok) throw new Error(d.error || ("GitHub HTTP " + r.status));
        return { immagine: d.immagine, cover_home: d.cover_home, via: "github" };
      });
    }).catch(function (err) {
      return uploadImage(file, id).then(function (u) {
        return { immagine: u, cover_home: u, via: "supabase", githubError: err.message };
      });
    });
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
    var editing = !!$("g-id").value, published = $("g-published").checked;
    if (published && !$("g-autore").value.trim()) {
      msg("g-msg", "Manca l'autore del giornale: scrivi chi ha scritto questa edizione prima di pubblicarla.", false);
      $("g-autore").scrollIntoView({ behavior: "smooth", block: "center" });
      $("g-autore").focus();
      return;
    }
    askIdentity(editing ? "Chi sta modificando?" : published ? "Chi sta pubblicando?" : "Chi sta salvando?",
      (editing ? "Stai per salvare le modifiche al giornale \u00ab" : published ? "Stai per pubblicare il giornale \u00ab" : "Stai per salvare come bozza il giornale \u00ab") +
        $("g-titolo").value.trim() + "\u00bb (" + $("g-giornata").value.trim() + ").",
      editing ? "Conferma e salva" : published ? "Conferma e pubblica" : "Conferma e salva bozza")
      .then(function (name) { if (name) doSaveGiornale(name); });
  });
  function doSaveGiornale(adminName) {
    var editing = !!$("g-id").value;
    var tipo = $("g-tipo").value;
    var numero = parseInt($("g-numero").value, 10) || null;
    var id = $("g-id").value || ((tipo === "torneo" ? "torneo-" : "giornale-") + (numero || slug($("g-giornata").value)));
    var file = $("g-file").files[0];
    var coverInfo = null;
    var imagePromise = file ? uploadCover(file, id, tipo, numero).then(function (c) { coverInfo = c; return c.immagine; })
      : Promise.resolve($("g-immagine").value.trim());
    imagePromise.then(function (img) {
      var row = {
        id: id, tipo: tipo, numero: numero,
        giornata: $("g-giornata").value.trim(), data: $("g-data").value || null,
        titolo: $("g-titolo").value.trim(), sottotitolo: $("g-sottotitolo").value.trim(),
        autore: $("g-autore").value.trim() || null,
        lead: $("g-lead").value.trim(),
        intro_html: richFieldHtml("g-intro"),
        immagine: img,
        cover_home: coverInfo ? coverInfo.cover_home : (function () { var ex = state.giornali.filter(function (g) { return g.id === id; })[0]; return ex && ex.cover_home && img === ex.immagine ? ex.cover_home : img; })(),
        home_title: $("g-home-title").value.trim(),
        results: parseResults($("g-results").value),
        reports: parseReports($("g-reports").value, parseResults($("g-results").value)),
        standings: parseStandings($("g-standings").value),
        verdict_title: $("g-verdict-title").value.trim(),
        verdict_html: richFieldHtml("g-verdict", { verdict: true }),
        published: $("g-published").checked,
        sort: $("g-id").value ? (state.giornali.filter(function (g) { return g.id === id; })[0] || {}).sort || 0 : Math.min.apply(null, [0].concat(state.giornali.map(function (g) { return g.sort || 0; }))) - 1,
        updated_at: new Date().toISOString()
      };
      if (row.autore) localStorage.setItem("fc-giornale-autore", row.autore);
      return saveRow("site_giornali", row).then(function () { return row; });
    }).then(function (row) {
      var done = function () {
        msg("g-msg", "Edizione salvata" + (row.published ? " e pubblicata: home, archivio e aggiornamenti sono aggiornati." : " come bozza.") +
          (coverInfo && coverInfo.via === "github" ? " Copertina caricata su GitHub (ultima edizione aggiornata)." :
           coverInfo && coverInfo.githubError ? " Attenzione: copertina salvata su Supabase perché GitHub non ha risposto (" + coverInfo.githubError + "). Controlla la chiave GitHub." : ""), true);
        logActivity(adminName, editing ? "Giornale modificato" : row.published ? "Giornale pubblicato" : "Bozza giornale salvata",
          "Giornale", row.titolo + " · " + row.giornata + (row.autore ? " · autore: " + row.autore : "") + (row.published ? "" : " (bozza)") +
          (coverInfo && coverInfo.via === "github" ? " · copertina su GitHub" :
           coverInfo && coverInfo.githubError ? " · copertina su Supabase (GitHub non raggiungibile)" : ""));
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
  }

  /* ---------- Comunicati ---------- */
  function resetComunicato() {
    $("comunicato-form").reset();
    $("c-id").value = "";
    $("c-form-title").textContent = "Nuovo comunicato";
    $("c-data").value = today();
    $("c-published").checked = true;
    $("c-add-update").checked = true;
    richOriginals["c-body"] = "";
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
    setRichField("c-body", c.body_html);
    $("c-published").checked = !!c.published;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  $("comunicato-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var editing = !!$("c-id").value, published = $("c-published").checked;
    askIdentity(editing ? "Chi sta modificando?" : published ? "Chi sta pubblicando?" : "Chi sta salvando?",
      (editing ? "Stai per salvare le modifiche al comunicato \u00ab" : published ? "Stai per pubblicare il comunicato \u00ab" : "Stai per salvare come bozza il comunicato \u00ab") +
        $("c-titolo").value.trim() + "\u00bb.",
      editing ? "Conferma e salva" : published ? "Conferma e pubblica" : "Conferma e salva bozza")
      .then(function (name) { if (name) doSaveComunicato(name); });
  });
  function doSaveComunicato(adminName) {
    var editing = !!$("c-id").value;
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
      body_html: richFieldHtml("c-body"),
      published: $("c-published").checked,
      sort: existing ? existing.sort : 100 - numero,
      updated_at: new Date().toISOString()
    };
    saveRow("site_comunicati", row).then(function () {
      var done = function () {
        msg("c-msg", "Comunicato salvato" + (row.published ? " e pubblicato." : " come bozza."), true);
        logActivity(adminName, editing ? "Comunicato modificato" : row.published ? "Comunicato pubblicato" : "Bozza comunicato salvata",
          "Comunicati", row.titolo + (row.published ? "" : " (bozza)"));
        loadAll();
      };
      if (row.published && $("c-add-update").checked) {
        addUpdate(row.data, "Comunicato", row.titolo, "comunicati.html#" + id).then(done, done);
      } else done();
    }).catch(function (err) { msg("c-msg", "Salvataggio non riuscito: " + err.message, false); });
  }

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
    askIdentity("Chi sta modificando?", "Stai per salvare le modifiche a " + (key === "albo" ? "l'albo d'oro" : "il regolamento") + ".", "Conferma e salva")
      .then(function (name) { if (name) doSaveSectionAdvanced(key, name); });
  });
  function doSaveSectionAdvanced(key, adminName) {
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
      logActivity(adminName, key === "albo" ? "Albo aggiornato" : "Regolamento modificato",
        key === "albo" ? "Albo d'oro" : "Regolamento", "Modifica da modalità avanzata");
      loadAll();
    }).catch(function (e) { msg("s-msg", "Salvataggio non riuscito: " + e.message, false); });
  }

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
    var editing = !!$("u-id").value;
    askIdentity(editing ? "Chi sta modificando?" : "Chi sta pubblicando?",
      (editing ? "Stai per salvare le modifiche alla notizia \u00ab" : "Stai per pubblicare la notizia \u00ab") + $("u-titolo").value.trim() + "\u00bb in home.",
      editing ? "Conferma e salva" : "Conferma e pubblica")
      .then(function (name) { if (name) doSaveUpdate(name); });
  });
  function doSaveUpdate(adminName) {
    var editing = !!$("u-id").value;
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
      logActivity(adminName, editing ? "Notizia modificata" : "Notizia pubblicata", "Notizie home", row.titolo);
      loadAll();
    }).catch(function (err) { msg("u-msg", err.message, false); });
  }


  /* ================= MODALITÀ SEMPLICE ================= */
  var TEAMS = ["FC Manca", "ACD Allegrettihad", "Bulfaro Spa", "Lukania BS",
    "Cazz che t futt", "Messi Malen FC", "Borgo Castronuovo", "AL-NASK"];
  var GROUPS = { "Gruppo A": ["FC Manca", "Messi Malen FC", "Bulfaro Spa", "Cazz che t futt"],
                 "Gruppo B": ["ACD Allegrettihad", "Lukania BS", "Borgo Castronuovo", "AL-NASK"] };
  var ORDINALI = ["", "Prima", "Seconda", "Terza", "Quarta", "Quinta", "Sesta", "Settima",
    "Ottava", "Nona", "Decima", "Undicesima", "Dodicesima", "Tredicesima", "Quattordicesima",
    "Quindicesima", "Sedicesima", "Diciassettesima", "Diciottesima", "Diciannovesima",
    "Ventesima", "Ventunesima", "Ventiduesima", "Ventitreesima", "Ventiquattresima",
    "Venticinquesima", "Ventiseiesima", "Ventisettesima", "Ventottesima", "Ventinovesima",
    "Trentesima", "Trentunesima", "Trentaduesima", "Trentatreesima", "Trentaquattresima",
    "Trentacinquesima", "Trentaseiesima", "Trentasettesima", "Trentottesima", "Trentanovesima", "Quarantesima"];
  var sgTipo = "campionato", alboTipo = "campionato", sgEditingId = "";

  function ordinal(n) { return ORDINALI[n] ? ORDINALI[n] + " giornata" : "Giornata " + n; }
  function showSimple(name) {
    document.querySelectorAll(".simple-screen").forEach(function (s) {
      s.classList.toggle("active", s.id === "simple-" + name);
    });
    if (name === "registro") loadActivity();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  document.querySelectorAll("[data-simple-go]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (b.dataset.simpleGo === "giornale" && !sgEditingId) resetSimpleGiornale();
      showSimple(b.dataset.simpleGo);
    });
  });
  $("advanced-toggle").addEventListener("change", function () {
    var adv = this.checked;
    $("advanced-wrap").hidden = !adv;
    $("simple-wrap").hidden = adv;
    if (!adv) showSimple("home");
  });
  function successHtml(text, href) {
    return '<div class="success-box"><div class="big">✅ ' + esc(text) + '</div>' +
      (href ? '<p><a href="' + esc(href) + '" target="_blank" rel="noopener"><strong>Vedi sul sito →</strong></a></p>' : "") + "</div>";
  }
  function setMsgHtml(id, html, ok) {
    var el = $(id); el.innerHTML = html; el.className = "admin-msg " + (ok ? "ok" : "err");
  }

  /* ----- Giornale guidato ----- */
  function teamOptions(selected) {
    return TEAMS.map(function (t) {
      return '<option' + (t === selected ? " selected" : "") + ">" + esc(t) + "</option>";
    }).join("");
  }
  function buildMatches(tipo, existing) {
    var box = $("sg-matches"), html = "";
    var rows = existing && existing.length ? existing : null;
    function row(i, group, home, away, hg, ag) {
      return '<div class="match-row" data-match="' + i + '" data-group="' + esc(group || "") + '">' +
        '<div class="match-grid">' +
        '<select data-m-home aria-label="Squadra di casa">' + teamOptions(home) + "</select>" +
        '<input data-m-hg type="number" min="0" max="30" inputmode="numeric" value="' + (hg == null ? 0 : hg) + '" aria-label="Gol casa">' +
        '<span class="match-dash">–</span>' +
        '<input data-m-ag type="number" min="0" max="30" inputmode="numeric" value="' + (ag == null ? 0 : ag) + '" aria-label="Gol ospite">' +
        '<select data-m-away aria-label="Squadra ospite">' + teamOptions(away) + "</select>" +
        "</div></div>";
    }
    if (rows) {
      var lastGroup = null;
      rows.forEach(function (r, i) {
        if (r.group && r.group !== lastGroup) { lastGroup = r.group; html += '<div class="match-group">' + esc(r.group) + "</div>"; }
        html += row(i, r.group, r.home, r.away, r.home_goals, r.away_goals);
      });
    } else if (tipo === "torneo") {
      var i = 0;
      Object.keys(GROUPS).forEach(function (g) {
        html += '<div class="match-group">' + esc(g) + "</div>";
        var t = GROUPS[g];
        html += row(i++, g, t[0], t[1]); html += row(i++, g, t[2], t[3]);
      });
    } else {
      for (var j = 0; j < 4; j++) html += row(j, "", TEAMS[j * 2], TEAMS[j * 2 + 1]);
    }
    box.innerHTML = html;
    box.querySelectorAll("select,input").forEach(function (el) {
      el.addEventListener("change", updateStandingsPreview);
      el.addEventListener("input", updateStandingsPreview);
    });
    updateStandingsPreview();
  }
  function simpleResults() {
    return Array.prototype.map.call(document.querySelectorAll("#sg-matches .match-row"), function (r) {
      return { group: r.dataset.group || "",
        home: r.querySelector("[data-m-home]").value,
        away: r.querySelector("[data-m-away]").value,
        home_goals: parseInt(r.querySelector("[data-m-hg]").value, 10) || 0,
        away_goals: parseInt(r.querySelector("[data-m-ag]").value, 10) || 0 };
    });
  }
  function computeStandings(tipo, results, excludeId, giornata) {
    var prev = state.giornali.filter(function (g) {
      return g.tipo === tipo && g.published && g.id !== excludeId && g.standings && g.standings.length;
    })[0];
    var tables = {}, order = [];
    function ensure(title) { if (!tables[title]) { tables[title] = {}; order.push(title); } return tables[title]; }
    if (prev) prev.standings.forEach(function (s) {
      var t = ensure(s.title);
      (s.rows || []).forEach(function (r) { t[r.team] = { team: r.team, points: +r.points || 0, note: r.note || "" }; });
    });
    results.forEach(function (r) {
      var title;
      if (r.group) {
        title = order.filter(function (t) { return t.toLowerCase().indexOf(r.group.toLowerCase()) >= 0; })[0]
          || (r.group + " · dopo la " + giornata.toLowerCase());
      } else title = order[0] || ("La classifica dopo la " + giornata.toLowerCase());
      var t = ensure(title);
      [r.home, r.away].forEach(function (team) { if (!t[team]) t[team] = { team: team, points: 0, note: "" }; });
      if (r.home_goals > r.away_goals) t[r.home].points += 3;
      else if (r.home_goals < r.away_goals) t[r.away].points += 3;
      else { t[r.home].points += 1; t[r.away].points += 1; }
    });
    return order.map(function (title) {
      var newTitle = title;
      if (/dopo la/i.test(title)) newTitle = title.replace(/dopo la.*/i, "dopo la " + giornata.toLowerCase());
      else if (tipo === "campionato") newTitle = "La classifica dopo la " + giornata.toLowerCase();
      return { title: newTitle, rows: Object.values(tables[title]).sort(function (a, b) { return b.points - a.points; }) };
    });
  }
  function updateStandingsPreview() {
    var results = simpleResults();
    var seen = {}, dup = [];
    results.forEach(function (r) {
      [r.home, r.away].forEach(function (t) { if (seen[t]) dup.push(t); seen[t] = true; });
      if (r.home === r.away) dup.push(r.home);
    });
    var warn = $("sg-match-warn");
    if (dup.length) { warn.textContent = "⚠️ Controlla le squadre: " + dup[0] + " compare più di una volta."; warn.style.display = "block"; }
    else warn.style.display = "none";
    var standings = computeStandings(sgTipo, results, sgEditingId, $("sg-giornata").value || "giornata");
    $("sg-standings-preview").innerHTML = standings.map(function (s) {
      return "<h4>" + esc(s.title) + "</h4><table>" + s.rows.map(function (r, i) {
        return "<tr><td>" + (i + 1) + "</td><td>" + esc(r.team) + '</td><td class="pts">' + r.points + "</td></tr>";
      }).join("") + "</table>";
    }).join("");
    return standings;
  }
  function nextNumero(tipo) {
    var nums = state.giornali.filter(function (g) { return g.tipo === tipo && g.numero; })
      .map(function (g) { return g.numero; });
    return nums.length ? Math.max.apply(null, nums) + 1 : 1;
  }
  function resetSimpleGiornale() {
    sgEditingId = "";
    $("sg-title").textContent = "📰 Pubblica il giornale";
    $("sg-numero").value = nextNumero(sgTipo);
    $("sg-data").value = today();
    $("sg-giornata").value = ordinal(+$("sg-numero").value);
    $("sg-titolo").value = ""; $("sg-sottotitolo").value = "";
    $("sg-autore").value = localStorage.getItem("fc-giornale-autore") || "";
    $("sg-lead").value = ""; $("sg-reports").value = ""; $("sg-verdict").value = "";
    $("sg-file").value = ""; $("sg-cover-preview").hidden = true;
    $("sg-cover-text").textContent = "📷 Tocca qui per caricare la copertina";
    $("sg-msg").className = "admin-msg"; $("sg-msg").textContent = "";
    buildMatches(sgTipo);
    goWizard(1);
  }
  function goWizard(n) {
    document.querySelectorAll("[data-wiz-step]").forEach(function (s) {
      s.classList.toggle("active", +s.dataset.wizStep === n);
    });
    document.querySelectorAll("[data-wiz-dot]").forEach(function (s) {
      s.classList.toggle("active", +s.dataset.wizDot === n);
    });
    if (n === 2) updateStandingsPreview();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  document.querySelectorAll("[data-wiz-next]").forEach(function (b) {
    b.addEventListener("click", function () {
      var n = +b.dataset.wizNext;
      if (n === 2 && !$("sg-titolo").value.trim()) {
        $("sg-titolo").value = $("sg-giornata").value.trim() + ": risultati e classifica";
      }
      goWizard(n);
    });
  });
  document.querySelectorAll("[data-sg-tipo]").forEach(function (b) {
    b.addEventListener("click", function () {
      sgTipo = b.dataset.sgTipo;
      document.querySelectorAll("[data-sg-tipo]").forEach(function (x) { x.classList.toggle("active", x === b); });
      if (!sgEditingId) {
        $("sg-numero").value = nextNumero(sgTipo);
        $("sg-giornata").value = ordinal(+$("sg-numero").value);
      }
      buildMatches(sgTipo);
    });
  });
  $("sg-numero").addEventListener("change", function () {
    if (!sgEditingId) $("sg-giornata").value = ordinal(+this.value || 1);
  });
  $("sg-file").addEventListener("change", function () {
    var f = this.files[0];
    if (!f) return;
    var img = $("sg-cover-preview");
    img.src = URL.createObjectURL(f); img.hidden = false;
    $("sg-cover-text").textContent = "✅ Copertina scelta: " + f.name + " (tocca per cambiarla)";
  });
  function generateText() {
    var results = simpleResults();
    var giornata = $("sg-giornata").value.trim() || "giornata";
    var standings = computeStandings(sgTipo, results, sgEditingId, giornata);
    var wins = results.filter(function (r) { return r.home_goals !== r.away_goals; });
    var draws = results.length - wins.length;
    var goals = results.reduce(function (a, r) { return a + r.home_goals + r.away_goals; }, 0);
    var leader = standings.length && standings[0].rows.length ? standings[0].rows[0] : null;
    var comp = sgTipo === "torneo" ? "Torneo dei Rioni" : "Fanta Castronuovo";
    $("sg-lead").value = "La " + giornata.toLowerCase() + " del " + comp + " regala " + goals +
      " gol in " + results.length + " partite" + (draws ? ", con " + draws + (draws === 1 ? " pareggio" : " pareggi") : " e nessuna divisione della posta") +
      (wins.length ? ". " + wins.map(function (r) {
        var w = r.home_goals > r.away_goals ? r.home : r.away;
        var l = r.home_goals > r.away_goals ? r.away : r.home;
        return w + " supera " + l + " " + Math.max(r.home_goals, r.away_goals) + "-" + Math.min(r.home_goals, r.away_goals);
      }).join(", ") + "." : ".") +
      (leader ? " In classifica comanda " + leader.team + " a quota " + leader.points + " punti." : "");
    $("sg-reports").value = results.map(function (r) {
      var title, body;
      if (r.home_goals === r.away_goals) {
        title = r.home + " e " + r.away + " si dividono la posta: " + r.home_goals + "-" + r.away_goals;
        body = "**Un punto a testa.** " + r.home + " e " + r.away + " chiudono sul " + r.home_goals + "-" + r.away_goals +
          ": una sfida equilibrata che muove la classifica di entrambe, senza però dare la spinta decisiva a nessuna delle due.";
      } else {
        var w = r.home_goals > r.away_goals ? r.home : r.away;
        var l = r.home_goals > r.away_goals ? r.away : r.home;
        var diff = Math.abs(r.home_goals - r.away_goals);
        title = w + " batte " + l + " " + r.home_goals + "-" + r.away_goals;
        body = "**Tre punti pesanti per " + w + ".** " + (diff >= 3 ? "Successo netto e senza discussioni" :
          diff === 2 ? "Vittoria convincente" : "Vittoria di misura, sofferta fino alla fine") +
          " contro " + l + ", che esce a mani vuote da questa " + giornata.toLowerCase() +
          ". Un risultato che pesa sulla classifica e sulle ambizioni di entrambe le squadre.";
      }
      return title + "\n" + body;
    }).join("\n---\n");
    var verdict = [];
    if (leader) {
      var second = standings[0].rows[1];
      verdict.push("Al termine della " + giornata.toLowerCase() + " è " + leader.team + " a guardare tutti dall'alto con " +
        leader.points + " punti" + (second ? ", davanti a " + second.team + " fermo a " + second.points : "") + ".");
      var last = standings[0].rows[standings[0].rows.length - 1];
      if (last && last.team !== leader.team) verdict.push("In coda resta " + last.team + " a quota " + last.points +
        ": serve una svolta per rientrare nella corsa.");
    }
    verdict.push("Il " + comp + " entra sempre più nel vivo: ogni partita può cambiare gli equilibri e nessuno può permettersi passi falsi.");
    $("sg-verdict").value = verdict.join("\n\n");
    richOriginals["sg-verdict"] = "";
    msg("sg-msg", "Testo generato dai risultati: leggilo, correggilo se vuoi, poi pubblica.", true);
  }
  $("sg-generate").addEventListener("click", generateText);
  function syncSimpleToAdvanced(publish) {
    if (sgEditingId) editGiornale(sgEditingId); else resetGiornale();
    $("g-tipo").value = sgTipo;
    $("g-numero").value = $("sg-numero").value;
    $("g-data").value = $("sg-data").value || today();
    $("g-giornata").value = $("sg-giornata").value;
    $("g-titolo").value = $("sg-titolo").value;
    $("g-home-title").value = $("sg-titolo").value.toUpperCase();
    $("g-sottotitolo").value = $("sg-sottotitolo").value;
    $("g-autore").value = $("sg-autore").value;
    $("g-lead").value = $("sg-lead").value;
    var results = simpleResults();
    $("g-results").value = resultsToText(results);
    $("g-standings").value = standingsToText(computeStandings(sgTipo, results, sgEditingId, $("sg-giornata").value || "giornata"));
    $("g-reports").value = $("sg-reports").value;
    $("g-verdict-title").value = "Il punto sulla " + ($("sg-giornata").value || "giornata").toLowerCase();
    $("g-verdict").value = $("sg-verdict").value;
    richOriginals["g-verdict"] = richOriginals["sg-verdict"] || richOriginals["g-verdict"] || "";
    $("g-published").checked = publish;
    $("g-add-update").checked = publish;
    var f = $("sg-file").files[0];
    if (f) {
      try { var dt = new DataTransfer(); dt.items.add(f); $("g-file").files = dt.files; } catch (e) {}
    }
  }
  function submitSimpleGiornale(publish) {
    if (!$("sg-titolo").value.trim()) { msg("sg-msg", "Manca il titolo: torna al passo 1.", false); goWizard(1); return; }
    if (publish && !$("sg-autore").value.trim()) {
      msg("sg-msg", "Manca l'autore del giornale: scrivi chi ha scritto questa edizione, poi premi di nuovo Pubblica.", false);
      $("sg-autore").scrollIntoView({ behavior: "smooth", block: "center" });
      $("sg-autore").focus();
      return;
    }
    var editing = !!sgEditingId;
    askIdentity(editing ? "Chi sta modificando?" : publish ? "Chi sta pubblicando?" : "Chi sta salvando?",
      (editing ? "Stai per salvare le modifiche al giornale \u00ab" : publish ? "Stai per pubblicare il giornale \u00ab" : "Stai per salvare come bozza il giornale \u00ab") +
        $("sg-titolo").value.trim() + "\u00bb (" + $("sg-giornata").value.trim() + ").",
      editing ? "Conferma e salva" : publish ? "Conferma e pubblica" : "Conferma e salva bozza")
      .then(function (name) { if (name) doSubmitSimpleGiornale(publish, name); });
  }
  function doSubmitSimpleGiornale(publish, adminName) {
    syncSimpleToAdvanced(publish);
    msg("sg-msg", publish ? "Pubblicazione in corso…" : "Salvataggio bozza…", true);
    var before = $("g-msg").textContent;
    doSaveGiornale(adminName);
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      var t = $("g-msg").textContent;
      if (t && t !== before && /salvata|non riuscito/i.test(t)) {
        clearInterval(timer);
        if (/non riuscito/i.test(t)) msg("sg-msg", t, false);
        else {
          setMsgHtml("sg-msg", successHtml(publish ? "Giornale pubblicato!" : "Bozza salvata!", publish ? "index.html#ultimo-giornale" : ""), true);
          sgEditingId = ""; resetGiornale();
        }
      } else if (tries > 60) { clearInterval(timer); msg("sg-msg", "Controlla nell'archivio se l'edizione è stata salvata.", false); }
    }, 500);
  }
  $("sg-publish").addEventListener("click", function () { submitSimpleGiornale(true); });
  $("sg-draft").addEventListener("click", function () { submitSimpleGiornale(false); });
  function editSimpleGiornale(id) {
    var g = state.giornali.filter(function (x) { return x.id === id; })[0];
    if (!g) return;
    sgEditingId = id; sgTipo = g.tipo;
    document.querySelectorAll("[data-sg-tipo]").forEach(function (x) {
      x.classList.toggle("active", x.dataset.sgTipo === sgTipo);
    });
    $("sg-title").textContent = "✏️ Modifica: " + g.titolo;
    $("sg-numero").value = g.numero || "";
    $("sg-data").value = g.data || today();
    $("sg-giornata").value = g.giornata || "";
    $("sg-titolo").value = g.titolo || "";
    $("sg-sottotitolo").value = g.sottotitolo || "";
    $("sg-autore").value = g.autore || localStorage.getItem("fc-giornale-autore") || "";
    $("sg-lead").value = g.lead || "";
    $("sg-reports").value = reportsToText(g.reports);
    setRichField("sg-verdict", g.verdict_html);
    $("sg-file").value = "";
    var img = $("sg-cover-preview");
    if (g.immagine) { img.src = g.immagine; img.hidden = false; $("sg-cover-text").textContent = "Copertina attuale (tocca per cambiarla)"; }
    else { img.hidden = true; $("sg-cover-text").textContent = "📷 Tocca qui per caricare la copertina"; }
    buildMatches(sgTipo, g.results && g.results.length ? g.results : null);
    showSimple("giornale"); goWizard(1);
  }

  /* ----- Liste semplici ----- */
  function renderSimpleLists() {
    $("simple-archive-list").innerHTML = state.giornali.map(function (g) {
      return '<div class="archive-card">' +
        (g.immagine ? '<img src="' + esc(g.immagine) + '" alt="">' : "") +
        '<div class="body"><strong>' + esc(g.titolo) + draftBadge(g.published) + "</strong><small>" +
        esc(g.tipo === "torneo" ? "Torneo dei Rioni" : "Campionato") + " · " + esc(g.giornata) +
        (g.data ? " · " + esc(g.data) : "") + '</small><div class="ops">' +
        '<button class="btn-small" data-sedit-g="' + esc(g.id) + '">✏️ Modifica</button>' +
        '<button class="btn-small danger" data-sdel-g="' + esc(g.id) + '">Elimina</button></div></div></div>';
    }).join("") || "<p>Nessuna edizione.</p>";
    $("simple-comunicati-list").innerHTML = state.comunicati.map(function (c) {
      return '<div class="admin-item"><div><strong>' + esc(c.titolo) + draftBadge(c.published) +
        "</strong><small>" + esc(c.data) + '</small></div><div class="ops">' +
        '<button class="btn-small" data-sedit-c="' + esc(c.id) + '">✏️ Modifica</button>' +
        '<button class="btn-small danger" data-sdel-c="' + esc(c.id) + '">Elimina</button></div></div>';
    }).join("") || "<p>Nessun comunicato.</p>";
    $("simple-updates-list").innerHTML = state.updates.map(function (u) {
      return '<div class="admin-item"><div><strong>' + esc(u.titolo) + "</strong><small>" + esc(u.data) +
        '</small></div><div class="ops"><button class="btn-small danger" data-sdel-u="' + esc(u.id) + '">Elimina</button></div></div>';
    }).join("") || "<p>Nessuna notizia.</p>";
    document.querySelectorAll("[data-sedit-g]").forEach(function (b) {
      b.addEventListener("click", function () { editSimpleGiornale(b.dataset.seditG); });
    });
    document.querySelectorAll("[data-sdel-g]").forEach(function (b) {
      b.addEventListener("click", function () {
        var g = state.giornali.filter(function (x) { return x.id === b.dataset.sdelG; })[0] || {};
        askIdentity("Chi sta eliminando?", "Stai per eliminare il giornale \u00ab" + (g.titolo || "") + "\u00bb (" + (g.giornata || "") + ").", "Conferma ed elimina")
          .then(function (name) {
            if (!name) return;
            deleteRow("site_giornali", b.dataset.sdelG).then(loadAll)
              .then(function () { msg("sa-msg", "✅ Edizione eliminata.", true);
                logActivity(name, "Giornale eliminato", "Archivio", (g.titolo || "") + " · " + (g.giornata || "")); })
              .catch(function (e) { msg("sa-msg", e.message, false); });
          });
      });
    });
    document.querySelectorAll("[data-sedit-c]").forEach(function (b) {
      b.addEventListener("click", function () { editSimpleComunicato(b.dataset.seditC); });
    });
    document.querySelectorAll("[data-sdel-c]").forEach(function (b) {
      b.addEventListener("click", function () {
        var c = state.comunicati.filter(function (x) { return x.id === b.dataset.sdelC; })[0] || {};
        askIdentity("Chi sta eliminando?", "Stai per eliminare il comunicato \u00ab" + (c.titolo || "") + "\u00bb.", "Conferma ed elimina")
          .then(function (name) {
            if (!name) return;
            deleteRow("site_comunicati", b.dataset.sdelC).then(loadAll)
              .then(function () { logActivity(name, "Comunicato eliminato", "Comunicati", c.titolo || ""); })
              .catch(function (e) { msg("sc-msg", e.message, false); });
          });
      });
    });
    document.querySelectorAll("[data-sdel-u]").forEach(function (b) {
      b.addEventListener("click", function () {
        var u = state.updates.filter(function (x) { return x.id === b.dataset.sdelU; })[0] || {};
        askIdentity("Chi sta eliminando?", "Stai per eliminare la notizia \u00ab" + (u.titolo || "") + "\u00bb.", "Conferma ed elimina")
          .then(function (name) {
            if (!name) return;
            deleteRow("site_updates", b.dataset.sdelU).then(loadAll)
              .then(function () { msg("su-msg", "✅ Notizia eliminata.", true);
                logActivity(name, "Notizia eliminata", "Notizie home", u.titolo || ""); })
              .catch(function (e) { msg("su-msg", e.message, false); });
          });
      });
    });
    initRegolamentoSimple();
  }

  /* ----- Comunicato semplice ----- */
  $("sc-brief-rows").innerHTML = [1, 2, 3].map(function (i) {
    return '<div class="brief-row"><input id="sc-b' + i + 'l" placeholder="Es. Scadenza" style="border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit">' +
      '<input id="sc-b' + i + 'v" placeholder="Es. 31 dicembre" style="border:1px solid var(--line);border-radius:10px;padding:12px;font:inherit"></div>';
  }).join("");
  var scEditingId = "";
  function editSimpleComunicato(id) {
    var c = state.comunicati.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    scEditingId = id;
    $("sc-titolo").value = c.titolo || "";
    setRichField("sc-body", c.body_html);
    [1, 2, 3].forEach(function (i) {
      var b = (c.brief || [])[i - 1] || {};
      $("sc-b" + i + "l").value = b.label || ""; $("sc-b" + i + "v").value = b.value || "";
    });
    showSimple("comunicato");
  }
  function submitSimpleComunicato(publish) {
    if (!$("sc-titolo").value.trim() || !$("sc-body").value.trim()) {
      msg("sc-msg", "Servono titolo e testo.", false); return;
    }
    var editing = !!scEditingId;
    askIdentity(editing ? "Chi sta modificando?" : publish ? "Chi sta pubblicando?" : "Chi sta salvando?",
      (editing ? "Stai per salvare le modifiche al comunicato \u00ab" : publish ? "Stai per pubblicare il comunicato \u00ab" : "Stai per salvare come bozza il comunicato \u00ab") +
        $("sc-titolo").value.trim() + "\u00bb.",
      editing ? "Conferma e salva" : publish ? "Conferma e pubblica" : "Conferma e salva bozza")
      .then(function (name) { if (name) doSubmitSimpleComunicato(publish, name); });
  }
  function doSubmitSimpleComunicato(publish, adminName) {
    if (scEditingId) editComunicato(scEditingId); else resetComunicato();
    $("c-data").value = scEditingId ? $("c-data").value : today();
    $("c-label").value = $("sc-label").value;
    $("c-indice").value = $("sc-titolo").value.trim().split(/\s+/).slice(0, 5).join(" ");
    $("c-titolo").value = $("sc-titolo").value;
    [1, 2, 3].forEach(function (i) {
      $("c-b" + i + "l").value = $("sc-b" + i + "l").value;
      $("c-b" + i + "v").value = $("sc-b" + i + "v").value;
    });
    $("c-body").value = $("sc-body").value;
    richOriginals["c-body"] = richOriginals["sc-body"] || richOriginals["c-body"] || "";
    $("c-published").checked = publish;
    $("c-add-update").checked = publish;
    var before = $("c-msg").textContent;
    doSaveComunicato(adminName);
    var tries = 0, timer = setInterval(function () {
      tries++;
      var t = $("c-msg").textContent;
      if (t && t !== before && /salvato|non riuscito/i.test(t)) {
        clearInterval(timer);
        if (/non riuscito/i.test(t)) msg("sc-msg", t, false);
        else {
          setMsgHtml("sc-msg", successHtml(publish ? "Comunicato pubblicato!" : "Bozza salvata!", publish ? "comunicati.html" : ""), true);
          scEditingId = ""; $("sc-titolo").value = ""; $("sc-body").value = "";
        }
      } else if (tries > 60) clearInterval(timer);
    }, 500);
  }
  $("sc-publish").addEventListener("click", function () { submitSimpleComunicato(true); });
  $("sc-draft").addEventListener("click", function () { submitSimpleComunicato(false); });

  /* ----- Albo semplice ----- */
  document.querySelectorAll("[data-albo-tipo]").forEach(function (b) {
    b.addEventListener("click", function () {
      alboTipo = b.dataset.alboTipo;
      document.querySelectorAll("[data-albo-tipo]").forEach(function (x) { x.classList.toggle("active", x === b); });
    });
  });
  function saveSection(key, html, msgId, okText, logInfo) {
    var headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json",
      Authorization: "Bearer " + token, Prefer: "return=representation,resolution=merge-duplicates" };
    return fetch(SUPABASE_URL + "/rest/v1/site_sections?on_conflict=key", {
      method: "POST", headers: headers,
      body: JSON.stringify({ key: key, titolo: key === "albo" ? "Albo d'oro" : "Regolamento",
        html: html, updated_at: new Date().toISOString() })
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(t.slice(0, 200)); });
      if (state.sections[key]) state.sections[key].html = html;
      setMsgHtml(msgId, successHtml(okText, key === "albo" ? "albo-oro.html" : "regolamento.html"), true);
      if (logInfo) logActivity(logInfo.name, logInfo.action, logInfo.section, logInfo.detail);
      return loadAll();
    }).catch(function (e) { msg(msgId, "Salvataggio non riuscito: " + e.message, false); });
  }
  $("al-save").addEventListener("click", function () {
    var stagione = $("al-stagione").value.trim(), squadra = $("al-squadra").value.trim();
    var allenatore = $("al-allenatore").value.trim(), punti = $("al-punti").value.trim();
    if (!stagione || !squadra) { msg("al-msg", "Servono almeno stagione e squadra campione.", false); return; }
    var html = (state.sections.albo || {}).html || "";
    if (!html) { msg("al-msg", "Albo non caricato: ricarica la pagina.", false); return; }
    var row = '<div class="sa-row champion" role="row"><span class="sa-season">' + esc(stagione) +
      '</span><span class="sa-team">' + esc(squadra) + '</span><span class="sa-coach">Allenatore: ' +
      esc(allenatore || "—") + '</span><span class="sa-pts">' + esc(punti || "—") + "</span></div>";
    var out;
    if (alboTipo === "campionato") {
      var marker = '<div class="sa-row head" role="row"><span>Stagione</span><span>Squadra</span><span>Allenatore</span><span style="text-align:right">Punti</span></div>';
      if (html.indexOf(marker) < 0) { msg("al-msg", "Struttura albo non riconosciuta: usa la modalità avanzata.", false); return; }
      out = html.replace(marker, marker + "\n      " + row);
    } else {
      var torneoIdx = html.indexOf('id="torneo"');
      var tableIdx = html.indexOf('class="sa-table"', torneoIdx);
      if (tableIdx >= 0) {
        var headEnd = html.indexOf("</div>", html.indexOf('class="sa-row head"', tableIdx)) + 6;
        out = html.slice(0, headEnd) + "\n      " + row + html.slice(headEnd);
      } else {
        var noteIdx = html.indexOf('<div class="cl-note">', torneoIdx);
        if (noteIdx < 0) { msg("al-msg", "Struttura albo torneo non riconosciuta: usa la modalità avanzata.", false); return; }
        var table = '<div class="sa-table" role="table" aria-label="Albo d\'oro del Torneo dei Rioni">\n' +
          '      <div class="sa-row head" role="row"><span>Stagione</span><span>Squadra</span><span>Allenatore</span><span style="text-align:right">Punti</span></div>\n      ' +
          row + "\n    </div>\n    ";
        out = html.slice(0, noteIdx) + table + html.slice(noteIdx);
      }
    }
    askIdentity("Chi sta pubblicando?",
      "Stai per aggiungere all'albo d'oro " + squadra + " (" + stagione + ", " +
        (alboTipo === "torneo" ? "Torneo dei Rioni" : "Campionato") + ").", "Conferma e aggiungi")
      .then(function (name) {
        if (!name) return;
        saveSection("albo", out, "al-msg", "Aggiunto all'albo d'oro!",
          { name: name, action: "Albo aggiornato", section: "Albo d'oro",
            detail: squadra + " · " + stagione + " (" + (alboTipo === "torneo" ? "Torneo dei Rioni" : "Campionato") + ")" });
      });
  });

  /* ----- Regolamento semplice: editor formattato -----
     L'articolo si modifica vedendo paragrafi, elenchi, grassetto e link come
     appariranno sul sito. Se non si tocca nulla si risalva l'articolo
     originale identico; se si modifica, si cambia solo il corpo nell'editor,
     senza convertire il testo in blocchi e senza trasformare gli a capo del
     sorgente in <br> (era questa la causa del testo "schiacciato"). */
  var regArticles = [], regCurrent = null, regDirty = false;
  function parseRegolamento(html) {
    var out = [], re = /<article class="regulation-article"[^>]*id="(articolo-[^"]+)"[^>]*>([\s\S]*?)<\/article>/g, m;
    while ((m = re.exec(html || ""))) {
      var inner = m[2];
      var h2 = (inner.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1] || m[1];
      var title = h2.replace(/<[^>]+>/g, "").trim();
      var num = (inner.match(/<span class="article-number">([\s\S]*?)<\/span>/) || [])[1] || "";
      var headerEnd = inner.search(/<\/h2>/);
      headerEnd = headerEnd >= 0 ? headerEnd + 5 : 0;
      out.push({ id: m[1], title: title, number: num.replace(/<[^>]+>/g, "").trim(),
        inner: inner, full: m[0], header: inner.slice(0, headerEnd), body: inner.slice(headerEnd) });
    }
    return out;
  }
  function sanitizeRichEditor(root) {
    var clone = root.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll("script,iframe,object,embed,form,input,button,link,meta"), function (el) { el.remove(); });
    Array.prototype.forEach.call(clone.querySelectorAll("*"), function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase(), value = String(attr.value || "").trim();
        if (name.indexOf("on") === 0 || name === "srcdoc" ||
            ((name === "href" || name === "src") && /^javascript:/i.test(value))) el.removeAttribute(attr.name);
      });
    });
    return clone.innerHTML.trim();
  }
  function initRegolamentoSimple() {
    var html = (state.sections.regolamento || {}).html || "";
    regArticles = parseRegolamento(html);
    var sel = $("sr-article"), current = sel.value;
    sel.innerHTML = regArticles.map(function (a) {
      return '<option value="' + esc(a.id) + '">' + esc((a.number ? a.number + " · " : "") + a.title) + "</option>";
    }).join("");
    if (current && regArticles.some(function (a) { return a.id === current; })) sel.value = current;
    loadRegArticle();
  }
  function loadRegArticle() {
    regCurrent = regArticles.filter(function (x) { return x.id === $("sr-article").value; })[0] || null;
    regDirty = false;
    $("sr-editor").innerHTML = regCurrent ? regCurrent.body : "";
    msg("sr-msg", "", true); $("sr-msg").className = "admin-msg";
  }
  $("sr-article").addEventListener("change", loadRegArticle);
  $("sr-editor").addEventListener("input", function () { regDirty = true; });
  $("sr-editor").addEventListener("paste", function (e) {
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData("text/plain") || "";
    var paragraphs = text.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map(function (x) {
      return x.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).join(" ");
    }).filter(Boolean);
    if (!paragraphs.length) return;
    var selection = window.getSelection();
    if (!selection.rangeCount) return;
    var range = selection.getRangeAt(0);
    range.deleteContents();
    var node = document.createTextNode(paragraphs[0]);
    range.insertNode(node);
    var block = node.parentElement;
    while (block && block !== $("sr-editor") && !/^(P|LI|H2|H3|H4|BLOCKQUOTE|DIV)$/.test(block.tagName)) block = block.parentElement;
    var after = block && block !== $("sr-editor") ? block : node;
    paragraphs.slice(1).forEach(function (paragraph) {
      var p = document.createElement("p");
      p.textContent = paragraph;
      after.parentNode.insertBefore(p, after.nextSibling);
      after = p;
    });
    range.setStartAfter(after); range.collapse(true);
    selection.removeAllRanges(); selection.addRange(range);
    regDirty = true;
  });
  document.querySelectorAll("[data-rich-cmd]").forEach(function (button) {
    button.addEventListener("mousedown", function (e) { e.preventDefault(); });
    button.addEventListener("click", function () {
      var cmd = button.dataset.richCmd;
      $("sr-editor").focus();
      if (cmd === "createLink") {
        var url = window.prompt("Incolla il link (es. regolamento.html#articolo-5 oppure https://…)");
        if (!url) return;
        url = url.trim();
        if (!/^(https?:\/\/|mailto:|#|\/|[a-z0-9._-]+\.html)/i.test(url)) {
          msg("sr-msg", "Link non valido: usa un indirizzo https:// oppure una pagina del sito, es. regolamento.html#articolo-5.", false);
          return;
        }
        document.execCommand("createLink", false, url);
      } else if (cmd === "formatBlock") {
        document.execCommand("formatBlock", false, button.dataset.richValue || "p");
      } else {
        document.execCommand(cmd, false, null);
      }
      regDirty = true;
    });
  });
  $("sr-save").addEventListener("click", function () {
    var html = (state.sections.regolamento || {}).html || "";
    var a = regCurrent;
    if (!a || !html || html.indexOf(a.full) < 0) { msg("sr-msg", "Articolo non trovato: ricarica la pagina.", false); return; }
    var rebuilt = a.full;
    if (regDirty) {
      var openTag = a.full.match(/^<article[^>]*>/)[0];
      rebuilt = openTag + a.header + "\n" + sanitizeRichEditor($("sr-editor")) + "\n</article>";
    }
    var out = html.replace(a.full, rebuilt);
    askIdentity("Chi sta modificando?",
      "Stai per salvare le modifiche all'articolo \u00ab" + a.title + "\u00bb del regolamento.", "Conferma e salva")
      .then(function (name) {
        if (!name) return;
        saveSection("regolamento", out, "sr-msg", "Regolamento aggiornato!",
          { name: name, action: "Regolamento modificato", section: "Regolamento",
            detail: (a.number ? a.number + " · " : "") + a.title });
      });
  });

  /* ----- Notizie semplice ----- */
  $("su-data").value = today();
  $("su-publish").addEventListener("click", function () {
    if (!$("su-titolo").value.trim()) { msg("su-msg", "Scrivi il titolo della notizia.", false); return; }
    askIdentity("Chi sta pubblicando?",
      "Stai per pubblicare la notizia \u00ab" + $("su-titolo").value.trim() + "\u00bb in home.", "Conferma e pubblica")
      .then(function (name) { if (name) doPublishSimpleUpdate(name); });
  });
  function doPublishSimpleUpdate(adminName) {
    resetUpdate();
    $("u-data").value = $("su-data").value || today();
    $("u-tag").value = "Novità";
    $("u-href").value = $("su-href").value;
    $("u-titolo").value = $("su-titolo").value;
    var before = $("u-msg").textContent;
    doSaveUpdate(adminName);
    var tries = 0, timer = setInterval(function () {
      tries++;
      var t = $("u-msg").textContent;
      if (t && t !== before && /salvata|Errore|non riuscito/i.test(t)) {
        clearInterval(timer);
        if (/salvata/i.test(t)) {
          setMsgHtml("su-msg", successHtml("Notizia pubblicata in home!", "index.html#aggiornamenti"), true);
          $("su-titolo").value = "";
        } else msg("su-msg", t, false);
      } else if (tries > 60) clearInterval(timer);
    }, 500);
  }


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
