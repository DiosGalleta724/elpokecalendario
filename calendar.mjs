import { getStore } from "@netlify/blobs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export default async (req) => {
  const store = getStore("calendar");

  if (req.method === "GET") {
    const month = new URL(req.url).searchParams.get("month") || "";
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
        const name = String(b.entry.name || "").slice(0, 60);
        const image = String(b.entry.image || "");
        if (image.length > 200000) return json({ error: "Imagen demasiado grande" }, 413);
        const time = String(b.entry.time || "").slice(0, 10);
        const desc = String(b.entry.desc || "").slice(0, 400);
        data[b.day] = { name, image, time, desc };
      } else {
        delete data[b.day];
      }
      await store.setJSON(key, data);
      return json({ ok: true });
    }
  }
  return json({ error: "no permitido" }, 405);
};

export const config = { path: "/api/calendar" };
