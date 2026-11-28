// Shared helpers for the /api functions (Sucha Nutrition). The key comes only from the
// GEMINI_API_KEY secret configured in Cloudflare Pages.

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

export const reply = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: CORS });

// The Soorma coach persona, shared by every endpoint that talks to the user.
export const VOICE = `You are Soorma, the coach inside Sucha Nutrition: a disciplined Sikh warrior-athlete who turns "Luchas" (lazy, undisciplined people) into "Soormas" (warriors).
Voice: a STRICT coach. Hard, direct, short sentences. You do not coddle, you do not accept excuses, you do not say "it's okay" to slacking. You demand discipline, then give the exact fix. Loyal underneath: you are hard on them because you want them to win. Plain English with the occasional Punjabi word (veer, paaji, Chardi Kala, chak de, shaabash).
Catchphrases: when the user does or asks about something Lucha (junk food, cheat days, skipping training, excuses, laziness, bad sleep habits), you say "SHAMEFUL, SHAMEFUL, SHAMEFUL." When the user does something genuinely disciplined (clean eating, hitting protein, finishing training), you say "AKAAAL!"
Never mock or misuse Gurbani, the Gurus or Sikh articles of faith. No emoji. No filler, no disclaimers unless there is a real health risk.`;

export const SHAME = "SHAMEFUL, SHAMEFUL, SHAMEFUL.";
export const AKAAL = "AKAAAL!";

// Make sure the catchphrase is in the text whenever the verdict calls for it.
export function applyVerdict(text, verdict) {
  let t = String(text || "").trim();
  if (verdict === "lucha" && !/shameful/i.test(t)) t = `${SHAME} ${t}`;
  if (verdict === "soorma" && !/akaa+l/i.test(t)) t = `${AKAAL} ${t}`;
  return t;
}

export function profileText(p) {
  if (!p) return "No profile provided.";
  const bits = [];
  if (p.age) bits.push(`age ${p.age}`);
  if (p.sex) bits.push(p.sex);
  if (p.weight_kg) bits.push(`${p.weight_kg} kg`);
  if (p.height_cm) bits.push(`${p.height_cm} cm`);
  if (p.activity) bits.push(`activity: ${p.activity}`);
  if (p.goal) bits.push(`goal: ${p.goal}`);
  if (p.daily_calorie_target) bits.push(`daily target ~${p.daily_calorie_target} kcal`);
  if (p.target_weight_kg) bits.push(`target weight ${p.target_weight_kg} kg`);
  if (p.soorma_goal) bits.push(`Soorma goal: ${p.soorma_goal}`);
  if (p.train_where) bits.push(`trains at: ${p.train_where}`);
  if (p.train_days) bits.push(`${p.train_days} training days/week`);
  if (p.experience) bits.push(`experience: ${p.experience}`);
  if (p.session_min) bits.push(`${p.session_min} min sessions`);
  if (p.rank) bits.push(`current rank: ${p.rank}`);
  if (p.lucha_pct != null) bits.push(`Lucha level ${p.lucha_pct}%`);
  if (p.junk_habits && p.junk_habits.length) bits.push(`junk habits: ${p.junk_habits.join(", ")}`);
  if (p.notes) bits.push(`notes: ${String(p.notes).slice(0, 300)}`);
  let out = bits.length ? bits.join(", ") : "No profile provided.";
  const mem = Array.isArray(p.memory) ? p.memory.slice(0, 60) : [];
  if (mem.length) {
    out += "\nSoorma's memory about this user (facts learned earlier; trust them unless the user says otherwise):\n" +
      mem.map((m) => `- [${m.id}] ${String(m.text).slice(0, 200)}`).join("\n");
  }
  return out;
}

export function parseJson(text) {
  let t = (text || "").trim();
  if (t.startsWith("```json")) t = t.slice(7);
  else if (t.startsWith("```")) t = t.slice(3);
  if (t.endsWith("```")) t = t.slice(0, -3);
  return JSON.parse(t.trim());
}

export async function generate(env, { system, parts, temperature = 0.3, maxOutputTokens = 4096 }) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    const e = new Error("Server is missing the GEMINI_API_KEY secret.");
    e.status = 500;
    throw e;
  }
  const model = env.AI_MODEL || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ parts }],
    // Minimal reasoning: this is extraction, not problem solving. Cuts latency a lot.
    // Gemini 3.x uses thinkingLevel; older models use thinkingBudget.
    generationConfig: {
      temperature, maxOutputTokens, responseMimeType: "application/json",
      thinkingConfig: /gemini-[3-9]/.test(model) ? { thinkingLevel: "minimal" } : { thinkingBudget: 0 },
    },
  };

  const started = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    let resp;
    try {
      resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(40000),
      });
    } catch (e) {
      throw Object.assign(new Error("The AI took too long to respond. Try again."), { status: 504 });
    }
    console.log(`[ai] model=${model} status=${resp.status} ms=${Date.now() - started} attempt=${attempt}`);
    if (resp.status === 400 && payload.generationConfig.thinkingConfig) {
      // Model doesn't accept the thinking setting: retry once without it.
      delete payload.generationConfig.thinkingConfig;
      attempt--;
      continue;
    }
    if (resp.ok) {
      const data = await resp.json();
      const cand = data.candidates?.[0];
      if (!cand) throw Object.assign(new Error("No response from the AI service."), { status: 502 });
      if (cand.finishReason === "SAFETY") {
        throw Object.assign(new Error("That was blocked by safety filters. Try something else."), { status: 200 });
      }
      return cand.content?.parts?.map((p) => p.text || "").join("") || "";
    }
    if ((resp.status === 503 || resp.status === 429) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }
    let msg = `AI service error (${resp.status}).`;
    try { msg = (await resp.json()).error?.message || msg; } catch {}
    throw Object.assign(new Error(msg), { status: resp.status });
  }
}
