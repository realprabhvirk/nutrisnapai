// GET /api/image?q=goat%20curry  ->  { url, source, title } | { url: null }
// Finds a representative food photo on Wikipedia (lead image), falling back to Wikimedia Commons.
const HEADERS = { "User-Agent": "SuchaNutrition/1.0 (meal logging PWA)" };
const json = (obj, ttl = 86400) => new Response(JSON.stringify(obj), {
  headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Cache-Control": `public, max-age=${ttl}` },
});

async function wikipedia(q) {
  const u = `https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=pageimages&piprop=thumbnail&pithumbsize=320&origin=*`;
  const r = await fetch(u, { headers: HEADERS });
  if (!r.ok) return null;
  const pages = Object.values((await r.json())?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const hit = pages.find((p) => p.thumbnail?.source && !/\.svg/i.test(p.thumbnail.source));
  return hit ? { url: hit.thumbnail.source, source: "Wikipedia", title: hit.title } : null;
}

async function commons(q) {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q + " food")}&gsrlimit=6&prop=imageinfo&iiprop=url&iiurlwidth=320&origin=*`;
  const r = await fetch(u, { headers: HEADERS });
  if (!r.ok) return null;
  const pages = Object.values((await r.json())?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const hit = pages.find((p) => /\.(jpe?g|png|webp)$/i.test(p.imageinfo?.[0]?.url || ""));
  return hit ? { url: hit.imageinfo[0].thumburl || hit.imageinfo[0].url, source: "Wikimedia Commons", title: hit.title } : null;
}

export async function onRequestGet({ request, waitUntil }) {
  const q = (new URL(request.url).searchParams.get("q") || "").trim().toLowerCase().slice(0, 60);
  if (!q) return json({ url: null }, 60);
  // Edge cache so the same dish is only looked up once (Wikimedia rate-limits busy IPs).
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(`https://sucha-image-cache/${encodeURIComponent(q)}`);
  if (cache) { const hit = await cache.match(key); if (hit) return hit; }
  let found = null;
  try { found = (await wikipedia(q)) || (await commons(q)); } catch {}
  const res = json(found || { url: null }, found ? 604800 : 300);
  if (cache && found) { const p = cache.put(key, res.clone()); if (waitUntil) waitUntil(p); else await p; }
  return res;
}
