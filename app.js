/**
 * Sucha Nutrition — from Lucha to Soorma.
 * Everything (profile, plan, XP, logs, chat) is stored in this browser (localStorage).
 */
'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const icons = () => { if (window.lucide) lucide.createIcons(); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad = n => String(n).padStart(2, '0');
  const localDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => localDate(new Date());
  const daysAgo = n => localDate(new Date(Date.now() - n * 864e5));
  const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const todayIdx = () => (new Date().getDay() + 6) % 7; // Mon = 0

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }

  // ═══════════════ Splash ═══════════════
  const splash = $('splash');
  const splashStart = Date.now();
  let splashGone = false;
  function hideSplash() {
    if (splashGone) return;
    splashGone = true;
    splash.classList.add('hide');
    setTimeout(() => splash.remove(), 500);
    if (!localStorage.getItem(K.onboarded)) startOnboarding();
  }
  // Fake loading: ~3.6s, eased percentage with a couple of believable stalls.
  const SPLASH_MS = 3600;
  const SPLASH_CURVE = [[0, 0], [0.12, 9], [0.28, 31], [0.38, 38], [0.5, 54], [0.62, 63], [0.74, 79], [0.86, 91], [0.94, 97], [1, 100]];
  const SPLASH_MSGS = [[0, 'Waking up Soorma…'], [30, 'Loading your plan…'], [60, 'Counting your macros…'], [88, 'Chardi Kala…']];
  function splashTick() {
    const t = Math.min((Date.now() - splashStart) / SPLASH_MS, 1);
    let i = 1; while (SPLASH_CURVE[i][0] < t) i++;
    const [t0, v0] = SPLASH_CURVE[i - 1], [t1, v1] = SPLASH_CURVE[i];
    const pct = Math.round(v0 + (v1 - v0) * ((t - t0) / (t1 - t0 || 1)));
    $('splashPct').textContent = `${pct}%`;
    $('splashBar').style.width = `${pct}%`;
    $('splashMsg').textContent = SPLASH_MSGS.filter(m => pct >= m[0]).pop()[1];
    if (t < 1) requestAnimationFrame(splashTick);
    else setTimeout(hideSplash, 250);
  }
  requestAnimationFrame(splashTick);
  setTimeout(hideSplash, SPLASH_MS + 1500); // safety net

  // ═══════════════ Storage ═══════════════
  const K = {
    profile: 'nutrisnap_profile',
    history: 'nutrisnap_history',
    daily: d => `nutrisnap_daily_${d}`,
    onboarded: 'sucha_onboarded',
    quiz: 'sucha_quiz',
    plan: 'sucha_plan',
    prog: 'sucha_progress',
    weights: 'sucha_weights',
    coach: 'sucha_coach',
    workouts: 'sucha_workouts',
    checks: 'sucha_checks',
    memory: 'sucha_memory',
    proposal: 'sucha_plan_proposal',
    imgcache: 'sucha_imgcache',
  };

  function pruneStorage(aggressive = false) {
    const cutoff = daysAgo(aggressive ? 0 : 7);
    const t = K.daily(today());
    Object.keys(localStorage).forEach(k => {
      if (k.startsWith('nutrisnap_daily_') && k !== t && k.slice(16) < cutoff) localStorage.removeItem(k);
    });
    if (aggressive) {
      try {
        const h = JSON.parse(localStorage.getItem(K.history)) || [];
        localStorage.setItem(K.history, JSON.stringify(h.slice(0, Math.floor(h.length / 2))));
      } catch { localStorage.removeItem(K.history); }
    }
  }
  function safeSet(key, value) {
    for (let i = 0; i < 4; i++) {
      try { localStorage.setItem(key, value); return true; } catch { pruneStorage(i > 0); }
    }
    return false;
  }
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { return safeSet(k, JSON.stringify(v)); },
  };

  // ═══════════════ Profile & goals ═══════════════
  const LB = 2.20462, IN = 0.393701;
  const SOORMA_GOALS = {
    shredded: { label: 'Shredded', calGoal: 'lose', pose: 'flex', desc: 'Burn the fat. Show the steel.' },
    muscle: { label: 'Strong and big', calGoal: 'gain', pose: 'roar', desc: 'Pack on muscle and raw strength.' },
    warrior: { label: 'Warrior athlete', calGoal: 'maintain', pose: 'sword', desc: 'Strength and stamina. Ready for anything.' },
    lean: { label: 'Lean and disciplined', calGoal: 'maintain', pose: 'arms', desc: 'Stay sharp, eat clean, never slack.' },
  };
  const getProfile = () => LS.get(K.profile, {}) || {};
  const saveProfile = p => LS.set(K.profile, p);
  const isImperial = (p = getProfile()) => (p.units || 'imperial') === 'imperial';
  const fmtW = (kg, p) => kg ? `${Math.round(kg * (isImperial(p) ? LB : 1) * 10) / 10} ${isImperial(p) ? 'lb' : 'kg'}` : '–';

  function activityFromDays(d) { d = +d || 0; return d >= 5 ? 'active' : d >= 3 ? 'moderate' : d >= 1 ? 'light' : 'sedentary'; }

  function getGoals() {
    const p = getProfile();
    let cal = 2000, prot = 130;
    const calGoal = SOORMA_GOALS[p.soormaGoal]?.calGoal || p.goal;
    if (p.age && p.weightKg && p.heightCm) {
      const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78);
      const mult = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 }[activityFromDays(p.trainDays)] || 1.375;
      cal = base * mult + (calGoal === 'lose' ? -450 : calGoal === 'gain' ? 300 : 0);
      cal = Math.max(1200, Math.round(cal / 10) * 10);
      prot = Math.round(p.weightKg * (p.soormaGoal === 'lean' ? 1.8 : 2.0));
    }
    const fat = Math.round((cal * 0.28) / 9);
    const carbs = Math.max(0, Math.round((cal - prot * 4 - fat * 9) / 4));
    return { cal, p: prot, c: carbs, f: fat };
  }

  function profileForAI() {
    const p = getProfile();
    const quiz = LS.get(K.quiz, {});
    return {
      name: p.name || null,
      age: p.age || null,
      sex: p.sex || null,
      weight_kg: p.weightKg ? Math.round(p.weightKg * 10) / 10 : null,
      height_cm: p.heightCm ? Math.round(p.heightCm) : null,
      target_weight_kg: p.targetKg ? Math.round(p.targetKg * 10) / 10 : null,
      goal: SOORMA_GOALS[p.soormaGoal]?.calGoal || null,
      soorma_goal: SOORMA_GOALS[p.soormaGoal]?.label || null,
      train_where: p.trainWhere || null,
      train_days: p.trainDays || null,
      experience: p.experience || null,
      session_min: p.sessionMin || null,
      notes: p.notes || null,
      daily_calorie_target: getGoals().cal,
      rank: rankFor(getProg().xp).name,
      lucha_pct: luchaPct(),
      junk_habits: quiz.junk || [],
      memory: getMemory().map(m => ({ id: m.id, text: m.text })),
    };
  }

  // ═══════════════ Soorma's memory ═══════════════
  // Durable facts Soorma learns about the user (habits, usual foods, preferences). Sent with every AI call.
  const getMemory = () => LS.get(K.memory, []) || [];
  function addMemory(texts) {
    const mem = getMemory();
    const have = new Set(mem.map(m => m.text.toLowerCase()));
    const added = [];
    (texts || []).forEach((t, i) => {
      t = String(t || '').trim().slice(0, 200);
      if (!t || have.has(t.toLowerCase())) return;
      mem.push({ id: `m${Date.now().toString(36)}${i}`, text: t, date: today() });
      have.add(t.toLowerCase());
      added.push(t);
    });
    while (mem.length > 50) mem.shift();
    LS.set(K.memory, mem);
    return added;
  }
  function removeMemory(ids) { const s = new Set((ids || []).map(String)); LS.set(K.memory, getMemory().filter(m => !s.has(m.id))); }

  // ═══════════════ XP, ranks, Lucha meter ═══════════════
  const RANKS = [
    { name: 'Lucha', xp: 0, pose: 'point', tag: 'Undisciplined. For now.' },
    { name: 'Mehnati', xp: 300, pose: 'arms', tag: 'Putting in the work.' },
    { name: 'Sher', xp: 900, pose: 'flex', tag: 'Built different.' },
    { name: 'Yodha', xp: 2000, pose: 'roar', tag: 'Battle ready.' },
    { name: 'Soorma', xp: 4000, pose: 'sword', tag: 'Legend status. Chardi Kala.' },
  ];
  const SOORMA_XP = RANKS[RANKS.length - 1].xp;
  const mascot = pose => `assets/mascot-${pose}.webp`;
  const getProg = () => Object.assign({ xp: 0, keys: {}, streak: { last: null, count: 0 }, junk: [] }, LS.get(K.prog, {}));
  function rankFor(xp) { let r = RANKS[0]; for (const x of RANKS) if (xp >= x.xp) r = x; return r; }
  const nextRank = xp => RANKS.find(r => r.xp > xp) || null;

  function addXP(amount, key) {
    const pr = getProg();
    if (key && pr.keys[key]) return 0;
    const before = rankFor(pr.xp);
    const t = today();
    if (amount > 0 && pr.streak.last !== t) {
      pr.streak.count = pr.streak.last === daysAgo(1) ? pr.streak.count + 1 : 1;
      pr.streak.last = t;
      if (pr.streak.count > 1) pr.xp += 10; // streak bonus
    }
    pr.xp = Math.max(0, pr.xp + amount);
    if (key) pr.keys[key] = t;
    const cutoff = daysAgo(14);
    Object.keys(pr.keys).forEach(k => { if (pr.keys[k] < cutoff && !k.startsWith('once-')) delete pr.keys[k]; });
    LS.set(K.prog, pr);
    const after = rankFor(pr.xp);
    if (after.xp > before.xp) setTimeout(() => akaal(`Bole So Nihal! You are now a ${after.name}.`, after.pose), 700);
    renderJourney();
    return amount;
  }

  function streakCount() {
    const s = getProg().streak;
    return s.last === today() || s.last === daysAgo(1) ? s.count : 0;
  }

  function luchaPct() {
    const base = LS.get(K.quiz, {}).luchaPct ?? 50;
    const pr = getProg();
    const frac = Math.min(pr.xp / SOORMA_XP, 1);
    const junk7 = (pr.junk || []).filter(d => d >= daysAgo(7)).length;
    return clamp(Math.round(base * (1 - frac)) + junk7 * 5, 0, 100);
  }

  function recordJunk() {
    const pr = getProg();
    pr.junk = (pr.junk || []).concat(today()).slice(-30);
    LS.set(K.prog, pr);
  }

  // ═══════════════ Weight ═══════════════
  const getWeights = () => LS.get(K.weights, []);
  function logWeight(kg) {
    const w = getWeights().filter(x => x.d !== today());
    w.push({ d: today(), kg });
    LS.set(K.weights, w.slice(-120));
    const p = getProfile();
    if (!p.startKg) p.startKg = p.weightKg || kg;
    p.weightKg = kg;
    saveProfile(p);
    addXP(5, `weight-${today()}`);
  }
  function weightProgress() {
    const p = getProfile();
    const cur = p.weightKg, start = p.startKg || p.weightKg, target = p.targetKg;
    if (!cur || !target || !start) return null;
    const total = start - target;
    const frac = Math.abs(total) < 0.1 ? 1 : clamp((start - cur) / total, 0, 1);
    return { cur, start, target, frac, toGo: Math.abs(cur - target) };
  }

  // ═══════════════ Popups: shameful video, AKAAL, toast ═══════════════
  const vid = $('shameVideo');
  let shameCb = null;
  function showShame(title, roast, onClose) {
    $('videoTitle').textContent = title || 'SHAMEFUL.';
    $('videoRoast').textContent = roast || '';
    $('videoPop').hidden = false;
    $('soundBtn').hidden = true;
    shameCb = onClose || null;
    vid.currentTime = 0;
    vid.muted = false;
    const pl = vid.play();
    if (pl) pl.catch(() => { // autoplay with sound blocked (e.g. after a network call on iOS)
      vid.muted = true;
      vid.play().catch(() => {});
      $('soundBtn').hidden = false;
    });
    icons();
  }
  // iOS only allows sound on media that was started by a tap. Call this inside a tap
  // (send, scan) so the video can play with sound when the AI answer comes back.
  let vidUnlocked = false;
  function unlockVideo() {
    if (vidUnlocked || !$('videoPop').hidden) return;
    vidUnlocked = true;
    vid.muted = true;
    const pl = vid.play();
    if (pl) pl.then(() => { vid.pause(); vid.currentTime = 0; vid.muted = false; }).catch(() => { vidUnlocked = false; vid.muted = false; });
  }
  $('soundBtn').addEventListener('click', () => {
    vid.muted = false; vid.currentTime = 0; vid.play().catch(() => {});
    $('soundBtn').hidden = true;
  });
  $('videoClose').addEventListener('click', () => {
    vid.pause();
    $('videoPop').hidden = true;
    const cb = shameCb; shameCb = null;
    if (cb) cb();
  });

  let akaalTimer = null;
  function akaal(sub, pose = 'roar') {
    $('akaalImg').src = mascot(pose);
    $('akaalSub').textContent = sub || '';
    $('akaal').classList.add('show');
    clearTimeout(akaalTimer);
    akaalTimer = setTimeout(() => $('akaal').classList.remove('show'), 2400);
  }
  $('akaal').addEventListener('click', () => $('akaal').classList.remove('show'));

  let toastTimer = null;
  function showToast(msg) {
    $('toastMsg').textContent = msg;
    $('toastPill').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toastPill').classList.remove('show'), 2600);
  }

  // ═══════════════ API ═══════════════
  async function api(path, payload, signal) {
    const timeout = AbortSignal.timeout ? AbortSignal.timeout(55000) : undefined;
    const sig = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal || timeout);
    const resp = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: sig,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok && !data.error) data.error = `Request failed (${resp.status}).`;
    return data;
  }

  // ═══════════════ Views & tabs ═══════════════
  const VIEWS = ['Home', 'Train', 'Coach', 'Me', 'Preview', 'Results', 'Error'];
  let currentView = 'Home';
  let pendingReload = false; // set when an update arrives at a bad moment
  function showView(name) {
    VIEWS.forEach(v => { $(`view${v}`).hidden = v !== name; });
    currentView = name;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $('mainContent').scrollTop = 0;
    if (name === 'Home') renderHome();
    if (name === 'Train') renderTrain();
    if (name === 'Coach') renderCoach();
    if (name === 'Me') fillProfileForm();
    icons();
    if (pendingReload) setTimeout(() => { if (safeToReload()) requestReload(); }, 300);
  }
  function goHome() {
    if (abortController) abortController.abort();
    [$('dailyDrawer'), $('historyPanel'), $('installModal')].forEach(el => el.classList.remove('open'));
    showView('Home');
  }
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    [$('dailyDrawer'), $('historyPanel')].forEach(el => el.classList.remove('open'));
    showView(t.dataset.tab);
  }));
  $('homeBtn').addEventListener('click', goHome);
  $('rankChip').addEventListener('click', goHome);

  // ═══════════════ HOME ═══════════════
  function renderJourney() {
    const pr = getProg();
    const r = rankFor(pr.xp);
    const nx = nextRank(pr.xp);
    $('rankChipName').textContent = r.name;
    $('rankChipXp').textContent = `${pr.xp.toLocaleString()} XP`;
    $('rankName').textContent = r.name;
    $('rankTag').textContent = r.tag;
    $('journeyMascot').src = mascot(r.pose);
    if (nx) {
      $('rankBar').style.width = `${Math.round(((pr.xp - r.xp) / (nx.xp - r.xp)) * 100)}%`;
      $('rankMeta').textContent = `${(nx.xp - pr.xp).toLocaleString()} XP to ${nx.name}`;
    } else {
      $('rankBar').style.width = '100%';
      $('rankMeta').textContent = 'Max rank. Stay sharp, Soorma.';
    }
    const pathPct = Math.round(Math.min(pr.xp / SOORMA_XP, 1) * 100);
    $('pathFill').style.width = `${pathPct}%`;
    $('pathDot').style.left = `${pathPct}%`;
    $('luchaPct').textContent = `${luchaPct()}%`;
    $('streakVal').textContent = streakCount();

    const wp = weightProgress();
    const p = getProfile();
    if (wp) {
      $('weightGoalWrap').hidden = false;
      $('weightBar').style.width = `${Math.round(wp.frac * 100)}%`;
      $('weightMeta').textContent = `${fmtW(wp.start, p)} → ${fmtW(wp.target, p)}`;
      $('weightToGo').textContent = fmtW(wp.toGo, p).replace(' ', '');
      $('weightToGoLabel').textContent = 'to target';
    } else {
      $('weightGoalWrap').hidden = true;
      $('weightToGo').textContent = Math.round(((pr.xp - rankFor(pr.xp).xp) / Math.max(1, (nextRank(pr.xp)?.xp || pr.xp) - rankFor(pr.xp).xp)) * 100) + '%';
      $('weightToGoLabel').textContent = 'rank progress';
    }
  }

  function renderHome() {
    const p = getProfile();
    $('homeGreeting').textContent = p.name ? `Sat Sri Akaal, ${p.name}` : 'Sat Sri Akaal';
    $('homeDate').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    renderJourney();
    renderTodayTrain();
    renderFuel();
    updateRecentScans();
    icons();
  }

  function renderTodayTrain() {
    const plan = LS.get(K.plan, null);
    const el = $('todayTrain');
    if (!plan) {
      el.innerHTML = `<span class="tt-icon"><i data-lucide="dumbbell"></i></span>
        <span class="tt-text"><strong>No training plan yet</strong><span>Let Soorma build your week</span></span>
        <button class="pill-btn pill-primary pill-sm" data-go="Train">Build</button>`;
    } else {
      const d = plan.days[todayIdx()] || {};
      const done = !!LS.get(K.workouts, {})[today()];
      el.innerHTML = `<span class="tt-icon ${done ? 'done' : ''}"><i data-lucide="${done ? 'check' : d.rest ? 'moon' : 'dumbbell'}"></i></span>
        <span class="tt-text"><strong>${done ? 'Workout done. AKAAL!' : d.rest ? 'Rest day' : escapeHtml(d.focus || 'Training')}</strong>
        <span>${d.rest ? 'Recover like a Soorma' : `${(d.exercises || []).length} exercises today`}</span></span>
        <button class="pill-btn ${done || d.rest ? 'pill-ghost' : 'pill-kesri'} pill-sm" data-go="Train">${done || d.rest ? 'View' : 'Start'}</button>`;
    }
    el.querySelector('[data-go]').addEventListener('click', () => showView('Train'));
  }

  function getDailyMeals(d = today()) { return LS.get(K.daily(d), []) || []; }

  // Food log helpers shared by scans and Soorma AI.
  const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  function recentMeals(days = 7) {
    const out = [];
    for (let i = 0; i < days; i++) { const d = daysAgo(i); getDailyMeals(d).forEach(m => out.push({ ...m, date: d })); }
    return out;
  }
  function findMeal(id) {
    for (let i = 0; i < 8; i++) {
      const d = daysAgo(i), list = getDailyMeals(d);
      const idx = list.findIndex(m => String(m.id) === String(id));
      if (idx >= 0) return { date: d, list, idx, meal: list[idx] };
    }
    return null;
  }
  function itemTotals(items) {
    const s = k => (items || []).reduce((a, i) => a + (Number(i[k]) || 0), 0);
    return { calories: Math.round(s('calories')), protein: Math.round(s('protein_g')), carbs: Math.round(s('carbs_g')), fat: Math.round(s('fat_g') * 10) / 10 };
  }
  function saveMeal(entry, date = today()) {
    const list = getDailyMeals(date);
    list.unshift(entry);
    return LS.set(K.daily(date), list);
  }
  function awardMealXP(entry) {
    if (entry.junk) { addXP(-15); return ' · -15 XP'; }
    const meals = getDailyMeals();
    const n = meals.filter(x => !x.junk).length;
    const got = n <= 5 ? addXP(10, `meal-${n}-${today()}`) : 0;
    const prot = meals.reduce((a, x) => a + (x.protein || 0), 0);
    if (prot >= getGoals().p && addXP(25, `protein-${today()}`)) setTimeout(() => akaal('Protein target smashed. +25 XP.', 'flex'), 900);
    return got ? ' · +10 XP' : '';
  }
  function mealFromAnalysis(raw, m = 1) {
    const items = (raw.items || []).map(i => ({
      name: i.name, portion: i.portion || '',
      calories: Math.round((i.calories || 0) * m), protein_g: Math.round((i.protein_g || 0) * m),
      carbs_g: Math.round((i.carbs_g || 0) * m), fat_g: Math.round((i.fat_g || 0) * m * 10) / 10,
    }));
    const T = raw.totals || {};
    return {
      title: raw.meal_name || items.map(i => i.name).slice(0, 2).join(' & ') || 'Meal', items,
      calories: Math.round((T.calories || 0) * m), protein: Math.round((T.protein_g || 0) * m),
      carbs: Math.round((T.carbs_g || 0) * m), fat: Math.round((T.fat_g || 0) * m * 10) / 10, junk: !!raw.junk,
    };
  }
  async function fetchMealImage(q) {
    q = String(q || '').trim().toLowerCase().slice(0, 60);
    if (!q) return null;
    const cache = LS.get(K.imgcache, {});
    if (cache[q]) return cache[q];
    try {
      const d = await (await fetch(`/api/image?q=${encodeURIComponent(q)}`)).json();
      if (d.url) {
        cache[q] = d.url;
        const keys = Object.keys(cache); if (keys.length > 100) delete cache[keys[0]];
        LS.set(K.imgcache, cache);
      }
      return d.url || null;
    } catch { return null; }
  }

  function renderFuel() {
    const g = getGoals();
    const meals = getDailyMeals();
    const sum = k => meals.reduce((a, m) => a + (m[k] || 0), 0);
    const eaten = Math.round(sum('calories'));
    const left = g.cal - eaten;
    $('homeRemain').textContent = Math.abs(left).toLocaleString();
    $('homeRemainLabel').textContent = left >= 0 ? 'kcal left' : 'kcal over';
    $('homeEaten').textContent = eaten.toLocaleString();
    $('homeGoal').textContent = g.cal.toLocaleString();
    $('homeMealCount').textContent = meals.length;
    $('homeRing').style.strokeDashoffset = 326.7 * (1 - Math.min(eaten / g.cal, 1));
    $('homeRing').style.stroke = left < 0 ? 'var(--fat)' : '';
    [['P', 'protein', g.p], ['C', 'carbs', g.c], ['F', 'fat', g.f]].forEach(([k, f, goal]) => {
      const v = Math.round(sum(f));
      $(`hm${k}Bar`).style.width = `${Math.min(100, Math.round((v / goal) * 100))}%`;
      $(`hm${k}Val`).textContent = `${v} / ${goal}g`;
    });
    $('homeMealsSection').hidden = !meals.length;
    $('homeMealsList').innerHTML = meals.slice(0, 3).map(m => mealRow(m)).join('');
  }

  function mealRow(m, withDelete = false) {
    return `<div class="meal-item">
      <div class="meal-thumb">${m.thumbnail ? `<img src="${escapeHtml(m.thumbnail)}" alt="" onerror="this.remove()">` : '<i data-lucide="utensils"></i>'}</div>
      <div class="meal-details"><strong>${escapeHtml(m.title)}</strong>
        <span class="meal-meta">${escapeHtml(m.time)}${m.source === 'soorma' ? ' · via Soorma' : ''} · P ${m.protein}g · C ${m.carbs}g · F ${m.fat}g</span></div>
      <span class="cal-badge ${m.junk ? 'junk' : ''}">${m.calories} kcal</span>
      ${withDelete ? `<button class="del-btn" data-delete-id="${m.id}" aria-label="Remove"><i data-lucide="trash-2"></i></button>` : ''}
    </div>`;
  }

  const openCamera = () => { unlockVideo(); $('photoInput').click(); };
  $('scanHero').addEventListener('click', openCamera);
  $('tabScan').addEventListener('click', openCamera);
  $('openDailyBtn').addEventListener('click', openDaily);
  $('homeViewAll').addEventListener('click', openDaily);
  $('quickAsk').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('quickAskInput').value.trim();
    if (!q) return;
    $('quickAskInput').value = '';
    showView('Coach');
    sendCoach(q);
  });

  // ═══════════════ TRAIN ═══════════════
  let selDay = todayIdx();
  let planBusy = false;

  function normalizePlan(data) {
    const byName = {};
    (data.days || []).forEach(d => { byName[String(d.day || '').slice(0, 3).toLowerCase()] = d; });
    data.days = DAY_NAMES.map((n, i) => byName[n.toLowerCase()] || (data.days || [])[i] || { day: n, focus: 'Rest', rest: true, exercises: [] });
    data.days.forEach((d, i) => { d.day = DAY_NAMES[i]; d.exercises = Array.isArray(d.exercises) ? d.exercises : []; });
    data.created = today();
    return data;
  }
  const compactPlan = plan => plan ? { name: plan.name, days: plan.days.map(d => ({ day: d.day, focus: d.focus, rest: !!d.rest, exercises: (d.exercises || []).map(e => ({ name: e.name, sets: e.sets, reps: e.reps, rest_sec: e.rest_sec, cue: e.cue })) })) } : null;

  // propose = true: store as a pending change the user must accept (plan mode).
  async function generatePlan(note, propose = false) {
    const current = LS.get(K.plan, null);
    const data = await api('/api/plan', { profile: profileForAI(), note: note || '', current_plan: propose ? compactPlan(current) : null });
    if (data.error) throw new Error(data.error);
    const plan = normalizePlan(data);
    if (propose && current) setProposal(plan, data.summary || 'Updated plan', 'train');
    else LS.set(K.plan, plan);
    return plan;
  }

  // ── Plan mode: pending changes the user accepts or rejects
  function setProposal(plan, summary, from) {
    const old = LS.get(K.proposal, null);
    if (old) markProposalCards(old.id, 'Replaced by a newer change');
    const pr = { id: `p${Date.now().toString(36)}`, plan, summary, from, created: Date.now() };
    LS.set(K.proposal, pr);
    return pr;
  }
  function markProposalCards(id, status) {
    const hist = getCoach();
    let changed = false;
    hist.forEach(m => { if (m.role === 'card' && m.card.proposalId === id && !m.card.status) { m.card.status = status; changed = true; } });
    if (changed) LS.set(K.coach, hist);
  }
  function resolveProposal(id, accept) {
    const pr = LS.get(K.proposal, null);
    if (!pr || pr.id !== id) { showToast('That change is no longer pending.'); return; }
    if (accept) { LS.set(K.plan, pr.plan); selDay = todayIdx(); showToast('Plan updated. Chak de!'); }
    else showToast('Rejected. Your plan is unchanged.');
    localStorage.removeItem(K.proposal);
    markProposalCards(id, accept ? 'Accepted' : 'Rejected');
    if (currentView === 'Train') renderTrain();
    if (currentView === 'Coach') renderCoach();
    if (currentView === 'Home') renderHome();
  }
  function planDiffHtml(oldP, newP) {
    if (!oldP) return newP.days.map(d => `<div class="pd-row"><b>${d.day}</b><div>${escapeHtml(d.focus || (d.rest ? 'Rest' : ''))}</div></div>`).join('');
    const rows = newP.days.map((d, i) => {
      const o = oldP.days[i] || { exercises: [] };
      const on = (o.exercises || []).map(e => e.name), nn = d.exercises.map(e => e.name);
      const added = nn.filter(n => !on.includes(n)), removed = on.filter(n => !nn.includes(n));
      const dose = d.exercises.filter(e => { const x = (o.exercises || []).find(y => y.name === e.name); return x && (String(x.sets) !== String(e.sets) || String(x.reps) !== String(e.reps)); });
      if ((o.focus || '') === (d.focus || '') && !!o.rest === !!d.rest && !added.length && !removed.length && !dose.length) return '';
      return `<div class="pd-row"><b>${d.day}</b><div>
        ${(o.focus || '') !== (d.focus || '') ? `<span class="pd-old">${escapeHtml(o.focus || 'Rest')}</span> → ` : ''}<span>${escapeHtml(d.focus || (d.rest ? 'Rest' : ''))}</span>
        ${added.map(n => `<div class="pd-add">+ ${escapeHtml(n)}</div>`).join('')}
        ${removed.map(n => `<div class="pd-rem">− ${escapeHtml(n)}</div>`).join('')}
        ${dose.map(e => `<div class="pd-chg">~ ${escapeHtml(e.name)}: ${escapeHtml(e.sets)} × ${escapeHtml(e.reps)}</div>`).join('')}
      </div></div>`;
    }).join('');
    return rows || '<p class="muted-sm">Same exercises, small tweaks to cues or rest.</p>';
  }
  function proposalHtml(pr) {
    return `<span class="ac-label">Plan change · review before it applies</span>
      <strong class="pd-title">${escapeHtml(pr.plan.name || 'Your plan')}</strong>
      ${pr.summary ? `<p class="muted-sm">${escapeHtml(pr.summary)}</p>` : ''}
      <div class="plan-diff">${planDiffHtml(LS.get(K.plan, null), pr.plan)}</div>
      <div class="pd-actions">
        <button class="pill-btn pill-kesri" data-accept="${pr.id}"><i data-lucide="check"></i><span>Accept</span></button>
        <button class="pill-btn pill-ghost" data-reject="${pr.id}"><i data-lucide="x"></i><span>Reject</span></button>
      </div>`;
  }
  function bindProposal(root) {
    root.querySelectorAll('[data-accept]').forEach(b => b.addEventListener('click', () => resolveProposal(b.dataset.accept, true)));
    root.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', () => resolveProposal(b.dataset.reject, false)));
  }

  function weekDates() {
    const start = new Date(); start.setDate(start.getDate() - todayIdx());
    return DAY_NAMES.map((_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return localDate(d); });
  }

  function renderTrain() {
    const root = $('trainRoot');
    const plan = LS.get(K.plan, null);
    const p = getProfile();

    if (!plan) {
      root.innerHTML = `<div class="card empty-plan">
        <img src="${mascot('flex')}" alt="">
        <h3 style="font-family:var(--serif)">No plan yet, veer</h3>
        <p class="muted">Soorma builds your week from your goal, schedule and experience.</p>
        <button class="pill-btn pill-kesri block" id="buildPlan" ${planBusy ? 'disabled' : ''}>${planBusy ? 'Forging…' : 'Build my plan'}</button>
        <p class="ob-err" id="planErr"></p>
      </div>`;
      $('buildPlan').addEventListener('click', () => rebuildPlan(''));
      icons();
      return;
    }

    const workouts = LS.get(K.workouts, {});
    const dates = weekDates();
    const trainIdx = plan.days.map((d, i) => d.rest ? -1 : i).filter(i => i >= 0);
    const doneCount = trainIdx.filter(i => workouts[dates[i]]).length;
    const d = plan.days[selDay];
    const isToday = selDay === todayIdx();
    const doneToday = !!workouts[today()];
    const checks = (LS.get(K.checks, {})[today()]) || [];
    const wp = weightProgress();

    const pending = LS.get(K.proposal, null);
    root.innerHTML = `
      ${pending ? `<div class="card proposal-card">${proposalHtml(pending)}</div>` : ''}
      <div class="train-head">
        <span class="kicker">Training plan</span>
        <h2>${escapeHtml(plan.name || 'Your Soorma plan')}</h2>
        <div class="weight-goal">
          <div class="weight-goal-head"><span>This week</span><span>${doneCount} / ${trainIdx.length} workouts</span></div>
          <div class="bar"><i class="kesri-fill" style="width:${trainIdx.length ? Math.round(doneCount / trainIdx.length * 100) : 0}%"></i></div>
        </div>
        ${plan.message ? `<div class="plan-msg"><img src="${mascot('arms')}" alt=""><span>${escapeHtml(plan.message)}</span></div>` : ''}
      </div>

      <div class="week-strip">
        ${plan.days.map((x, i) => `<button class="day-pill ${x.rest ? '' : 'train'} ${workouts[dates[i]] ? 'done' : ''} ${i === todayIdx() ? 'today' : ''} ${i === selDay ? 'sel' : ''}" data-day="${i}">
          ${DAY_NAMES[i]}<span class="dot"></span></button>`).join('')}
      </div>

      <div class="card">
        <div class="day-title"><h3>${escapeHtml(d.focus || (d.rest ? 'Rest' : 'Training'))}</h3><span class="muted-sm">${isToday ? 'Today' : DAY_NAMES[selDay]}</span></div>
        ${d.rest ? '<p class="muted-sm" style="margin-bottom:6px">Rest day. Recover like a Soorma: sleep, water, walk.</p>' : ''}
        <div class="ex-list">
          ${d.exercises.map((e, i) => `<div class="ex ${isToday && (checks.includes(i) || doneToday) ? 'on' : ''}" data-ex="${i}">
            ${isToday && !d.rest ? `<button class="ex-check" aria-label="Done"><i data-lucide="check"></i></button>` : ''}
            <div class="ex-body">
              <div class="ex-name">${escapeHtml(e.name)}</div>
              <div class="ex-dose">${e.sets ? `${escapeHtml(e.sets)} × ` : ''}${escapeHtml(e.reps || '')}${e.rest_sec ? ` · rest ${escapeHtml(e.rest_sec)}s` : ''}</div>
              ${e.cue ? `<div class="ex-cue">${escapeHtml(e.cue)}</div>` : ''}
            </div>
          </div>`).join('')}
        </div>
        ${isToday && !d.rest ? `<button class="pill-btn ${doneToday ? 'pill-ghost' : 'pill-kesri'} block" id="finishWorkout" style="margin-top:14px" ${doneToday ? 'disabled' : ''}>
          ${doneToday ? 'Done today. AKAAL!' : 'Finish workout · +60 XP'}</button>` : ''}
      </div>

      <div class="card">
        <div class="section-label-row"><span class="section-label">Body goal</span><span class="muted-sm">${p.targetKg ? `Target ${fmtW(p.targetKg, p)}` : 'Set a target in Me'}</span></div>
        ${wp ? `<div class="bar"><i class="ink-fill" style="width:${Math.round(wp.frac * 100)}%"></i></div>
          <span class="bar-meta">Now ${fmtW(wp.cur, p)} · ${fmtW(wp.toGo, p)} to go</span>` : ''}
        <form class="weight-log" id="weightForm">
          <input id="weightInput" type="number" inputmode="decimal" step="0.1" placeholder="Today's weight (${isImperial(p) ? 'lb' : 'kg'})">
          <button class="pill-btn pill-primary" type="submit">Log · +5 XP</button>
        </form>
      </div>

      <div class="card rebuild">
        <span class="section-label">Change the plan</span>
        <p class="muted-sm">Soorma drafts the change, you review it and accept or reject. You can also just ask him in the Soorma tab.</p>
        <textarea id="planNote" placeholder="e.g. only 3 days this week, my knee hurts, no barbell"></textarea>
        <button class="pill-btn pill-ghost" id="rebuildBtn" ${planBusy ? 'disabled' : ''}>${planBusy ? 'Drafting…' : 'Draft changes'}</button>
        <p class="ob-err" id="planErr"></p>
      </div>`;

    root.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => { selDay = +b.dataset.day; renderTrain(); }));
    root.querySelectorAll('.ex-check').forEach(b => b.addEventListener('click', () => {
      if (doneToday) return;
      const i = +b.closest('.ex').dataset.ex;
      const all = LS.get(K.checks, {});
      const list = new Set(all[today()] || []);
      list.has(i) ? list.delete(i) : list.add(i);
      LS.set(K.checks, { [today()]: [...list] });
      b.closest('.ex').classList.toggle('on', list.has(i));
    }));
    const fin = $('finishWorkout');
    if (fin) fin.addEventListener('click', () => {
      const n = (LS.get(K.checks, {})[today()] || []).length;
      if (n === 0 && !confirm('Nothing ticked off. Did you really finish it?')) return;
      const w = LS.get(K.workouts, {});
      w[today()] = true;
      const cutoff = daysAgo(30);
      Object.keys(w).forEach(k => { if (k < cutoff) delete w[k]; });
      LS.set(K.workouts, w);
      addXP(60, `workout-${today()}`);
      akaal('Workout done. +60 XP. Chardi Kala!', 'roar');
      renderTrain();
    });
    $('weightForm').addEventListener('submit', e => {
      e.preventDefault();
      const v = parseFloat($('weightInput').value);
      if (!(v > 0)) return;
      logWeight(isImperial() ? v / LB : v);
      showToast('Weight logged. +5 XP');
      renderTrain();
    });
    $('rebuildBtn').addEventListener('click', () => rebuildPlan($('planNote').value.trim()));
    bindProposal(root);
    icons();
  }

  async function rebuildPlan(note) {
    if (planBusy) return;
    planBusy = true;
    renderTrain();
    try {
      const hadPlan = !!LS.get(K.plan, null);
      await generatePlan(note, hadPlan);
      selDay = todayIdx();
      showToast(hadPlan ? 'Draft ready. Review it at the top.' : 'New plan forged.');
    } catch (err) {
      planBusy = false;
      renderTrain();
      const e = $('planErr'); if (e) e.textContent = err.message || 'Could not reach Soorma. Try again.';
      return;
    }
    planBusy = false;
    if (currentView === 'Train') { renderTrain(); $('mainContent').scrollTop = 0; }
  }

  // ═══════════════ SOORMA AI (coach) ═══════════════
  // Soorma can act: log / edit / delete meals (with Undo) and propose plan changes (accept / reject).
  let coachBusy = false;
  const getCoach = () => LS.get(K.coach, []);
  const undoFns = {};
  function coachBubble(role, text, cls = '') {
    const b = document.createElement('div');
    b.className = `bubble ${role} ${cls}`.trim();
    b.textContent = text;
    $('coachThread').appendChild(b);
    return b;
  }
  function coachNote(text) {
    const n = document.createElement('div');
    n.className = 'coach-note';
    n.innerHTML = `<i data-lucide="brain"></i><span>${escapeHtml(text)}</span>`;
    $('coachThread').appendChild(n);
  }
  function renderCard(card) {
    const el = document.createElement('div');
    el.className = `action-card ${card.kind}`;
    el.dataset.cardId = card.id;
    if (card.kind === 'plan') {
      const pr = LS.get(K.proposal, null);
      if (!card.status && pr && pr.id === card.proposalId) {
        el.innerHTML = proposalHtml(pr);
        bindProposal(el);
      } else {
        el.innerHTML = `<span class="ac-label">Plan change</span><strong class="pd-title">${escapeHtml(card.summary || 'Plan change')}</strong>
          <span class="ac-status">${escapeHtml(card.status || 'No longer pending')}</span>`;
      }
    } else {
      el.innerHTML = `
        <div class="ac-img">${card.img ? `<img src="${escapeHtml(card.img)}" alt="" onerror="this.remove()">` : `<i data-lucide="${card.kind === 'error' ? 'alert-circle' : 'utensils'}"></i>`}</div>
        <div class="ac-body">
          <span class="ac-label">${escapeHtml(card.label)}</span>
          <strong>${escapeHtml(card.title)}</strong>
          ${card.meta ? `<span class="ac-meta">${escapeHtml(card.meta)}</span>` : ''}
          ${card.img && card.imgSource ? `<span class="ac-credit">Photo: ${escapeHtml(card.imgSource)}</span>` : ''}
        </div>
        ${card.undone ? '<span class="ac-status">Undone</span>' : undoFns[card.id] ? '<button class="pill-btn pill-ghost pill-sm ac-undo">Undo</button>' : ''}`;
      const u = el.querySelector('.ac-undo');
      if (u) u.addEventListener('click', () => {
        const fn = undoFns[card.id];
        if (!fn) return;
        fn(); delete undoFns[card.id];
        const hist = getCoach();
        hist.forEach(m => { if (m.role === 'card' && m.card.id === card.id) m.card.undone = true; });
        LS.set(K.coach, hist);
        u.replaceWith(Object.assign(document.createElement('span'), { className: 'ac-status', textContent: 'Undone' }));
        renderFuel(); renderJourney();
        showToast('Undone');
      });
    }
    $('coachThread').appendChild(el);
    icons();
    return el;
  }
  function scrollCoach() { const m = $('mainContent'); m.scrollTop = m.scrollHeight; }
  function renderCoach() {
    const thread = $('coachThread');
    thread.innerHTML = '';
    const p = getProfile();
    coachBubble('ai', `Sat Sri Akaal${p.name ? `, ${p.name}` : ', veer'}. No excuses in here. Ask about food or training, tell me what you ate and I'll log it, or tell me what to change in your plan.`);
    getCoach().forEach(m => {
      if (m.role === 'card') renderCard(m.card);
      else if (m.role === 'note') coachNote(m.text);
      else coachBubble(m.role, m.text, m.cls || '');
    });
    $('coachChips').hidden = getCoach().length > 0;
    icons();
    setTimeout(scrollCoach, 30);
  }
  function coachContext() {
    const g = getGoals();
    const todays = getDailyMeals();
    const sum = k => Math.round(todays.reduce((a, m) => a + (m[k] || 0), 0));
    const plan = LS.get(K.plan, null);
    const d = plan?.days?.[todayIdx()];
    const pr = getProg();
    const p = getProfile();
    const meals = recentMeals(7).slice(0, 35);
    const counts = {};
    meals.forEach(m => (m.items?.length ? m.items.map(i => i.name) : [m.title]).forEach(n => { const k = String(n).toLowerCase(); counts[k] = (counts[k] || 0) + 1; }));
    const fmt = ts => new Date(ts).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const scans = getHistory().filter(h => Date.now() - new Date(h.timestamp).getTime() < 48 * 3600e3).slice(0, 8);
    return {
      now: fmt(Date.now()),
      today: today(),
      eaten_today: { calories: sum('calories'), protein_g: sum('protein'), carbs_g: sum('carbs'), fat_g: sum('fat') },
      targets: { calories: g.cal, protein_g: g.p, carbs_g: g.c, fat_g: g.f },
      food_log_7_days: meals.map(m => ({
        meal_id: String(m.id), date: m.date, time: m.time, title: m.title, source: m.source || 'scan',
        calories: m.calories, protein_g: m.protein, carbs_g: m.carbs, fat_g: m.fat, junk: !!m.junk,
        items: (m.items || []).map(i => `${i.name}${i.portion ? ` (${i.portion})` : ''}`),
      })),
      recent_scans_48h: scans.map(h => ({
        when: fmt(h.timestamp), meal: h.items, calories: Math.round(h.calories), logged: !!h.logged,
        items: (h.fullData?.items || []).map(i => `${i.name}${i.portion ? ` (${i.portion})` : ''}`), junk: !!h.fullData?.junk,
      })),
      frequent_foods: Object.entries(counts).filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, c]) => `${n} x${c}`),
      progress: { xp: pr.xp, rank: rankFor(pr.xp).name, streak_days: streakCount(), lucha_pct: luchaPct() },
      weight: { current_kg: p.weightKg ? Math.round(p.weightKg * 10) / 10 : null, target_kg: p.targetKg ? Math.round(p.targetKg * 10) / 10 : null },
      todays_training: d ? { focus: d.focus, rest: !!d.rest, done: !!LS.get(K.workouts, {})[today()] } : null,
      current_plan: compactPlan(plan),
      pending_plan_change: LS.get(K.proposal, null)?.summary || null,
    };
  }

  function resolveDate(s) {
    s = String(s || 'today').toLowerCase();
    if (s === 'yesterday') return daysAgo(1);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s) && s <= today() && s >= daysAgo(7)) return s;
    return today();
  }
  const macroLine = e => `${e.calories} kcal · P ${e.protein}g · C ${e.carbs}g · F ${e.fat}g`;

  // Execute Soorma's actions. Returns cards to show; images are attached afterwards.
  function applyActions(actions) {
    const out = [];
    actions.forEach((a, i) => {
      const cid = `c${Date.now().toString(36)}${i}`;
      if (a.type === 'log_meal') {
        const date = resolveDate(a.date);
        const t = itemTotals(a.items);
        const entry = { id: Date.now() + i, time: a.time || nowTime(), title: a.title, items: a.items, ...t, junk: !!a.junk, source: 'soorma', thumbnail: '' };
        if (!saveMeal(entry, date)) { out.push({ card: { id: cid, kind: 'error', label: 'Not logged', title: 'Browser storage is full' } }); return; }
        const xp = date === today() ? awardMealXP(entry) : '';
        undoFns[cid] = () => { const f = findMeal(entry.id); if (f) { f.list.splice(f.idx, 1); LS.set(K.daily(f.date), f.list); } };
        out.push({ card: { id: cid, kind: 'meal', label: `${date === today() ? 'Logged' : `Logged for ${date === daysAgo(1) ? 'yesterday' : date}`}${xp}`, title: entry.title, meta: macroLine(entry), img: '' }, mealId: entry.id, imageQuery: a.image_query || a.title });
      } else if (a.type === 'edit_meal') {
        const f = findMeal(a.meal_id);
        if (!f) { out.push({ card: { id: cid, kind: 'error', label: 'Could not edit', title: "Couldn't find that meal in the last 7 days" } }); return; }
        const before = JSON.parse(JSON.stringify(f.meal));
        const t = itemTotals(a.items);
        Object.assign(f.meal, { title: a.title, items: a.items, ...t, junk: !!a.junk, edited: true });
        f.list[f.idx] = f.meal;
        LS.set(K.daily(f.date), f.list);
        undoFns[cid] = () => { const g = findMeal(before.id); if (g) { g.list[g.idx] = before; LS.set(K.daily(g.date), g.list); } };
        const needImg = !f.meal.thumbnail || f.meal.source === 'soorma';
        out.push({ card: { id: cid, kind: 'meal', label: `Updated (was ${before.title})`, title: f.meal.title, meta: macroLine(f.meal), img: needImg ? '' : f.meal.thumbnail }, mealId: f.meal.id, imageQuery: needImg ? (a.image_query || a.title) : null });
      } else if (a.type === 'delete_meal') {
        const f = findMeal(a.meal_id);
        if (!f) return;
        const removed = f.list.splice(f.idx, 1)[0];
        LS.set(K.daily(f.date), f.list);
        undoFns[cid] = () => { const list = getDailyMeals(f.date); list.splice(Math.min(f.idx, list.length), 0, removed); LS.set(K.daily(f.date), list); };
        out.push({ card: { id: cid, kind: 'meal', label: 'Removed from log', title: removed.title, meta: macroLine(removed), img: removed.thumbnail || '' } });
      } else if (a.type === 'propose_plan') {
        const pr = setProposal(normalizePlan(a.plan), a.summary, 'chat');
        out.push({ card: { id: cid, kind: 'plan', proposalId: pr.id, summary: a.summary || 'Plan change' } });
      }
    });
    return out;
  }

  async function attachImage(r) {
    const url = await fetchMealImage(r.imageQuery);
    if (!url) return;
    const f = findMeal(r.mealId);
    if (f) { f.meal.thumbnail = url; f.list[f.idx] = f.meal; LS.set(K.daily(f.date), f.list); }
    const hist = getCoach();
    hist.forEach(m => { if (m.role === 'card' && m.card.id === r.card.id) { m.card.img = url; m.card.imgSource = 'Wikipedia'; } });
    LS.set(K.coach, hist);
    const el = document.querySelector(`[data-card-id="${r.card.id}"] .ac-img`);
    if (el) el.innerHTML = `<img src="${escapeHtml(url)}" alt="" onerror="this.remove()">`;
    renderFuel();
  }

  async function sendCoach(text) {
    if (coachBusy) return;
    unlockVideo();
    coachBusy = true;
    $('coachSend').disabled = true;
    $('coachChips').hidden = true;
    const hist = getCoach();
    coachBubble('user', text);
    const typing = coachBubble('ai', 'Soorma is typing…', 'typing');
    scrollCoach();
    try {
      const data = await api('/api/coach', {
        message: text,
        history: hist.filter(m => m.role === 'user' || m.role === 'ai').slice(-10),
        profile: profileForAI(),
        context: coachContext(),
      });
      typing.remove();
      if (data.error) { coachBubble('ai', data.error, 'error'); return; }
      const cls = data.verdict === 'lucha' ? 'shame' : data.verdict === 'soorma' ? 'praise' : '';
      hist.push({ role: 'user', text }, { role: 'ai', text: data.reply, cls });
      coachBubble('ai', data.reply, cls);

      if (data.memory_remove?.length) removeMemory(data.memory_remove);
      const learned = addMemory(data.memory_add || []);

      const results = applyActions(data.actions || []);
      results.forEach(r => { hist.push({ role: 'card', card: r.card }); renderCard(r.card); });
      if (learned.length) {
        const note = `Soorma will remember: ${learned.join(' · ')}`;
        hist.push({ role: 'note', text: note });
        coachNote(note);
      }
      LS.set(K.coach, hist.slice(-60));
      results.filter(r => r.imageQuery).forEach(attachImage);
      if (results.length) { renderFuel(); renderJourney(); }
      icons();

      if (data.verdict === 'lucha') showShame('SHAMEFUL, SHAMEFUL, SHAMEFUL.', 'A Soorma doesn\'t even ask that.');
      if (data.verdict === 'soorma') akaal('That\'s Soorma behaviour. Keep it up.', 'flex');
    } catch {
      typing.remove();
      coachBubble('ai', 'Could not reach Soorma. Check your connection.', 'error');
    } finally {
      coachBusy = false;
      $('coachSend').disabled = false;
      scrollCoach();
    }
  }
  $('coachForm').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('coachInput').value.trim();
    if (!q) return;
    $('coachInput').value = '';
    sendCoach(q);
  });
  document.querySelectorAll('#coachChips .chip').forEach(c => c.addEventListener('click', () => sendCoach(c.dataset.q)));
  $('coachClear').addEventListener('click', () => {
    if (!getCoach().length || confirm('Start a new chat? Soorma keeps his memory and your log.')) { LS.set(K.coach, []); renderCoach(); }
  });

  // ═══════════════ ME (profile form) ═══════════════
  const pf = {
    name: $('pfName'), units: $('pfUnits'), age: $('pfAge'), sex: $('pfSex'), weight: $('pfWeight'), height: $('pfHeight'),
    target: $('pfTarget'), goal: $('pfGoal'), where: $('pfWhere'), days: $('pfDays'), exp: $('pfExp'), min: $('pfMin'), notes: $('pfNotes'),
  };
  function fillProfileForm() {
    const p = getProfile();
    const imp = isImperial(p);
    pf.units.value = p.units || 'imperial';
    document.querySelectorAll('.u-w').forEach(e => { e.textContent = imp ? 'lb' : 'kg'; });
    document.querySelectorAll('.u-h').forEach(e => { e.textContent = imp ? 'in' : 'cm'; });
    pf.name.value = p.name || '';
    pf.age.value = p.age || '';
    pf.sex.value = p.sex || '';
    pf.weight.value = p.weightKg ? Math.round(p.weightKg * (imp ? LB : 1) * 10) / 10 : '';
    pf.height.value = p.heightCm ? Math.round(p.heightCm * (imp ? IN : 1) * 10) / 10 : '';
    pf.target.value = p.targetKg ? Math.round(p.targetKg * (imp ? LB : 1) * 10) / 10 : '';
    pf.goal.value = p.soormaGoal || 'shredded';
    pf.where.value = p.trainWhere || 'gym';
    pf.days.value = String(p.trainDays || 4);
    pf.exp.value = p.experience || 'beginner';
    pf.min.value = String(p.sessionMin || 45);
    pf.notes.value = p.notes || '';
    renderTargetCard();
    const q = LS.get(K.quiz, null);
    $('meStart').textContent = q ? `Started at ${q.luchaPct}% Lucha` : 'Chardi Kala';
    renderMemory();
  }
  function readProfileForm() {
    const p = getProfile();
    const imp = pf.units.value === 'imperial';
    const num = el => { const v = parseFloat(el.value); return v > 0 ? v : null; };
    const w = num(pf.weight), h = num(pf.height), t = num(pf.target);
    Object.assign(p, {
      units: pf.units.value,
      name: pf.name.value.trim(),
      age: num(pf.age) ? Math.round(num(pf.age)) : null,
      sex: pf.sex.value,
      weightKg: w ? w / (imp ? LB : 1) : null,
      heightCm: h ? h / (imp ? IN : 1) : null,
      targetKg: t ? t / (imp ? LB : 1) : null,
      soormaGoal: pf.goal.value,
      trainWhere: pf.where.value,
      trainDays: +pf.days.value,
      experience: pf.exp.value,
      sessionMin: +pf.min.value,
      notes: pf.notes.value.trim(),
    });
    if (!p.startKg && p.weightKg) p.startKg = p.weightKg;
    saveProfile(p);
    renderTargetCard();
  }
  function renderTargetCard() {
    const p = getProfile();
    if (p.age && p.weightKg && p.heightCm) {
      const g = getGoals();
      $('pfTargetCard').innerHTML = `<span>Daily target</span><strong>${g.cal.toLocaleString()} kcal</strong><small>${g.p}g protein · ${g.c}g carbs · ${g.f}g fat</small>`;
    } else {
      $('pfTargetCard').innerHTML = '<small>Add age, weight and height to get your daily target.</small>';
    }
  }
  pf.units.addEventListener('change', () => { const p = getProfile(); p.units = pf.units.value; saveProfile(p); fillProfileForm(); });
  Object.entries(pf).forEach(([k, el]) => { if (k !== 'units') { el.addEventListener('input', readProfileForm); el.addEventListener('change', readProfileForm); } });
  function renderMemory() {
    const mem = getMemory();
    $('memList').innerHTML = mem.length ? mem.slice().reverse().map(m => `<div class="mem-item"><span>${escapeHtml(m.text)}</span>
      <button class="del-btn" data-mem="${m.id}" aria-label="Forget"><i data-lucide="x"></i></button></div>`).join('')
      : '<p class="muted-sm">Nothing yet. Chat with Soorma or add something below.</p>';
    $('memList').querySelectorAll('[data-mem]').forEach(b => b.addEventListener('click', () => { removeMemory([b.dataset.mem]); renderMemory(); }));
    $('memClear').hidden = !mem.length;
    icons();
  }
  $('memForm').addEventListener('submit', e => {
    e.preventDefault();
    const t = $('memInput').value.trim();
    if (!t) return;
    addMemory([t]);
    $('memInput').value = '';
    renderMemory();
    showToast('Soorma will remember that.');
  });
  $('memClear').addEventListener('click', () => { if (confirm("Wipe everything Soorma remembers about you?")) { LS.set(K.memory, []); renderMemory(); } });
  $('meDaily').addEventListener('click', openDaily);
  $('meHistory').addEventListener('click', openHistory);
  $('meInstall').addEventListener('click', () => $('installModal').classList.add('open'));
  $('meRedo').addEventListener('click', () => startOnboarding());
  $('meReset').addEventListener('click', () => {
    if (!confirm('Delete everything: profile, plan, XP, logs and chat? This cannot be undone.')) return;
    Object.keys(localStorage).filter(k => k.startsWith('sucha_') || k.startsWith('nutrisnap_')).forEach(k => localStorage.removeItem(k));
    location.reload();
  });

  // ═══════════════ ONBOARDING ═══════════════
  const QUIZ = [
    { q: 'How often do you actually train?', a: ['5+ days a week', '3 to 4 days a week', '1 to 2 days a week', "What's training?"] },
    { q: 'When do you usually wake up?', a: ['Before 6am', '6 to 8am', '8 to 10am', 'Whenever I feel like it'] },
    { q: 'How do you sleep?', a: ['7 to 9 hours, same time daily', '7 to 9 hours, random times', '5 to 6 hours', 'Scrolling till 3am'] },
    { q: 'Daily phone scroll time?', a: ['Under 1 hour', '1 to 3 hours', '3 to 5 hours', "Don't ask"] },
    { q: 'How much water do you drink?', a: ['3 litres or more', '2 to 3 litres', 'About a litre', 'Chai counts, right?'] },
    { q: 'Last time you skipped a planned workout?', a: ['Never', 'This month', 'This week', "I don't plan them"] },
  ];
  const JUNK = ['Fast food', 'Soda or sugary drinks', 'Energy drinks', 'Chips and packaged snacks', 'Sweets, mithai, desserts', 'Fried snacks (pakore, samose)', 'Late-night eating', 'Takeout 3+ times a week', 'Alcohol'];
  const STEPS = ['welcome', 'quiz', 'result', 'junk', 'goal', 'training', 'body', 'plan', 'install'];
  let ob = null;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function startOnboarding() {
    const p = getProfile();
    ob = {
      step: 0, qi: 0, quiz: [], junk: [], pct: 0,
      goal: p.soormaGoal || '', where: p.trainWhere || 'gym', days: p.trainDays || 4, exp: p.experience || '', min: p.sessionMin || 45,
      planState: 'idle', planErr: '',
    };
    $('onboard').hidden = false;
    obRender();
  }
  function obGo(n) { ob.step = n; obRender(); }
  function obNext() {
    let n = ob.step + 1;
    if (STEPS[n] === 'install' && isStandalone()) n++;
    if (n >= STEPS.length) return finishOnboarding();
    obGo(n);
  }
  $('obBack').addEventListener('click', () => {
    if (!ob) return;
    if (STEPS[ob.step] === 'quiz' && ob.qi > 0) { ob.qi--; return obRender(); }
    if (STEPS[ob.step] === 'junk') return obGo(STEPS.indexOf('result'));
    if (ob.step > 0) obGo(STEPS[ob.step - 1] === 'result' ? STEPS.indexOf('quiz') : ob.step - 1);
  });

  function obRender() {
    const s = STEPS[ob.step];
    const prog = s === 'quiz' ? (1 + ob.qi / QUIZ.length) : ob.step;
    $('obProg').style.width = `${Math.round((prog / (STEPS.length - 1)) * 100)}%`;
    $('obBack').classList.toggle('invisible', ob.step === 0 || (s === 'plan' && ob.planState === 'loading'));
    const body = $('obBody');
    const fresh = body.cloneNode(false); // restart entry animation
    body.replaceWith(fresh);
    OB[s](fresh);
    fresh.scrollTop = 0;
    icons();
  }

  const OB = {
    welcome(el) {
      el.innerHTML = `
        <img class="ob-logo" src="assets/logo.webp" alt="Sucha Nutrition">
        <img class="ob-hero" src="${mascot('arms')}" alt="">
        <h1>From <em>Lucha</em> to <em>Soorma</em>.</h1>
        <p class="lead">Sat Sri Akaal, veer. Before Soorma trains you, let's find out how Lucha you really are. Be honest.</p>
        <div class="ob-spacer"></div>
        <button class="ob-cta kesri" id="obGo">How Lucha am I?</button>`;
      $('obGo').addEventListener('click', obNext);
    },
    quiz(el) {
      const q = QUIZ[ob.qi];
      el.innerHTML = `
        <img class="ob-hero sm" src="${mascot('point')}" alt="">
        <span class="ob-count">How Lucha are you? · ${ob.qi + 1} of ${QUIZ.length}</span>
        <div class="ob-q">${escapeHtml(q.q)}</div>
        <div class="ob-options">${q.a.map((a, i) => `<button class="ob-opt ${ob.quiz[ob.qi] === i ? 'on' : ''}" data-i="${i}">${escapeHtml(a)}</button>`).join('')}</div>`;
      el.querySelectorAll('.ob-opt').forEach(b => b.addEventListener('click', () => {
        ob.quiz[ob.qi] = +b.dataset.i;
        if (ob.qi < QUIZ.length - 1) { ob.qi++; return obRender(); }
        ob.pct = Math.round((ob.quiz.reduce((a, v) => a + v, 0) / (QUIZ.length * 3)) * 100);
        obGo(STEPS.indexOf('result'));
        // Called inside the tap, so the video can play with sound.
        if (ob.pct > 30) showShame('SHAMEFUL.', `${ob.pct}% Lucha. Soorma is not impressed.`);
      }));
    },
    result(el) {
      const pct = ob.pct;
      const line = pct <= 30 ? "Not bad. There's a Soorma in there. Let's bring him out."
        : pct <= 60 ? 'Lucha behaviour. We fix that starting today.'
        : 'Full Lucha. Shameful. But every Soorma started somewhere.';
      el.innerHTML = `
        <img class="ob-hero" src="${mascot(pct > 30 ? 'roar' : 'flex')}" alt="">
        <div class="ob-meter">
          <span class="ob-count">Your Lucha level</span>
          <span class="big">${pct}%</span>
          <div class="bar"><i class="kesri-fill" style="width:${pct}%"></i></div>
        </div>
        <p class="lead">${line}</p>
        <div class="ob-spacer"></div>
        <button class="ob-cta" id="obGo">Keep going</button>`;
      $('obGo').addEventListener('click', obNext);
    },
    junk(el) {
      el.innerHTML = `
        <span class="ob-count">Diet check</span>
        <h1>How junk is your diet?</h1>
        <p class="lead">Tick everything you eat or drink in a normal week. Soorma will know if you lie.</p>
        <div class="chips" id="junkChips">
          ${JUNK.map(j => `<button class="chip ${ob.junk.includes(j) ? 'on' : ''}" data-j="${escapeHtml(j)}">${escapeHtml(j)}</button>`).join('')}
          <button class="chip ${ob.junk[0] === 'none' ? 'on' : ''}" data-j="none">None. I eat clean.</button>
        </div>
        <div class="ob-spacer"></div>
        <button class="ob-cta" id="obGo" ${ob.junk.length ? '' : 'disabled'}>Continue</button>`;
      el.querySelectorAll('[data-j]').forEach(b => b.addEventListener('click', () => {
        const j = b.dataset.j;
        if (j === 'none') ob.junk = ob.junk[0] === 'none' ? [] : ['none'];
        else {
          ob.junk = ob.junk.filter(x => x !== 'none');
          ob.junk = ob.junk.includes(j) ? ob.junk.filter(x => x !== j) : ob.junk.concat(j);
        }
        el.querySelectorAll('[data-j]').forEach(c => c.classList.toggle('on', ob.junk.includes(c.dataset.j)));
        $('obGo').disabled = !ob.junk.length;
      }));
      $('obGo').addEventListener('click', () => {
        const junk = ob.junk.filter(x => x !== 'none');
        obNext();
        if (junk.length) showShame('SHAMEFUL.', junk.length === 1
          ? `${junk[0]}? A Soorma doesn't eat like that.`
          : `${junk[0]} and ${junk.length - 1} more? A Soorma doesn't eat like that.`);
      });
    },
    goal(el) {
      el.innerHTML = `
        <span class="ob-count">Your mission</span>
        <h1>How do you wanna be a <em>Soorma</em>?</h1>
        <div class="ob-options">
          ${Object.entries(SOORMA_GOALS).map(([k, g]) => `<button class="ob-opt ${ob.goal === k ? 'on' : ''}" data-g="${k}">
            <img src="${mascot(g.pose)}" alt=""><span class="opt-text">${g.label}<small>${g.desc}</small></span></button>`).join('')}
        </div>`;
      el.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => { ob.goal = b.dataset.g; obNext(); }));
    },
    training(el) {
      const seg = (name, opts, cur) => `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button class="${String(cur) === String(v) ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
      el.innerHTML = `
        <span class="ob-count">Training setup</span>
        <h1>Where and how do you train?</h1>
        <span class="ob-label">Where</span>
        ${seg('where', [['gym', 'Gym'], ['home', 'Home'], ['both', 'Both']], ob.where)}
        <span class="ob-label">Days per week</span>
        ${seg('days', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], ob.days)}
        <span class="ob-label">Experience</span>
        ${seg('exp', [['beginner', 'Beginner'], ['intermediate', 'Some'], ['advanced', 'Advanced']], ob.exp)}
        <span class="ob-label">Session length</span>
        ${seg('min', [[30, '30m'], [45, '45m'], [60, '60m'], [75, '75m']], ob.min)}
        <div class="field"><label for="obNotes">Injuries or limits (optional)</label><input id="obNotes" type="text" maxlength="200" placeholder="Bad knee, no barbell…" value="${escapeHtml(getProfile().notes || '')}"></div>
        <div class="ob-spacer"></div>
        <button class="ob-cta" id="obGo" ${ob.exp ? '' : 'disabled'}>Continue</button>`;
      el.querySelectorAll('[data-seg]').forEach(s => s.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        ob[s.dataset.seg] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v;
        s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        $('obGo').disabled = !ob.exp;
      })));
      $('obGo').addEventListener('click', () => {
        const p = getProfile();
        Object.assign(p, { soormaGoal: ob.goal, trainWhere: ob.where, trainDays: ob.days, experience: ob.exp, sessionMin: ob.min, notes: $('obNotes').value.trim() });
        saveProfile(p);
        obNext();
      });
    },
    body(el) {
      const p = getProfile();
      const imp = isImperial(p);
      const v = (kg, f) => kg ? Math.round(kg * f * 10) / 10 : '';
      el.innerHTML = `
        <span class="ob-count">The numbers</span>
        <h1>Tell Soorma about you.</h1>
        <div class="form-card">
          <div class="field"><label for="obName">Name</label><input id="obName" type="text" maxlength="30" value="${escapeHtml(p.name || '')}" placeholder="What should Soorma call you?"></div>
          <div class="field"><label>Units</label>
            <div class="seg" id="obUnits"><button class="${imp ? 'on' : ''}" data-u="imperial">lb / in</button><button class="${imp ? '' : 'on'}" data-u="metric">kg / cm</button></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="obAge">Age</label><input id="obAge" type="number" inputmode="numeric" value="${p.age || ''}" placeholder="25"></div>
            <div class="field"><label for="obSex">Sex</label><select id="obSex"><option value="">Select</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="obW">Weight (<span class="obu-w">${imp ? 'lb' : 'kg'}</span>)</label><input id="obW" type="number" inputmode="decimal" value="${v(p.weightKg, imp ? LB : 1)}"></div>
            <div class="field"><label for="obH">Height (<span class="obu-h">${imp ? 'in' : 'cm'}</span>)</label><input id="obH" type="number" inputmode="decimal" value="${v(p.heightCm, imp ? IN : 1)}"></div>
          </div>
          <div class="field"><label for="obT">Target weight (<span class="obu-w">${imp ? 'lb' : 'kg'}</span>)</label><input id="obT" type="number" inputmode="decimal" value="${v(p.targetKg, imp ? LB : 1)}"></div>
        </div>
        <p class="ob-err" id="obErr"></p>
        <button class="ob-cta kesri" id="obGo">Forge my plan</button>`;
      $('obSex').value = p.sex || '';
      let units = p.units || 'imperial';
      el.querySelectorAll('#obUnits button').forEach(b => b.addEventListener('click', () => {
        units = b.dataset.u;
        el.querySelectorAll('#obUnits button').forEach(x => x.classList.toggle('on', x === b));
        el.querySelectorAll('.obu-w').forEach(x => { x.textContent = units === 'imperial' ? 'lb' : 'kg'; });
        el.querySelectorAll('.obu-h').forEach(x => { x.textContent = units === 'imperial' ? 'in' : 'cm'; });
      }));
      $('obGo').addEventListener('click', () => {
        const num = id => { const n = parseFloat($(id).value); return n > 0 ? n : null; };
        const age = num('obAge'), w = num('obW'), h = num('obH'), t = num('obT');
        if (!age || !w || !h) { $('obErr').textContent = 'Age, weight and height are needed for your targets.'; return; }
        const imperial = units === 'imperial';
        const q = getProfile();
        Object.assign(q, {
          name: $('obName').value.trim(), units, age: Math.round(age), sex: $('obSex').value,
          weightKg: w / (imperial ? LB : 1), heightCm: h / (imperial ? IN : 1), targetKg: t ? t / (imperial ? LB : 1) : null,
        });
        q.startKg = q.weightKg;
        saveProfile(q);
        LS.set(K.weights, [{ d: today(), kg: q.weightKg }]);
        LS.set(K.quiz, { luchaPct: ob.pct, answers: ob.quiz, junk: ob.junk.filter(x => x !== 'none'), date: today() });
        ob.planState = 'idle';
        obNext();
      });
    },
    plan(el) {
      if (ob.planState === 'idle') {
        ob.planState = 'loading';
        generatePlan('').then(() => { ob.planState = 'done'; }).catch(err => { ob.planState = 'error'; ob.planErr = err.message; })
          .finally(() => { if (STEPS[ob.step] === 'plan') obRender(); });
      }
      if (ob.planState === 'loading') {
        el.innerHTML = `<div class="ob-loading">
          <img class="ob-hero sm" src="${mascot('flex')}" alt="">
          <div class="status-spinner"></div>
          <h1>Forging your plan…</h1>
          <p class="lead">Soorma is building your training week and daily targets.</p></div>`;
        return;
      }
      const g = getGoals();
      if (ob.planState === 'error') {
        el.innerHTML = `<div class="ob-loading">
          <img class="ob-hero sm" src="${mascot('point')}" alt="">
          <h1>Soorma couldn't finish</h1>
          <p class="lead">${escapeHtml(ob.planErr || 'Network problem.')} You can build the plan later from the Train tab.</p></div>
          <div class="ob-spacer"></div>
          <button class="ob-cta" id="obRetry">Try again</button>
          <button class="ob-skip" id="obSkip">Skip for now</button>`;
        $('obRetry').addEventListener('click', () => { ob.planState = 'idle'; obRender(); });
        $('obSkip').addEventListener('click', obNext);
        return;
      }
      const plan = LS.get(K.plan, {});
      el.innerHTML = `
        <span class="ob-count">Your plan is ready</span>
        <h1>${escapeHtml(plan.name || 'Your Soorma plan')}</h1>
        ${plan.message ? `<div class="plan-msg"><img src="${mascot('arms')}" alt=""><span>${escapeHtml(plan.message)}</span></div>` : ''}
        <div class="target-card"><span>Daily fuel</span><strong>${g.cal.toLocaleString()} kcal</strong><small>${g.p}g protein · ${g.c}g carbs · ${g.f}g fat</small></div>
        <div class="plan-preview">${(plan.days || []).map(d => `<div class="${d.rest ? 'rest' : ''}"><span>${d.day}</span><span>${escapeHtml(d.focus || (d.rest ? 'Rest' : ''))}</span></div>`).join('')}</div>
        <button class="ob-cta kesri" id="obGo">Let's go</button>`;
      $('obGo').addEventListener('click', obNext);
    },
    install(el) {
      el.innerHTML = `
        <img class="ob-hero" src="${mascot('sword')}" alt="">
        <span class="ob-count">Optional</span>
        <h1>Keep Soorma on your home screen</h1>
        <p class="lead">Runs full screen like a real app. On iPhone: open in Safari, tap Share, then Add to Home Screen.</p>
        <div class="ob-spacer"></div>
        <button class="ob-cta" id="obHow">Show me how</button>
        <button class="ob-skip" id="obSkip">Maybe later</button>`;
      $('obHow').addEventListener('click', () => { $('installModal').classList.add('open'); });
      $('obSkip').addEventListener('click', obNext);
    },
  };

  function finishOnboarding() {
    const first = !localStorage.getItem(K.onboarded);
    localStorage.setItem(K.onboarded, '1');
    $('onboard').hidden = true;
    ob = null;
    if (first) addXP(25, 'once-start');
    showView('Home');
    akaal(first ? 'The journey from Lucha to Soorma starts now.' : 'Plan updated. Chardi Kala!', 'sword');
  }

  // ═══════════════ SCAN: images ═══════════════
  function compressImage(file, maxDimension = 1024, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            if (width > height) { height = Math.round((height * maxDimension) / width); width = maxDimension; }
            else { width = Math.round((width * maxDimension) / height); height = maxDimension; }
          }
          const c = document.createElement('canvas');
          c.width = width; c.height = height;
          c.getContext('2d').drawImage(img, 0, 0, width, height);
          const dataUrl = c.toDataURL('image/jpeg', quality);
          resolve({ base64: dataUrl.split(',')[1], mimeType: 'image/jpeg', dataUrl });
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  function makeThumb(dataUrl, size = 160) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, size / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => resolve('');
      img.src = dataUrl;
    });
  }
  async function shrinkStoredImages() {
    pruneStorage();
    const fix = async key => {
      let list; try { list = JSON.parse(localStorage.getItem(key)) || []; } catch { return; }
      let changed = false;
      for (const e of list) if (e.thumbnail && e.thumbnail.length > 30000) { e.thumbnail = await makeThumb(e.thumbnail); changed = true; }
      if (changed) safeSet(key, JSON.stringify(list));
    };
    await fix(K.history);
    for (const k of Object.keys(localStorage).filter(k => k.startsWith('nutrisnap_daily_'))) await fix(k);
  }

  // ═══════════════ SCAN: flow ═══════════════
  let currentImageData = null, currentRawData = null, currentMultiplier = 1, currentHistoryId = null;
  let abortController = null, chatLog = [];

  $('photoInput').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      currentImageData = await compressImage(file);
      currentImageData.thumb = await makeThumb(currentImageData.dataUrl);
      startAnalysis();
    } catch {
      showError('Image problem', 'Could not read this photo. Try a different one.');
    }
  });

  function startAnalysis() {
    $('previewImage').src = currentImageData.dataUrl;
    showView('Preview');
    const steps = ['Reading your photo', 'Estimating portions', 'Counting the macros'];
    let i = 0;
    $('analyzingStepText').textContent = steps[0];
    const iv = setInterval(() => { i++; $('analyzingStepText').textContent = steps[i] || 'Almost there, veer'; }, 2500);
    analyzeImage().finally(() => clearInterval(iv));
  }

  async function analyzeImage() {
    abortController = new AbortController();
    try {
      const data = await api('/api/analyze', { image: currentImageData.base64, mimeType: currentImageData.mimeType, profile: profileForAI() }, abortController.signal);
      if (data.error) return showError("Couldn't analyze that", data.error);
      if (!data.totals || !data.items) return showError('Unexpected result', 'Could not read the nutrition data. Try another photo.');
      currentRawData = data;
      currentMultiplier = 1;
      resetPortionChips();
      currentHistoryId = saveToHistory(data, currentImageData.thumb || currentImageData.dataUrl);
      renderResults(data, 1);
      if (data.junk) {
        recordJunk();
        renderJourney();
        showShame('SHAMEFUL, SHAMEFUL, SHAMEFUL.', data.junk_roast || 'Junk food? A Soorma fuels better than this.');
      } else if (data.clean) {
        setTimeout(() => akaal('Clean fuel. That\'s how a Soorma eats.', 'flex'), 500);
      }
    } catch (err) {
      if (abortController.signal.aborted) return;
      showError(err.name === 'TimeoutError' ? 'Taking too long' : 'Connection problem',
        err.name === 'TimeoutError' ? 'The analysis timed out. Try again.' : 'Could not reach the server. Check your connection.');
    }
  }

  function showError(title, msg) {
    $('errorTitle').textContent = title;
    $('errorMessage').textContent = msg;
    showView('Error');
  }

  $('cancelBtn').addEventListener('click', goHome);
  $('resultsBack').addEventListener('click', goHome);
  $('errorHome').addEventListener('click', goHome);
  $('scanAgainBtn').addEventListener('click', () => openCamera());
  $('retryBtn').addEventListener('click', () => (currentImageData?.base64 ? startAnalysis() : $('photoInput').click()));

  // Portions
  const portionChips = document.querySelectorAll('.portion-chip');
  portionChips.forEach(chip => chip.addEventListener('click', () => {
    portionChips.forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    currentMultiplier = parseFloat(chip.dataset.scale) || 1;
    $('portionLabel').textContent = `${currentMultiplier}x`;
    if (currentRawData) renderResults(currentRawData, currentMultiplier, { keepChat: true });
  }));
  function resetPortionChips() {
    portionChips.forEach(c => c.classList.toggle('active', c.dataset.scale === '1.0'));
    $('portionLabel').textContent = '1x';
  }

  function animateNumber(el, target) {
    const start = performance.now();
    const step = now => {
      const t = Math.min((now - start) / 650, 1);
      el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3))).toLocaleString();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderResults(raw, mult = 1, opts = {}) {
    const items = raw.items || [];
    const T = raw.totals || {};
    const cals = Math.round((T.calories || 0) * mult);
    const p = Math.round((T.protein_g || 0) * mult);
    const c = Math.round((T.carbs_g || 0) * mult);
    const f = Math.round((T.fat_g || 0) * mult * 10) / 10;
    const fiber = Math.round((T.fiber_g || 0) * mult * 10) / 10;
    const sugar = Math.round((T.sugar_g || 0) * mult * 10) / 10;

    $('resultImage').src = currentImageData.dataUrl;
    $('junkBanner').hidden = !raw.junk;
    $('junkRoast').textContent = raw.junk_roast || 'This is Lucha food.';
    $('dietaryTagsRow').innerHTML = (raw.dietary_tags || []).map(t => `<span class="diet-tag">${escapeHtml(t)}</span>`).join('');
    $('mealName').textContent = raw.meal_name || items.map(i => i.name).slice(0, 2).join(' & ') || 'Your meal';
    $('summaryText').textContent = raw.summary || '';

    const g = getGoals();
    animateNumber($('calNumber'), cals);
    $('calDailyPct').textContent = `${Math.round((cals / g.cal) * 100)}% of ${g.cal.toLocaleString()} kcal`;
    setTimeout(() => { $('ringFill').style.strokeDashoffset = 326.7 * (1 - Math.min(cals / g.cal, 1)); }, 80);

    const pC = p * 4, cC = c * 4, fC = Math.round(f * 9), tot = (pC + cC + fC) || 1;
    const pP = Math.round((pC / tot) * 100), cP = Math.round((cC / tot) * 100), fP = Math.max(0, 100 - pP - cP);
    $('barProtein').style.width = `${pP}%`; $('barCarbs').style.width = `${cP}%`; $('barFat').style.width = `${fP}%`;
    $('pctProtein').textContent = `${pP}%`; $('pctCarbs').textContent = `${cP}%`; $('pctFat').textContent = `${fP}%`;
    $('totalProtein').textContent = `${p}g`; $('proteinCals').textContent = `${pC} kcal`;
    $('totalCarbs').textContent = `${c}g`; $('carbsCals').textContent = `${cC} kcal`;
    $('totalFat').textContent = `${f}g`; $('fatCals').textContent = `${fC} kcal`;
    $('totalFiber').textContent = `${fiber}g`; $('totalSugar').textContent = `${sugar}g`;
    $('totalNetCarbs').textContent = `${Math.max(0, Math.round((c - fiber) * 10) / 10)}g`;

    $('itemsCountBadge').textContent = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;
    $('itemsList').innerHTML = items.map(it => `<div class="item-row">
      <div class="item-info">
        <div class="item-name">${escapeHtml(it.name)}</div>
        <div class="item-portion">${escapeHtml(it.portion || '')}${mult !== 1 ? ` (${mult}x)` : ''}</div>
        <div class="item-macros-mini">
          <span class="mini-macro p">P <span>${Math.round((it.protein_g || 0) * mult)}g</span></span>
          <span class="mini-macro c">C <span>${Math.round((it.carbs_g || 0) * mult)}g</span></span>
          <span class="mini-macro f">F <span>${Math.round((it.fat_g || 0) * mult * 10) / 10}g</span></span>
        </div>
      </div>
      <div class="item-cals">${Math.round((it.calories || 0) * mult)} kcal</div></div>`).join('');

    $('tipText').textContent = raw.health_tip || '';
    $('tipCard').hidden = !raw.health_tip;

    renderInsights(raw, cals, p);
    renderImprovements(raw);

    if (!opts.keepChat) {
      chatLog = [];
      $('chatThread').innerHTML = '';
      $('askInput').value = '';
      showView('Results');
    }
  }

  function renderInsights(raw, cals, prot) {
    const g = getGoals();
    const p = getProfile();
    const eaten = getDailyMeals().reduce((a, m) => a + (m.calories || 0), 0);
    const left = g.cal - eaten - cals;
    $('insightGoalBadge').textContent = SOORMA_GOALS[p.soormaGoal]?.label || 'Daily';
    $('insDayPct').textContent = `${Math.round((cals / g.cal) * 100)}%`;
    $('insProtPct').textContent = `${Math.round((prot / g.p) * 100)}%`;
    $('insLeft').textContent = Math.abs(left).toLocaleString();
    $('insLeftLabel').textContent = left >= 0 ? 'kcal left if logged' : 'kcal over if logged';
    const list = (raw.goal_insights || []).filter(i => i && i.text);
    $('insightList').innerHTML = list.map(i => `<li class="${['good', 'watch'].includes(i.status) ? i.status : 'info'}">${escapeHtml(i.text)}</li>`).join('');
  }

  // Improvements + recipes
  const recipeCache = new Map();
  function renderImprovements(raw) {
    const ideas = (raw.improvements || []).filter(i => i && i.title).slice(0, 3);
    $('improveCard').hidden = !ideas.length;
    const list = $('improveList');
    list.innerHTML = '';
    ideas.forEach(idea => {
      const row = document.createElement('div');
      row.className = 'improve-item';
      row.innerHTML = `<div class="improve-main">
          <div class="improve-text"><strong>${escapeHtml(idea.title)}</strong><span>${escapeHtml(idea.benefit || '')}</span></div>
          <button class="pill-btn pill-ghost pill-sm">How to</button>
        </div><div class="recipe" hidden></div>`;
      const btn = row.querySelector('button'), box = row.querySelector('.recipe');
      btn.addEventListener('click', () => toggleRecipe(idea, btn, box));
      list.appendChild(row);
    });
  }
  async function toggleRecipe(idea, btn, box) {
    if (!box.hidden) { box.hidden = true; btn.textContent = 'How to'; return; }
    btn.textContent = 'Hide';
    box.hidden = false;
    const key = `${currentHistoryId}|${idea.title}`;
    let rec = recipeCache.get(key);
    if (!rec) {
      box.innerHTML = '<div class="recipe-loading"><div class="status-spinner"></div><span>Writing the method…</span></div>';
      try {
        rec = await api('/api/recipe', { suggestion: idea, analysis: currentRawData, profile: profileForAI() });
        if (!rec.error) recipeCache.set(key, rec);
      } catch { rec = { error: 'Could not reach the server. Try again.' }; }
    }
    if (rec.error) { box.innerHTML = `<p class="recipe-error">${escapeHtml(rec.error)}</p>`; return; }
    box.innerHTML = `${rec.time_min ? `<span class="recipe-time">${escapeHtml(rec.time_min)} min</span>` : ''}
      <h4>Ingredients</h4><ul>${(rec.ingredients || []).map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
      <h4>Method</h4><ol>${(rec.steps || []).map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ol>
      ${rec.result ? `<p class="recipe-result">${escapeHtml(rec.result)}</p>` : ''}`;
  }

  // Meal chat (/api/ask)
  function addBubble(role, text, cls = '') {
    const b = document.createElement('div');
    b.className = `bubble ${role} ${cls}`.trim();
    b.textContent = text;
    $('chatThread').appendChild(b);
    b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return b;
  }
  $('askForm').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('askInput').value.trim();
    if (q) askAboutMeal(q);
  });
  document.querySelectorAll('.ask-prompt-chip').forEach(c => c.addEventListener('click', () => askAboutMeal(c.dataset.q)));
  async function askAboutMeal(q) {
    if (!currentRawData || $('askSubmitBtn').disabled) return;
    unlockVideo();
    addBubble('user', q);
    $('askInput').value = '';
    $('askSubmitBtn').disabled = true;
    const typing = addBubble('ai', 'Soorma is thinking…', 'typing');
    try {
      const data = await api('/api/ask', { question: q, analysis: currentRawData, multiplier: currentMultiplier, profile: profileForAI(), history: chatLog.slice(-8) });
      typing.remove();
      chatLog.push({ role: 'user', text: q });
      if (data.error) { addBubble('ai', data.error, 'error'); return; }
      chatLog.push({ role: 'ai', text: data.reply });
      addBubble('ai', data.reply, data.verdict === 'lucha' ? 'shame' : data.verdict === 'soorma' ? 'praise' : '');
      if (data.verdict === 'lucha') showShame('SHAMEFUL, SHAMEFUL, SHAMEFUL.', '');
      if (data.verdict === 'soorma' && !data.analysis) akaal('Clean choice. Keep it up.', 'flex');
      if (data.analysis) {
        currentRawData = data.analysis;
        currentMultiplier = 1;
        resetPortionChips();
        updateHistoryEntry(currentHistoryId, data.analysis);
        renderResults(data.analysis, 1, { keepChat: true });
        const t = data.analysis.totals || {};
        addBubble('ai', `Updated: ${Math.round(t.calories || 0)} kcal · ${Math.round(t.protein_g || 0)}g protein · ${Math.round(t.carbs_g || 0)}g carbs · ${Math.round(t.fat_g || 0)}g fat`, 'update');
      }
    } catch {
      typing.remove();
      addBubble('ai', 'Could not reach the server. Try again.', 'error');
    } finally {
      $('askSubmitBtn').disabled = false;
    }
  }

  // Log meal
  const LOG_HTML = $('logMealBtn').innerHTML;
  let logLock = false;
  $('logMealBtn').addEventListener('click', () => {
    if (!currentRawData || logLock) return;
    const m = currentMultiplier;
    const entry = {
      id: Date.now(), time: nowTime(), thumbnail: currentImageData?.thumb || '',
      ...mealFromAnalysis(currentRawData, m), source: 'scan', scanId: currentHistoryId, multiplier: m,
    };
    if (!saveMeal(entry)) { showToast("Couldn't save. Browser storage is full."); return; }
    const xp = awardMealXP(entry);
    showToast(entry.junk ? 'Logged. -15 XP. Lucha move.' : `Logged ${entry.calories} kcal${xp}`);
    markScanLogged(currentHistoryId, entry.id);
    renderFuel();
    logLock = true;
    $('logMealBtn').innerHTML = '<i data-lucide="check"></i><span>Logged</span>';
    icons();
    setTimeout(() => { $('logMealBtn').innerHTML = LOG_HTML; icons(); logLock = false; }, 1500);
  });

  $('shareMealBtn').addEventListener('click', () => {
    if (!currentRawData) return;
    const m = currentMultiplier, T = currentRawData.totals || {};
    const title = currentRawData.meal_name || 'My meal';
    const text = `${title}\n${Math.round((T.calories || 0) * m)} kcal · ${Math.round((T.protein_g || 0) * m)}g protein · ${Math.round((T.carbs_g || 0) * m)}g carbs · ${Math.round((T.fat_g || 0) * m)}g fat\nScanned with Sucha Nutrition`;
    if (navigator.share) navigator.share({ title: 'Sucha Nutrition', text }).catch(() => {});
    else navigator.clipboard.writeText(text).then(() => showToast('Copied'));
  });

  // ═══════════════ Daily log drawer ═══════════════
  function openDaily() {
    $('dailyDateLabel').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    renderDaily();
    $('dailyDrawer').classList.add('open');
  }
  function renderDaily() {
    const meals = getDailyMeals();
    const g = getGoals();
    const sum = k => meals.reduce((a, m) => a + (m[k] || 0), 0);
    const cals = Math.round(sum('calories'));
    $('dailyTotalCals').textContent = cals.toLocaleString();
    $('dailyGoalLabel').textContent = `/ ${g.cal.toLocaleString()} kcal`;
    $('dailyCalsCircle').textContent = `${Math.min(999, Math.round((cals / g.cal) * 100))}%`;
    [['Protein', 'protein', g.p], ['Carbs', 'carbs', g.c], ['Fat', 'fat', g.f]].forEach(([n, k, goal]) => {
      const v = Math.round(sum(k));
      $(`daily${n}Label`).textContent = `${v} / ${goal}g`;
      $(`daily${n}Bar`).style.width = `${Math.min(100, Math.round((v / goal) * 100))}%`;
    });
    $('clearDailyBtn').hidden = !meals.length;
    $('dailyMealsList').innerHTML = meals.length ? meals.map(m => mealRow(m, true)).join('')
      : '<div class="empty-state"><i data-lucide="utensils"></i><p>Nothing logged yet. Scan a meal and tap Log meal.</p></div>';
    $('dailyMealsList').querySelectorAll('[data-delete-id]').forEach(b => b.addEventListener('click', () => {
      const id = +b.dataset.deleteId;
      LS.set(K.daily(today()), getDailyMeals().filter(m => m.id !== id));
      renderDaily(); renderFuel();
      showToast('Meal removed');
    }));
    icons();
  }
  $('closeDailyBtn').addEventListener('click', () => $('dailyDrawer').classList.remove('open'));
  $('clearDailyBtn').addEventListener('click', () => {
    if (!confirm("Clear today's meals?")) return;
    localStorage.removeItem(K.daily(today()));
    renderDaily(); renderFuel();
  });

  // ═══════════════ History ═══════════════
  const getHistory = () => LS.get(K.history, []) || [];
  function saveToHistory(data, thumb) {
    const history = getHistory();
    const entry = {
      id: Date.now(), timestamp: new Date().toISOString(), thumbnail: thumb,
      summary: data.summary || '', calories: data.totals?.calories || 0,
      items: data.meal_name || (data.items || []).map(i => i.name).slice(0, 3).join(', '),
      fullData: data,
    };
    history.unshift(entry);
    if (history.length > 25) history.length = 25;
    if (!LS.set(K.history, history)) { history.length = Math.min(history.length, 5); LS.set(K.history, history); }
    updateRecentScans();
    return entry.id;
  }
  function markScanLogged(id, mealId) {
    const history = getHistory();
    const h = history.find(x => x.id === id);
    if (!h) return;
    Object.assign(h, { logged: true, mealId });
    LS.set(K.history, history);
  }
  function updateHistoryEntry(id, data) {
    const history = getHistory();
    const h = history.find(x => x.id === id);
    if (!h) return;
    Object.assign(h, { summary: data.summary || '', calories: data.totals?.calories || 0, items: data.meal_name || h.items, fullData: data });
    LS.set(K.history, history);
    updateRecentScans();
    // If this scan was already logged, the logged meal follows the correction.
    if (h.mealId) {
      const f = findMeal(h.mealId);
      if (f) { Object.assign(f.meal, mealFromAnalysis(data, f.meal.multiplier || 1)); f.list[f.idx] = f.meal; LS.set(K.daily(f.date), f.list); renderFuel(); }
    }
  }
  function openScan(h) {
    if (!h?.fullData) return;
    currentImageData = { dataUrl: h.thumbnail, thumb: h.thumbnail, base64: '', mimeType: 'image/jpeg' };
    currentRawData = h.fullData;
    currentHistoryId = h.id;
    currentMultiplier = 1;
    resetPortionChips();
    $('historyPanel').classList.remove('open');
    renderResults(h.fullData, 1);
  }
  function openHistory() {
    const history = getHistory();
    $('clearHistoryBtn').hidden = !history.length;
    $('historyList').innerHTML = history.length ? history.map(h => {
      const d = new Date(h.timestamp);
      return `<button class="meal-item" data-hid="${h.id}">
        <div class="meal-thumb">${h.thumbnail ? `<img src="${h.thumbnail}" alt="">` : ''}</div>
        <div class="meal-details"><strong>${escapeHtml(h.items || 'Meal')}</strong>
          <span class="meal-meta">${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
        <span class="cal-badge ${h.fullData?.junk ? 'junk' : ''}">${Math.round(h.calories)} kcal</span></button>`;
    }).join('') : '<div class="empty-state"><i data-lucide="search"></i><p>No scans yet.</p></div>';
    $('historyList').querySelectorAll('[data-hid]').forEach(b => b.addEventListener('click', () => openScan(history.find(h => h.id === +b.dataset.hid))));
    $('historyPanel').classList.add('open');
    icons();
  }
  function updateRecentScans() {
    const history = getHistory();
    $('recentSection').hidden = !history.length;
    $('recentGrid').innerHTML = history.slice(0, 6).map(h => `<button class="recent-thumb" data-rid="${h.id}">${h.thumbnail ? `<img src="${h.thumbnail}" alt="">` : ''}</button>`).join('');
    $('recentGrid').querySelectorAll('[data-rid]').forEach(b => b.addEventListener('click', () => openScan(history.find(h => h.id === +b.dataset.rid))));
  }
  $('closeHistoryBtn').addEventListener('click', () => $('historyPanel').classList.remove('open'));
  $('seeAllRecentBtn').addEventListener('click', openHistory);
  $('clearHistoryBtn').addEventListener('click', () => {
    if (!confirm('Clear all scan history?')) return;
    localStorage.removeItem(K.history);
    openHistory(); updateRecentScans();
  });

  // ═══════════════ Install modal ═══════════════
  const closeInstall = () => $('installModal').classList.remove('open');
  $('closeInstallModalBtn').addEventListener('click', closeInstall);
  $('gotItInstallBtn').addEventListener('click', closeInstall);
  $('installModal').addEventListener('click', e => { if (e.target === $('installModal')) closeInstall(); });

  // ═══════════════ Boot ═══════════════
  // ═══════════════ Updates ═══════════════
  // Every open already gets the latest code (network-first service worker). This also picks up
  // a deploy while the app sits open in the background, and reloads at a safe moment.
  // localStorage is untouched, so profile, XP, plan and logs survive every update.
  let swReg = null, shellHash = null, hiddenAt = 0;
  const hadController = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
  const safeToReload = () => $('onboard').hidden && $('videoPop').hidden && !coachBusy && !planBusy
    && ['Home', 'Train', 'Me', 'Coach'].includes(currentView) && !$('askSubmitBtn').disabled;
  function requestReload() {
    if (!safeToReload()) { pendingReload = true; return; }
    showToast('Updating Sucha…');
    setTimeout(() => location.reload(), 700);
  }
  function hashText(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; }
  async function fetchShellHash() {
    try {
      const texts = await Promise.all(['/', '/app.js', '/styles.css'].map(u =>
        fetch(`${u}?__check=${Date.now()}`, { cache: 'no-store' }).then(r => (r.ok ? r.text() : ''))));
      return texts.every(Boolean) ? hashText(texts.join('|')) : null;
    } catch { return null; }
  }
  async function checkForUpdate() {
    if (swReg) swReg.update().catch(() => {});
    const h = await fetchShellHash();
    if (h == null) return;
    if (shellHash == null) { shellHash = h; return; }
    if (h !== shellHash) requestReload();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { swReg = r; }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) requestReload(); });
  }
  setTimeout(checkForUpdate, 5000); // remember what's running
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (pendingReload) return requestReload();
    if (Date.now() - hiddenAt > 30000) checkForUpdate();
  });
  $('meUpdate').addEventListener('click', async () => {
    showToast('Updating Sucha…');
    try {
      if (window.caches) await Promise.all((await caches.keys()).map(k => caches.delete(k)));
      if (swReg) await swReg.update();
    } catch {}
    setTimeout(() => location.reload(), 500);
  });
  showView('Home');
  shrinkStoredImages().then(() => { if (currentView === 'Home') renderHome(); });

});
