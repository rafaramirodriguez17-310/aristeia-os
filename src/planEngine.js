// ─────────────────────────────────────────────────────────────────────────────
// 12-WEEK BODY RECOMPOSITION PLAN ENGINE
// ─────────────────────────────────────────────────────────────────────────────

export const RECOMP_WEEKLY_SPLIT = {
  Lun: "Pecho, hombros, tríceps + abs",
  Mar: "Espalda y bíceps (espalda primero)",
  Mié: "Pierna + core",
  Jue: "Hombro y brazo",
  Vie: "Upper body + abs",
  Sáb: "🔋 Descanso (sin gym)",
  Dom: "🔋 Descanso + medidas",
};

export const DEFAULT_RECOMP_PLAN = {
  name: "Recomposición Corporal · 12 semanas",
  preStartDate: "2026-12-16",
  startDate: "2026-12-21", // Monday of Block 1 Week 1
  endDate: "2027-03-14",   // Sunday of Block 3 Week 12
  totalWeeks: 12,
  autoDayGoals: true,
  gymGoals: { cal: 2200, p: 170, c: 230, g: 65, minCal: 2150, maxCal: 2250 },
  restGoals: { cal: 2000, p: 170, c: 170, g: 65, minCal: 1950, maxCal: 2050 },
  guardrails: {
    hardFloorCal: 1700,
    practicalFloorCal: 1850,
    maxCal: 2450,
    minProtein: 150,
    targetProtein: 170,
    minSleepH: 6.5,
    bicepsMinSets: 12,
    bicepsMaxSets: 14,
    stepsMin: 8000,
    stepsTarget: 10000,
  },
  blocks: [
    { num: 1, name: "Adaptación", startWeek: 1, endWeek: 4, deloadWeek: 4, start: "2026-12-21", end: "2027-01-17" },
    { num: 2, name: "Progresión", startWeek: 5, endWeek: 8, deloadWeek: 8, start: "2027-01-18", end: "2027-02-14" },
    { num: 3, name: "Consolidación", startWeek: 9, endWeek: 12, deloadWeek: 12, start: "2027-02-15", end: "2027-03-14" },
  ],
};

export const PLAN_HABITS = [
  { id: "sleep", label: "Sueño 7–8 h a hora fija (~9:30–10 pm)", short: "Sueño fijo" },
  { id: "water", label: "Agua 2.5–3 L (cortar después 9 pm)", short: "Agua" },
  { id: "sunlight", label: "10–15 min de luz natural al despertar", short: "Luz solar" },
  { id: "caffeine", label: "Café sin azúcar (≤2 tazas, 60–90m post-despertar, ≤2 pm)", short: "Café ≤2pm" },
  { id: "dinner", label: "Cena 2–3 h antes de dormir", short: "Cena temprana" },
  { id: "screens", label: "Sin pantallas 30–60 min antes de dormir", short: "Sin pantallas" },
  { id: "supps", label: "Suplementos (whey 1 scoop + creatina)", short: "Whey + Creatina" },
  { id: "cardio", label: "Cardio del plan (caminata inclinada / Z2 / intervalos)", short: "Cardio" },
];

function addDays(dateStr, delta) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return d.toISOString().split("T")[0];
}

function diffDays(a, b) {
  const da = new Date(a + "T12:00:00");
  const db = new Date(b + "T12:00:00");
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/**
 * Returns effective macro/calorie targets for a date.
 * When plan.autoDayGoals is enabled: Mon–Fri = Gym (2,200 kcal / 170P / 230C / 65G),
 * Sat–Sun = Rest (2,000 kcal / 170P / 170C / 65G).
 */
export function getEffectiveDayGoals(dateStr, fallbackGoals, planConfig) {
  const plan = planConfig || DEFAULT_RECOMP_PLAN;
  if (!plan?.autoDayGoals) {
    return {
      ...(fallbackGoals || { cal: 2200, p: 170, c: 230, g: 65 }),
      isAuto: false,
      isGymDay: null,
      dayTypeLabel: "Meta fija",
    };
  }
  const d = new Date((dateStr || "2026-12-28") + "T12:00:00");
  const dow = d.getDay(); // 0=Sun, 6=Sat
  const isGymDay = dow >= 1 && dow <= 5;
  const src = isGymDay ? (plan.gymGoals || DEFAULT_RECOMP_PLAN.gymGoals) : (plan.restGoals || DEFAULT_RECOMP_PLAN.restGoals);
  return {
    cal: src.cal,
    p: src.p,
    c: src.c,
    g: src.g,
    minCal: src.minCal,
    maxCal: src.maxCal,
    isAuto: true,
    isGymDay,
    dayTypeLabel: isGymDay ? "Día de gym (Lun–Vie)" : "Día de descanso (Sáb–Dom)",
  };
}

/**
 * Maps any YYYY-MM-DD date to its 12-week plan block, week number, deload flag, and progress %.
 */
export function getPlanWeekInfo(dateStr, planConfig) {
  const plan = planConfig || DEFAULT_RECOMP_PLAN;
  const start = plan.startDate || "2026-12-21";
  const preStart = plan.preStartDate || start;
  const totalWeeks = plan.totalWeeks || 12;
  const delta = diffDays(start, dateStr);

  if (delta < 0) {
    const isPreStart = dateStr >= preStart;
    return {
      inPlan: isPreStart,
      isPreStart,
      isFinished: false,
      weekNum: 0,
      totalWeeks,
      blockNum: 0,
      blockName: isPreStart ? "Arranque previo" : "Antes del plan",
      isDeload: false,
      isPhotoWeek: false,
      progressPct: 0,
      shortTag: isPreStart ? "Arranque" : null,
      weekStart: start,
      weekEnd: addDays(start, 6),
    };
  }

  const weekNum = Math.floor(delta / 7) + 1;
  if (weekNum > totalWeeks) {
    return {
      inPlan: false,
      isPreStart: false,
      isFinished: true,
      weekNum: totalWeeks,
      totalWeeks,
      blockNum: 3,
      blockName: "Plan completado",
      isDeload: false,
      isPhotoWeek: false,
      progressPct: 100,
      shortTag: null,
      weekStart: addDays(start, (totalWeeks - 1) * 7),
      weekEnd: addDays(start, totalWeeks * 7 - 1),
    };
  }

  const block = (plan.blocks || DEFAULT_RECOMP_PLAN.blocks).find(
    (b) => weekNum >= b.startWeek && weekNum <= b.endWeek
  ) || { num: Math.ceil(weekNum / 4), name: `Bloque ${Math.ceil(weekNum / 4)}`, deloadWeek: Math.ceil(weekNum / 4) * 4 };

  const isDeload = weekNum === block.deloadWeek;
  const isPhotoWeek = weekNum % 4 === 0;
  const weekStart = addDays(start, (weekNum - 1) * 7);
  const weekEnd = addDays(weekStart, 6);
  const dayInPlan = Math.min(totalWeeks * 7, delta + 1);
  const progressPct = Math.round((dayInPlan / (totalWeeks * 7)) * 100);

  return {
    inPlan: true,
    isPreStart: false,
    isFinished: false,
    weekNum,
    totalWeeks,
    blockNum: block.num,
    blockName: block.name,
    isDeload,
    isPhotoWeek,
    progressPct,
    shortTag: `B${block.num} · S${weekNum}${isDeload ? " Descarga" : ""}`,
    weekStart,
    weekEnd,
  };
}

/**
 * Generates all 12 week descriptors for the Plan timeline.
 */
export function buildPlanWeeks(planConfig) {
  const plan = planConfig || DEFAULT_RECOMP_PLAN;
  const start = plan.startDate || "2026-12-21";
  const totalWeeks = plan.totalWeeks || 12;
  const blocks = plan.blocks || DEFAULT_RECOMP_PLAN.blocks;
  const out = [];
  for (let w = 1; w <= totalWeeks; w++) {
    const weekStart = addDays(start, (w - 1) * 7);
    const weekEnd = addDays(weekStart, 6);
    const block = blocks.find((b) => w >= b.startWeek && w <= b.endWeek) || { num: Math.ceil(w / 4), name: `Bloque ${Math.ceil(w / 4)}`, deloadWeek: Math.ceil(w / 4) * 4 };
    out.push({
      weekNum: w,
      weekStart,
      weekEnd,
      blockNum: block.num,
      blockName: block.name,
      isDeload: w === block.deloadWeek,
      isPhotoWeek: w % 4 === 0,
      runUnlocked: w > 5,
    });
  }
  return out;
}

/**
 * Counts direct biceps sets in a given date range [weekStart, weekEnd]
 * from Hevy sets (excluding warmup sets) and manual strength logs.
 */
const BICEPS_REGEX = /(bicep|bícep|curl|martillo|hammer|preacher|predicador|scott|bayesian|spider|concentrad|ez[\s-]*bar)/i;
const BICEPS_EXCLUDE_REGEX = /(leg\s*curl|femoral|hamstring|nordic|wrist\s*curl|antebrazo|forearm)/i;

export function isBicepsExercise(name) {
  if (!name) return false;
  return BICEPS_REGEX.test(name) && !BICEPS_EXCLUDE_REGEX.test(name);
}

export function countWeeklyBicepsSets(hevySets = [], strLog = [], weekStart, weekEnd) {
  const byExercise = {};
  let total = 0;

  for (const s of hevySets || []) {
    if (!s?.date || s.date < weekStart || s.date > weekEnd) continue;
    if (String(s.set_type || "").toLowerCase() === "warmup") continue;
    const ex = s.exercise_title || "";
    if (!isBicepsExercise(ex)) continue;
    total += 1;
    byExercise[ex] = (byExercise[ex] || 0) + 1;
  }

  for (const s of strLog || []) {
    if (!s?.date || s.date < weekStart || s.date > weekEnd) continue;
    const ex = s.exercise || "";
    if (!isBicepsExercise(ex)) continue;
    const n = Number(s.sets) || 1;
    total += n;
    byExercise[ex] = (byExercise[ex] || 0) + n;
  }

  return {
    total,
    exercises: Object.entries(byExercise).map(([name, sets]) => ({ name, sets })),
  };
}

/**
 * Computes 7-day rolling weight average (kg) and the 3-week adjustment rule:
 * - Loss < 0.2 kg/wk over 3 weeks -> -100–150 kcal or +2,000 steps
 * - Loss 0.2–0.7 kg/wk -> optimal recomposition zone
 * - Loss > 0.7 kg/wk -> +150 kcal to preserve muscle
 */
export function computeWeightTrendRule(bios = [], refDate) {
  const valid = [...(bios || [])]
    .filter((b) => b && b.weight > 0 && b.date && (!refDate || b.date <= refDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (valid.length === 0) {
    return {
      latestWeight: null,
      rolling7d: null,
      rateKgPerWeek: null,
      weeksSpan: 0,
      status: "no_data",
      tone: "info",
      headline: "Sin registros de peso aún",
      action: "Subí pesajes en ayunas (en la app o Garmin) para activar el promedio móvil de 7 días y la regla de ajuste.",
    };
  }

  const latest = valid[valid.length - 1];
  const win7Start = addDays(latest.date, -6);
  const win7 = valid.filter((b) => b.date >= win7Start && b.date <= latest.date);
  const rolling7d = Math.round((win7.reduce((s, b) => s + b.weight, 0) / win7.length) * 100) / 100;

  // Compare rolling 7d window now vs ~21 days ago (or closest available >= 14 days back)
  const targetPastDate = addDays(latest.date, -21);
  const olderCandidates = valid.filter((b) => diffDays(b.date, latest.date) >= 12);

  if (olderCandidates.length === 0) {
    return {
      latestWeight: latest.weight,
      latestDate: latest.date,
      rolling7d,
      rollingCount: win7.length,
      rateKgPerWeek: null,
      weeksSpan: 0,
      status: "building",
      tone: "info",
      headline: `Media 7d: ${rolling7d.toFixed(1)} kg (acumulando historial)`,
      action: "Necesitás al menos 2–3 semanas de pesajes para activar la regla de ajuste calórico automático. Mantené 2,200 / 2,000 kcal.",
    };
  }

  // Find reading closest to 21 days ago, then average its surrounding 7-day window
  let anchor = olderCandidates[0];
  let bestDist = Math.abs(diffDays(anchor.date, targetPastDate));
  for (const c of olderCandidates) {
    const dist = Math.abs(diffDays(c.date, targetPastDate));
    if (dist < bestDist) {
      bestDist = dist;
      anchor = c;
    }
  }
  const pastWin = valid.filter((b) => Math.abs(diffDays(b.date, anchor.date)) <= 3);
  const pastAvg = pastWin.reduce((s, b) => s + b.weight, 0) / pastWin.length;
  const daysSpan = Math.max(7, diffDays(anchor.date, latest.date));
  const weeksSpan = Math.round((daysSpan / 7) * 10) / 10;
  const deltaKg = rolling7d - pastAvg;
  const rateKgPerWeek = Math.round((deltaKg / (daysSpan / 7)) * 100) / 100; // negative = losing weight
  const lossPerWeek = -rateKgPerWeek;

  if (weeksSpan < 2.5) {
    return {
      latestWeight: latest.weight,
      latestDate: latest.date,
      rolling7d,
      rollingCount: win7.length,
      pastAvg: Math.round(pastAvg * 100) / 100,
      pastDate: anchor.date,
      rateKgPerWeek,
      weeksSpan,
      status: "early_trend",
      tone: "info",
      headline: `Tendencia preliminar (${weeksSpan} sem): ${rateKgPerWeek > 0 ? "+" : ""}${rateKgPerWeek.toFixed(2)} kg/sem`,
      action: "Esperá a completar 3 semanas de tendencia antes de mover calorías. Seguí consistente con proteína (170 g) y pasos.",
    };
  }

  if (lossPerWeek > 0.7) {
    return {
      latestWeight: latest.weight,
      latestDate: latest.date,
      rolling7d,
      rollingCount: win7.length,
      pastAvg: Math.round(pastAvg * 100) / 100,
      pastDate: anchor.date,
      rateKgPerWeek,
      weeksSpan,
      status: "too_fast",
      tone: "mid",
      headline: `Baja rápida (${rateKgPerWeek.toFixed(2)} kg/sem en ${weeksSpan} sem)`,
      action: "Regla del plan: bajaste >0.7 kg/sem. Sumá +150 kcal/día (priorizando carbos alrededor del gym) para proteger masa muscular.",
    };
  }

  if (lossPerWeek < 0.2) {
    return {
      latestWeight: latest.weight,
      latestDate: latest.date,
      rolling7d,
      rollingCount: win7.length,
      pastAvg: Math.round(pastAvg * 100) / 100,
      pastDate: anchor.date,
      rateKgPerWeek,
      weeksSpan,
      status: "slow_or_up",
      tone: "mid",
      headline: `Ritmo lento/estancado (${rateKgPerWeek > 0 ? "+" : ""}${rateKgPerWeek.toFixed(2)} kg/sem en ${weeksSpan} sem)`,
      action: "Regla del plan: baja <0.2 kg/sem durante 3 semanas. Restá 100–150 kcal (sin bajar de 1,850) o sumá +2,000 pasos/día.",
    };
  }

  return {
    latestWeight: latest.weight,
    latestDate: latest.date,
    rolling7d,
    rollingCount: win7.length,
    pastAvg: Math.round(pastAvg * 100) / 100,
    pastDate: anchor.date,
    rateKgPerWeek,
    weeksSpan,
    status: "optimal",
    tone: "ok",
    headline: `Zona óptima de recomposición (${rateKgPerWeek.toFixed(2)} kg/sem)`,
    action: "Ritmo ideal (−0.2 a −0.7 kg/sem). Mantené tus calorías actuales (2,200 gym / 2,000 descanso) y enfocá en doble progresión.",
  };
}

/**
 * Evaluates active plan guardrails and alerts for the active day and its week.
 */
export function evaluatePlanAlerts({
  day = {},
  weekDays = [],
  today,
  dayGoals,
  bicepsInfo,
  weekInfo,
  planConfig,
}) {
  const g = (planConfig || DEFAULT_RECOMP_PLAN).guardrails || DEFAULT_RECOMP_PLAN.guardrails;
  const alerts = [];
  const isToday = day.date === today;

  // 1. Deload reminder
  if (weekInfo?.isDeload) {
    alerts.push({
      id: "deload",
      tone: "info",
      title: `Semana ${weekInfo.weekNum} · Descarga programada`,
      detail: "Reducí volumen (~35–40% menos series) manteniendo técnica limpia para disipar fatiga antes del siguiente bloque.",
    });
  }

  // 2. Sleep < 6h 30m
  if (day.sleep != null && day.sleep > 0 && day.sleep < g.minSleepH) {
    const h = Math.floor(day.sleep);
    const m = Math.round((day.sleep - h) * 60);
    alerts.push({
      id: "sleep_low",
      tone: "bad",
      title: `Sueño bajo (${h}h ${String(m).padStart(2, "0")}m < 6h 30m)`,
      detail: "Regla del plan: hoy podés recortar la caminata inclinada y priorizar acostarte 9:30–10:00 pm.",
    });
  }

  // 3. Calories guardrails (closed day OR already logged significant food today)
  const calIn = day.calIn || 0;
  if (calIn > 0) {
    if (calIn > g.maxCal) {
      alerts.push({
        id: "cal_high",
        tone: "bad",
        title: `Calorías sobre techo (${Math.round(calIn)} > ${g.maxCal} kcal)`,
        detail: "No compenses haciendo ayunos extremos mañana: volvé a tu rango normal (2,200 gym / 2,000 descanso).",
      });
    } else if (!isToday && calIn < g.hardFloorCal) {
      alerts.push({
        id: "cal_critical_low",
        tone: "bad",
        title: `Calorías debajo del límite crítico (${Math.round(calIn)} < ${g.hardFloorCal} kcal)`,
        detail: "Riesgo alto de pérdida muscular y rebote. Mantené el piso práctico ≥1,850 kcal.",
      });
    } else if (!isToday && calIn < g.practicalFloorCal) {
      alerts.push({
        id: "cal_low",
        tone: "mid",
        title: `Calorías bajo el piso práctico (${Math.round(calIn)} < ${g.practicalFloorCal} kcal)`,
        detail: `Meta del día: ${dayGoals?.cal || 2200} kcal. Evitá bajar de 1,850 kcal para prevenir hambre de rebote.`,
      });
    }
  }

  // 4. Protein < 150g (closed day with food logged, or today if already >1400 kcal and protein < 100)
  if (calIn > 0 && !isToday && (day.p || 0) < g.minProtein) {
    alerts.push({
      id: "prot_low",
      tone: "mid",
      title: `Proteína baja (${Math.round(day.p || 0)}g < ${g.minProtein}g)`,
      detail: "La proteína diaria (160–170 g) es la prioridad #1 del plan para recomposición.",
    });
  }

  // 5. Missing food days in the week (closed days only) -> weekly balance reliability
  const closedWeekDays = (weekDays || []).filter((d) => d.date < today);
  const missingFoodDays = closedWeekDays.filter((d) => !d.calIn || d.calIn <= 0);
  const balanceReliable = closedWeekDays.length === 0 ? true : missingFoodDays.length === 0;
  if (missingFoodDays.length > 0) {
    alerts.push({
      id: "missing_food",
      tone: "mid",
      title: `${missingFoodDays.length} día${missingFoodDays.length > 1 ? "s" : ""} sin comidas esta semana`,
      detail: `Balance calórico semanal marcado como parcial/no confiable (${missingFoodDays.map((d) => d.date.slice(5)).join(", ")}).`,
    });
  }

  // 6. Biceps weekly sets check
  if (bicepsInfo) {
    if (bicepsInfo.total > g.bicepsMaxSets) {
      alerts.push({
        id: "biceps_high",
        tone: "mid",
        title: `Bíceps por encima del tope (${bicepsInfo.total} > ${g.bicepsMaxSets} series)`,
        detail: "Cuidá el volumen de recuperación en brazos (meta 12–14 series directas/sem).",
      });
    }
  }

  // 7. Photo reminder on weeks 4, 8, 12
  if (weekInfo?.isPhotoWeek) {
    alerts.push({
      id: "photo_week",
      tone: "info",
      title: `Semana ${weekInfo.weekNum} · Toca foto de progreso (cada 4 sem)`,
      detail: "Tomá fotos en ayunas con la misma luz junto con tus medidas dominicales.",
    });
  }

  return {
    alerts,
    balanceReliable,
    missingFoodDaysCount: missingFoodDays.length,
    closedWeekDaysCount: closedWeekDays.length,
  };
}
