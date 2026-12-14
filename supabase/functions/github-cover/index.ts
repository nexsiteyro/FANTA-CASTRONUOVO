// FANTA CASTRONUOVO - Copertina giornale su GitHub dal pannello ADMIN.
// Solo l'account site admin puo' chiamarla. La chiave GitHub (secret
// GITHUB_COVER_TOKEN, fine-grained, solo repo FANTA-CASTRONUOVO Contents r/w)
// resta lato server e non raggiunge mai il browser.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const OWNER = "nexsiteyro";
const REPO = "FANTA-CASTRONUOVO";
const BRANCH = "main";
const MAX_BYTES = 8 * 1024 * 1024;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function publishableKey(): string {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (direct) return direct;
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    const first = Object.values(parsed)[0];
    if (typeof first === "string") return first;
  } catch { /* ignore */ }
  return "";
}

async function isSiteAdmin(authHeader: string): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = publishableKey();
  if (!url || !key || !authHeader) return false;
  const res = await fetch(`${url}/rest/v1/rpc/is_site_admin`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (!res.ok) return false;
  return (await res.json()) === true;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function isImage(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return jpg || png || webp;
}

async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const data = new Uint8Array(header.length + bytes.length);
  data.set(header);
  data.set(bytes, header.length);
  const digest = await crypto.subtle.digest("SHA-1", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function github(path: string, token: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "fanta-castronuovo-admin",
      ...(init.headers || {}),
    },
  });
}

async function putFile(path: string, b64: string, blobSha: string, message: string, token: string) {
  const getRes = await github(`${path}?ref=${BRANCH}`, token);
  let sha: string | undefined;
  if (getRes.ok) {
    const cur = await getRes.json();
    sha = cur.sha;
    if (sha === blobSha) return { path, unchanged: true };
  } else if (getRes.status !== 404) {
    throw new Error(`GitHub lettura ${path}: HTTP ${getRes.status}`);
  }
  const putRes = await github(path, token, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, content: b64, branch: BRANCH, ...(sha ? { sha } : {}) }),
  });
  if (!putRes.ok) {
    const text = await putRes.text();
    throw new Error(`GitHub scrittura ${path}: HTTP ${putRes.status} ${text.slice(0, 160)}`);
  }
  const out = await putRes.json();
  return { path, unchanged: false, commit: out.commit?.sha || null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Metodo non consentito" }, 405);

  const auth = req.headers.get("Authorization") || "";
  if (!(await isSiteAdmin(auth))) {
    return json({ error: "Accesso riservato all'amministratore del sito." }, 403);
  }

  const ghToken = Deno.env.get("GITHUB_COVER_TOKEN") || "";
  if (!ghToken) return json({ error: "Chiave GitHub non configurata lato server." }, 500);

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Richiesta non valida." }, 400);
  }

  const tipo = payload.tipo === "torneo" ? "torneo" : "campionato";
  const numero = Number(payload.numero);
  if (!Number.isInteger(numero) || numero < 1 || numero > 999) {
    return json({ error: "Numero edizione non valido." }, 400);
  }
  const contentType = String(payload.contentType || "");
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
    return json({ error: "Formato immagine non consentito: usa JPG, PNG o WebP." }, 400);
  }
  const b64 = String(payload.imageBase64 || "").replace(/\s/g, "");
  if (!b64) return json({ error: "Immagine mancante." }, 400);
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(b64);
  } catch {
    return json({ error: "Immagine non valida." }, 400);
  }
  if (bytes.length > MAX_BYTES) return json({ error: "Immagine troppo grande (max 8 MB)." }, 400);
  if (!isImage(bytes)) return json({ error: "Il file non sembra un'immagine JPG, PNG o WebP." }, 400);

  const archivePath = tipo === "torneo"
    ? `assets/img/giornali/torneo-${numero}.jpg`
    : `assets/img/giornali/giornale-${numero}.jpg`;
  const latestPath = tipo === "torneo" ? "assets/img/torneo-ultima.jpg" : "assets/img/giornale-ultima.jpg";

  if (payload.dryRun === true) {
    // Verifica chiave e permessi senza scrivere nulla.
    const check = await github(`${latestPath}?ref=${BRANCH}`, ghToken);
    if (!check.ok) return json({ error: `Verifica GitHub fallita: HTTP ${check.status}` }, 502);
    return json({ ok: true, dryRun: true, archivePath, latestPath });
  }

  try {
    const blobSha = await gitBlobSha(bytes);
    const label = tipo === "torneo" ? `Torneo dei Rioni edizione ${numero}` : `giornale edizione ${numero}`;
    const archive = await putFile(
      archivePath, b64, blobSha,
      `Copertina ${label} dal pannello ADMIN`, ghToken,
    );
    const latest = await putFile(
      latestPath, b64, blobSha,
      `Copertina ${label} dal pannello ADMIN (ultima edizione)`, ghToken,
    );
    return json({
      ok: true,
      immagine: archivePath,
      cover_home: latestPath,
      archive,
      latest,
    });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Errore GitHub" }, 502);
  }
});
