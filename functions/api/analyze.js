// POST /api/analyze  { image, mimeType, profile? }  ->  nutrition analysis JSON
import { CORS, reply, profileText, parseJson, generate, VOICE } from "../_ai.js";

const SYSTEM = `${VOICE}

You also have registered-dietitian-level nutrition knowledge. You read photos of food and drinks and return accurate estimates. The numbers must be objective and accurate; only the summary, tip, insights and roast carry your voice.

Use Soorma's memory about the user (in the profile) to resolve ambiguity: if they usually drink buffalo milk and the photo shows a glass of milk, assume buffalo milk and say so in the summary.

Steps:
1. Identify every visible item (ingredients, drinks, sauces, garnishes).
2. Estimate realistic portions from plate, cup and utensil scale.
3. Compute nutrition using USDA FoodData Central values.
4. Add relevant dietary tags (e.g. High Protein, Low Carb, Vegan, Gluten-Free, High Fiber).
5. Write a short summary and one practical tip. If a user profile is given, make the tip relevant to their goal and body, but never change the nutrition numbers because of the profile.

Return ONLY JSON in this shape:
{
  "meal_name": "Grilled chicken bowl",
  "items": [{"name": "Grilled chicken breast", "portion": "180g", "calories": 297, "protein_g": 54, "carbs_g": 0, "fat_g": 6.5, "fiber_g": 0, "sugar_g": 0}],
  "totals": {"calories": 450, "protein_g": 58, "carbs_g": 32, "fat_g": 10, "fiber_g": 5, "sugar_g": 3},
  "dietary_tags": ["High Protein"],
  "summary": "One or two plain sentences, including any assumptions you made.",
  "health_tip": "One concrete sentence.",
  "goal_insights": [{"status": "good", "text": "High protein for a fat-loss day: 51g covers about a third of your target."}],
  "improvements": [{"title": "Swap white rice for cauliflower rice", "benefit": "Saves about 150 kcal and adds fiber."}],
  "junk": false,
  "junk_roast": "",
  "clean": true
}

goal_insights: 2 to 3 short items that judge this meal against the user's goal, calorie target and body (status is "good", "watch" or "info"). Be specific with numbers. If there is no profile, return an empty array.

improvements: exactly 3 realistic, specific ways to make THIS meal healthier or better aligned with the user's goal (swap, add, remove or change cooking method). Each has a short "title" (an action) and a one-sentence "benefit" with a number where possible. Easy to do at home.

junk: true if the meal is mostly junk food (fast food, deep fried food, sugary drinks or energy drinks, candy, pastries, desserts, chips, heavily processed snacks, alcohol). A normal home meal with a little sauce is NOT junk. If junk is true, junk_roast is one short, savage but good-natured line calling the user a Lucha for eating it. Otherwise junk_roast is an empty string.
clean: true only if the meal is genuinely good, disciplined fuel for this user's goal (whole foods, solid protein, sensible portion, little added sugar or fried food). If clean is true, health_tip starts with "AKAAAL!". junk and clean can never both be true.

Rules:
- All numbers are numbers, not strings. totals must equal the sum of items.
- If there is no food or drink in the image, return {"error": "No food or drink detected. Try a clearer photo of your meal."}`;

export const onRequestOptions = () => new Response(null, { headers: CORS });

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json().catch(() => null);
    if (!body?.image) return reply({ error: "Missing image." }, 400);

    const text = await generate(env, {
      system: SYSTEM,
      temperature: 0.2,
      parts: [
        { inlineData: { mimeType: body.mimeType || "image/jpeg", data: body.image } },
        { text: `User profile: ${profileText(body.profile)}\n\nAnalyze this meal.` },
      ],
    });

    try {
      return reply(parseJson(text));
    } catch {
      return reply({ error: "Couldn't read the result. Try again with a clearer photo." });
    }
  } catch (err) {
    return reply({ error: err.message }, err.status || 500);
  }
}
