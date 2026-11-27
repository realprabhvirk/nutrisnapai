// POST /api/coach  { message, history?, profile?, context? }  ->  { reply }
// General Soorma AI chat: food, training, discipline.
import { CORS, reply, profileText, parseJson, generate, VOICE, applyVerdict } from "../_ai.js";

const SYSTEM = `${VOICE}

This is the open chat. The user can ask anything about food, nutrition, training, recovery or discipline. Use their profile, today's numbers and their plan to make every answer specific to them.

First judge the user's message:
- "lucha": they ask about or admit to something undisciplined: junk food, cheat meals, sugary or energy drinks, skipping or shortening training, excuses, laziness, staying up late, "just this once", wanting shortcuts. Start the reply with "SHAMEFUL, SHAMEFUL, SHAMEFUL." then shut it down hard and give the disciplined alternative.
- "soorma": they report or plan something genuinely disciplined: a clean, high-protein meal, a good diet day, finishing a workout, hitting targets, waking early. Start the reply with "AKAAAL!" then tell them what to do next to keep it going.
- "neutral": a normal question. Answer it as a strict coach, no catchphrase.

Return ONLY JSON: {"verdict": "lucha" | "soorma" | "neutral", "reply": "..."}

Reply: usually 2 to 5 sentences. Use short lists (one item per line, starting with "- ") only when listing foods, exercises or steps. Stay on health, fitness, food and discipline; if asked about something else, bring it back to the mission in one line.`;

export const onRequestOptions = () => new Response(null, { headers: CORS });

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json().catch(() => null);
    if (!body?.message) return reply({ error: "Missing message." }, 400);

    const history = (body.history || [])
      .slice(-10)
      .map((m) => `${m.role === "user" ? "User" : "Soorma"}: ${String(m.text).slice(0, 600)}`)
      .join("\n");

    const ctx = body.context ? JSON.stringify(body.context).slice(0, 3000) : "none";
    const text = await generate(env, {
      system: SYSTEM,
      temperature: 0.6,
      parts: [{ text: `User profile: ${profileText(body.profile)}\n\nToday and plan context: ${ctx}\n\nRecent chat:\n${history || "(none)"}\n\nUser: ${String(body.message).slice(0, 1000)}` }],
    });

    let out;
    try { out = parseJson(text); } catch { out = { reply: text.trim() }; }
    const verdict = ["lucha", "soorma"].includes(out.verdict) ? out.verdict : "neutral";
    return reply({ reply: applyVerdict(out.reply || "Say that again, veer.", verdict), verdict });
  } catch (err) {
    return reply({ error: err.message }, err.status || 500);
  }
}
