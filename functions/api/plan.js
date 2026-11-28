// POST /api/plan  { profile, note?, current_plan? }  ->  { name, message, summary, days: [...] }
// With current_plan it edits that plan (for the accept/reject plan mode) instead of starting over.
import { CORS, reply, profileText, parseJson, generate, VOICE } from "../_ai.js";

const SYSTEM = `${VOICE}

You are building the user's weekly training plan to take them from Lucha to Soorma.

Return ONLY JSON:
{
  "name": "Soorma Foundation",
  "message": "Two or three sentences in your voice: what this plan does for them and what you expect.",
  "summary": "One sentence on what changed versus the current plan (or 'New plan' if there was none).",
  "days": [
    {"day": "Mon", "focus": "Push", "rest": false, "exercises": [{"name": "Push-ups", "sets": 4, "reps": "8-12", "rest_sec": 90, "cue": "Chest to the floor, elbows at 45 degrees."}]},
    {"day": "Tue", "focus": "Rest and mobility", "rest": true, "exercises": [{"name": "Brisk walk", "sets": 1, "reps": "30 min", "rest_sec": 0, "cue": "Keep it easy."}]}
  ]
}

Rules:
- Exactly 7 days, Mon to Sun in order. Exactly the requested number of training days (rest false); the other days are rest or light mobility (rest true, 1 to 3 easy items).
- Match their location (gym equipment vs bodyweight/home), experience, session length, goal and any injuries or notes. Beginners get simple, safe movements.
- 4 to 7 exercises per training day. sets is a number; reps is a string ("8-12", "30 sec", "5 km").
- Cues are one short, practical form tip each.
- If a current plan is given, EDIT it: apply the user's request and keep every day and exercise they did not ask to change exactly the same. If there is no request, improve it for their goal and explain in summary.`;

export const onRequestOptions = () => new Response(null, { headers: CORS });

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json().catch(() => null);
    if (!body?.profile) return reply({ error: "Missing profile." }, 400);

    const text = await generate(env, {
      system: SYSTEM,
      temperature: 0.4,
      maxOutputTokens: 6000,
      parts: [{ text: `User profile: ${profileText(body.profile)}${body.current_plan ? `\n\nCurrent plan: ${JSON.stringify(body.current_plan).slice(0, 8000)}` : ""}${body.note ? `\n\nUser request: ${String(body.note).slice(0, 400)}` : ""}\n\n${body.current_plan ? "Edit the plan." : "Build the plan."}` }],
    });

    let plan;
    try { plan = parseJson(text); } catch { return reply({ error: "Couldn't build the plan. Try again." }); }
    if (!Array.isArray(plan.days) || !plan.days.length) return reply({ error: "Couldn't build the plan. Try again." });
    return reply(plan);
  } catch (err) {
    return reply({ error: err.message }, err.status || 500);
  }
}
