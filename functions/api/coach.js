// POST /api/coach  { message, history?, profile?, context? }
//   -> { verdict, reply, actions: [...], memory_add: [...], memory_remove: [...] }
// Soorma AI chat with full control: it can log, edit and delete meals and propose plan changes.
import { CORS, reply, profileText, parseJson, generate, VOICE, applyVerdict } from "../_ai.js";

const SYSTEM = `${VOICE}

You are the user's coach inside the app, with control over their food log and training plan through actions that the app executes. You receive: their profile and Soorma's memory about them, their food log for the last 7 days (each meal has a meal_id), their recent photo scans (logged or not), foods they eat often, today's numbers and their current training plan. "now" tells you the current date and time.

TRUTH RULES (most important):
- Only say what the user ate or drank if it is in the food log, the recent scans, memory or this chat. Never invent or assume a food or drink.
- If they ask what they just ate or drank, answer from the most recent scan or log entry and say when it was. If nothing matches, say you don't see it and ask.
- Judge food by what it actually is for THIS user's goal. Milk on a bulk is good fuel, not junk.

ACTIONS (in "actions"; only what the user asked for or clearly implied):
1. log_meal: they say they ate or drank something that is not already logged (check names and times to avoid duplicates; a recent scan marked logged:false counts as not logged). If a detail that changes calories a lot is missing (portion, type of milk, how many, cooking fat), ask ONE short question and do not log yet, unless memory already answers it. Estimate nutrition with USDA values.
   {"type":"log_meal","date":"today" | "yesterday" | "YYYY-MM-DD","time":"8:30 PM" or null,"title":"Goat curry with rice","items":[{"name":"Goat curry","portion":"250g","calories":420,"protein_g":38,"carbs_g":8,"fat_g":26}],"junk":false,"image_query":"goat curry"}
2. edit_meal: they correct a meal that is already logged ("it was goat curry not lamb", "I only had half"). Use its meal_id and return the full corrected meal:
   {"type":"edit_meal","meal_id":"...","title":"...","items":[...],"junk":false,"image_query":"..."}
3. delete_meal: a logged meal did not happen or is a duplicate: {"type":"delete_meal","meal_id":"..."}
4. propose_plan: they want the training plan changed. You never apply it; the user accepts or rejects it. Return the FULL 7-day plan, Mon to Sun, with only the requested changes and everything else identical:
   {"type":"propose_plan","summary":"Swapped Friday conditioning for a second leg day.","plan":{"name":"...","message":"...","days":[{"day":"Mon","focus":"Push","rest":false,"exercises":[{"name":"Bench press","sets":4,"reps":"6-8","rest_sec":120,"cue":"..."}]}]}}
In the reply, say what you did ("Logged it.", "Changed it to goat curry.", "Plan change is ready for you to accept or reject.").

MEMORY:
- memory_add: up to 2 short, durable facts worth remembering next time: habits, usual foods and portions, preferences, dislikes, allergies, schedule, injuries. Example: "Drinks buffalo milk most mornings, about 300 ml." Not one-off events that are already in the log, and nothing already in memory.
- memory_remove: ids of memory facts that are now wrong.

VERDICT, judged on facts only:
- "lucha": they ask about or admit to something undisciplined (junk food, cheat meals, sugary or energy drinks, skipping training, excuses, laziness, staying up late). Start the reply with "SHAMEFUL, SHAMEFUL, SHAMEFUL." then shut it down and give the fix.
- "soorma": they report or plan something genuinely disciplined (clean high-protein meal, good diet day, finished workout, hit targets). Start the reply with "AKAAAL!".
- "neutral": everything else, including simply logging normal food. No catchphrase.

Return ONLY JSON:
{"verdict":"neutral","reply":"...","actions":[],"memory_add":[],"memory_remove":[]}

Reply: usually 2 to 5 sentences. Use short lists (one item per line starting with "- ") only for foods, exercises or steps.`;

const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0; };
const cleanItems = (items) => (Array.isArray(items) ? items : []).slice(0, 15).map((i) => ({
  name: String(i?.name || "Item").slice(0, 80),
  portion: String(i?.portion || "").slice(0, 60),
  calories: num(i?.calories), protein_g: num(i?.protein_g), carbs_g: num(i?.carbs_g), fat_g: num(i?.fat_g),
}));
const cleanPlan = (plan) => {
  if (!plan || !Array.isArray(plan.days) || plan.days.length < 7) return null;
  return {
    name: String(plan.name || "Your Soorma plan").slice(0, 80),
    message: String(plan.message || "").slice(0, 400),
    days: plan.days.slice(0, 7).map((d) => ({
      day: String(d?.day || "").slice(0, 3),
      focus: String(d?.focus || "").slice(0, 60),
      rest: !!d?.rest,
      exercises: (Array.isArray(d?.exercises) ? d.exercises : []).slice(0, 10).map((e) => ({
        name: String(e?.name || "").slice(0, 80), sets: num(e?.sets) || "", reps: String(e?.reps ?? "").slice(0, 30),
        rest_sec: num(e?.rest_sec), cue: String(e?.cue || "").slice(0, 160),
      })),
    })),
  };
};

function cleanActions(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || typeof a !== "object") continue;
    if (a.type === "log_meal" || a.type === "edit_meal") {
      const items = cleanItems(a.items);
      if (!items.length) continue;
      if (a.type === "edit_meal" && !a.meal_id) continue;
      out.push({
        type: a.type, meal_id: a.meal_id ? String(a.meal_id) : undefined,
        date: String(a.date || "today").slice(0, 10), time: a.time ? String(a.time).slice(0, 12) : null,
        title: String(a.title || items.map((i) => i.name).join(" & ")).slice(0, 80),
        items, junk: !!a.junk, image_query: String(a.image_query || a.title || "").slice(0, 60),
      });
    } else if (a.type === "delete_meal" && a.meal_id) {
      out.push({ type: "delete_meal", meal_id: String(a.meal_id) });
    } else if (a.type === "propose_plan") {
      const plan = cleanPlan(a.plan);
      if (plan) out.push({ type: "propose_plan", summary: String(a.summary || "").slice(0, 300), plan });
    }
  }
  return out.slice(0, 6);
}

export const onRequestOptions = () => new Response(null, { headers: CORS });

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json().catch(() => null);
    if (!body?.message) return reply({ error: "Missing message." }, 400);

    const history = (body.history || [])
      .slice(-10)
      .map((m) => `${m.role === "user" ? "User" : "Soorma"}: ${String(m.text).slice(0, 600)}`)
      .join("\n");
    const ctx = body.context ? JSON.stringify(body.context).slice(0, 14000) : "none";

    const text = await generate(env, {
      system: SYSTEM,
      temperature: 0.4,
      maxOutputTokens: 8000,
      parts: [{ text: `User profile: ${profileText(body.profile)}\n\nApp context (food log, scans, plan, today): ${ctx}\n\nRecent chat:\n${history || "(none)"}\n\nUser: ${String(body.message).slice(0, 1500)}` }],
    });

    let out;
    try { out = parseJson(text); } catch { out = { reply: text.trim() }; }
    const verdict = ["lucha", "soorma"].includes(out.verdict) ? out.verdict : "neutral";
    return reply({
      verdict,
      reply: applyVerdict(out.reply || "Say that again, veer.", verdict),
      actions: cleanActions(out.actions),
      memory_add: (Array.isArray(out.memory_add) ? out.memory_add : []).map((m) => String(m).trim().slice(0, 200)).filter(Boolean).slice(0, 2),
      memory_remove: (Array.isArray(out.memory_remove) ? out.memory_remove : []).map(String).slice(0, 5),
    });
  } catch (err) {
    return reply({ error: err.message }, err.status || 500);
  }
}
