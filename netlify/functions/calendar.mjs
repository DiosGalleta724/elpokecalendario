import { getStore } from "@netlify/blobs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

let tok = { v: null, exp: 0 };
async function twitchToken() {
  if (tok.v && Date.now() < tok.exp) return tok.v;
  const r = await fetch(
    `https://id.twitch.tv/oauth2/token?client_id=${process.env.TWITCH_CLIENT_ID}&client_secret=${process.env.TWITCH_CLIENT_SECRET}&grant_type=client_credentials`,
    { method: "POST" });
  const j = await r.json();
  if (!j.access_token) throw new Error("token");
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in - 600) * 1000 };
  return tok.v;
}

// Busca la categoría en Twitch (si hay claves) y, si no, en Steam
async function searchGames(q) {
  if (process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET) {
    try {
      const r = await fetch(
        `https://api.twitch.tv/helix/search/categories?first=8&query=${encodeURIComponent(q)}`,
        { headers: { "Client-Id": process.env.TWITCH_CLIENT_ID, Authorization: `Bearer ${await twitchToken()}` } });
      const j = await r.json();
      if (r.ok) {
        return { source: "twitch", results: (j.data || []).map((g) => ({
          name: g.name,
          image: g.box_art_url.replace(/\{width\}x\{height\}|\d+x\d+(?=\.jpg)/, "600x800"),
        })) };
      }
    } catch {}
  }
  const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=spanish&cc=ES`);
  const j = await r.json();
  return { source: "steam", results: (j.items || []).slice(0, 8).map((i) => ({
    name: i.name,
    image: `https://cdn.cloudflare.steamstatic.com/steam/apps/${i.id}/library_600x900.jpg`,
  })) };
}

// ¿Está en directo? Twitch API si hay claves; si no, decapi.me (sin claves)
async function isLive(login) {
  if (process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET) {
    try {
      const r = await fetch(`https://api.twitch.tv/helix/streams?user_login=${login}`,
        { headers: { "Client-Id": process.env.TWITCH_CLIENT_ID, Authorization: `Bearer ${await twitchToken()}` } });
      const j = await r.json();
      if (r.ok) return (j.data || []).some((s) => s.type === "live");
    } catch {}
  }
  try {
    const r = await fetch(`https://decapi.me/twitch/uptime/${login}`);
    const t = await r.text();
    return r.ok && /\d+\s*(second|minute|hour|day|week)/i.test(t);
  } catch { return false; }
}

export default async (req) => {
  const store = getStore("calendar");

  if (req.method === "GET") {
    const sp = new URL(req.url).searchParams;
    if (sp.get("live")) {
      const live = await isLive("nuriapikotre");
      return new Response(JSON.stringify({ live }), {
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=20" },
      });
    }
    const q = (sp.get("search") || "").trim().slice(0, 60);
    if (q) {
      try { return json(await searchGames(q)); } catch { return json({ source: "none", results: [] }); }
    }
    const month = sp.get("month") || "";
    if (!/^\d{4}-\d{2}$/.test(month)) return json({ error: "mes inválido" }, 400);
    const data = (await store.get(`m-${month}`, { type: "json" })) || {};
    return json(data);
  }

  if (req.method === "POST") {
    let b;
    try { b = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }

    const okUser = process.env.ADMIN_USER || "AdminUser724";
    const okPass = process.env.ADMIN_PASS || "LaTararaLlevaUnVestidoBlancoLlenoDeCascabeles";
    if (b.user !== okUser || b.pass !== okPass) return json({ error: "Credenciales incorrectas" }, 401);

    if (b.action === "login") return json({ ok: true });

    if (b.action === "save") {
      if (!/^\d{4}-\d{2}$/.test(b.month || "") || !/^\d{1,2}$/.test(String(b.day)))
        return json({ error: "datos inválidos" }, 400);
      const key = `m-${b.month}`;
      const data = (await store.get(key, { type: "json" })) || {};
      if (b.entry) {
        const title = String(b.entry.title || "").slice(0, 80);
        const game = String(b.entry.game || "").slice(0, 60);
        const image = String(b.entry.image || "");
        if (image.length > 200000) return json({ error: "Imagen demasiado grande" }, 413);
        const time = String(b.entry.time || "").slice(0, 10);
        const desc = String(b.entry.desc || "").slice(0, 400);
        data[b.day] = { title, game, image, time, desc };
      } else {
        delete data[b.day];
      }
      await store.setJSON(key, data);
      return json({ ok: true });
    }
  }
  return json({ error: "no permitido" }, 405);
};

