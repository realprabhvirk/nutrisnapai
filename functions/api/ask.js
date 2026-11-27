// POST /api/ask  { question, analysis, multiplier, profile?, history? }
//   -> { reply: string, analysis: object | null }
// If the user corrects the meal (different dish, added/removed ingredient,
// different amount) the model returns a full re-analysis in `analysis`.
import { CORS, reply, profileText, parseJson, generate, VOICE, applyVerdict } from "../_ai.js";

const SYSTEM = `${VOICE}

Right now you are talking about one scanned meal. You are given the current analysis of their meal (JSON), their profile, and the recent chat.

Decide what the user's message is:
A) A correction or change: the dish is something else, an ingredient was added/removed/swapped, or a quantity or portion is different (e.g. "that's brown rice", "no dressing", "I had two of them", "add an avocado").
   -> Recompute the WHOLE analysis with that change applied. Keep everything that was not changed. Return it in "analysis" using exactly the same JSON shape as the current analysis (meal_name, items, totals, dietary_tags, summary, health_tip, goal_insights, improvements, junk, junk_roast). Totals must equal the sum of items. Update meal_name, summary, health_tip, goal_insights and improvements (3 ideas) if they no longer fit.
B) A question or conversation: answer it. Set "analysis" to null.

Also judge the message: "lucha" if they ask about or admit to something undisciplined (adding junk, extra sugar, eating it as a cheat, skipping training after it, excuses), "soorma" if the meal or their plan for it is genuinely clean and disciplined, otherwise "neutral". Lucha replies start with "SHAMEFUL, SHAMEFUL, SHAMEFUL."; soorma replies start with "AKAAAL!".

Always return ONLY this JSON:
{"verdict": "neutral", "reply": "...", "analysis": null}

Reply: 1 to 3 short sentences, specific to this meal and this person's profile and goal. For corrections, say what changed and the new calorie total.`;

export const onRequestOptions = () => new Response(null, { headers: CORS });

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json().catch(() => null);
    if (!body?.question || !body?.analysis) return reply({ error: "Missing question or analysis." }, 400);

    const history = (body.history || [])
      .slice(-8)
      .map((m) => `${m.role === "user" ? "User" : "Nutritionist"}: ${String(m.text).slice(0, 500)}`)
      .join("\n");

    const prompt = `User profile: ${profileText(body.profile)}

Current analysis (baseline 1x portion):
${JSON.stringify(body.analysis)}

The user is currently viewing it at ${body.multiplier || 1}x portion.

Recent chat:
${history || "(none)"}

User message: ${String(body.question).slice(0, 800)}`;

    const text = await generate(env, {
      system: SYSTEM,
      temperature: 0.3,
      parts: [{ text: prompt }],
    });

    let out;
    try {
      out = parseJson(text);
    } catch {
      return reply({ reply: text.trim() || "I couldn't answer that. Try rephrasing.", analysis: null });
    }
    const valid = out.analysis && out.analysis.totals && Array.isArray(out.analysis.items);
    const verdict = ["lucha", "soorma"].includes(out.verdict) ? out.verdict : "neutral";
    return reply({ reply: applyVerdict(out.reply || "Updated.", verdict), verdict, analysis: valid ? out.analysis : null });
  } catch (err) {
    return reply({ error: err.message }, err.status || 500);
  }
}
