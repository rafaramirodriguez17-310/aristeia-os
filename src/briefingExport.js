import { computeWhoopStrain } from "./coachEngine.js";
import {
  PLAN_HABITS,
  getPlanWeekInfo,
  getEffectiveDayGoals,
  computeWeightTrendRule,
  countWeeklyBicepsSets,
  evaluatePlanAlerts,
} from "./planEngine.js";

const nf = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("en-US"));
const f1 = (n) => (n == null || isNaN(n) ? "—" : Number(n).toFixed(1));
const fmtMin = (m) => {
  if (m == null || isNaN(m) || m <= 0) return "—";
  const r = Math.round(m);
  return r >= 60 ? `${Math.floor(r / 60)}h ${String(r % 60).padStart(2, "0")}m` : `${r}m`;
};
const fmtH = (h) => (h == null || isNaN(h) || h <= 0 ? "—" : fmtMin(Math.round(h * 60)));
const fmtSecDur = (sec) => {
  if (!sec || sec <= 0) return "—";
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
};

function addDays(dateStr, delta) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return d.toISOString().split("T")[0];
}

function avg(arr) {
  const valid = arr.filter((v) => v != null && !isNaN(v) && v > 0);
  if (!valid.length) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function formatHevySetShort(s) {
  const w = Number(s.weight_lbs), r = Number(s.reps), dur = Number(s.duration_seconds);
  if (w > 0 && r > 0) return `${Math.round(w * 10) / 10}lb×${r}`;
  if (w > 0 && dur > 0) return `${Math.round(w * 10) / 10}lb×${Math.round(dur)}s`;
  if (dur > 0 && (!r || r <= 0)) return `${Math.round(dur)}s`;
  if (r > 0) return `${r} reps`;
  if (w > 0) return `${Math.round(w * 10) / 10}lb`;
  return "0";
}

/**
 * Generates a complete, zero-data-loss Markdown briefing of Aristeia OS
 * designed to be copied or downloaded and sent directly to an AI Coach.
 */
export function buildFullBriefing({
  rangeDays = 14, // 7 | 14 | 30 | 0 (all)
  today,
  activeDate,
  allDayData = [],
  foodLog = [],
  bios = [],
  garminActivities = [],
  hevySets = [],
  strLog = [],
  runs = [],
  shoes = [],
  goals = { cal: 2400, p: 180, c: 280, g: 60 },
  waterGoalMl = 3000,
  userHeight = 181,
  program = "Hipertrofia",
  plans = {},
  runGoal = 10,
  targetTime = "45:00",
  garminMeta = {},
  planConfig = null,
  planLogs = {},
  planMeasurements = [],
  planWeekNotes = {},
}) {
  const refDate = activeDate || today;
  const minDate = rangeDays > 0 ? addDays(refDate, -(rangeDays - 1)) : null;
  const inRange = (d) => {
    if (!d) return false;
    if (minDate && d < minDate) return false;
    return d <= refDate || rangeDays === 0;
  };

  // Filtered datasets (chronological descending for readability, or ascending where appropriate)
  const days = [...allDayData]
    .filter((d) => inRange(d.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const foods = [...foodLog]
    .filter((f) => inRange(f.date))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const allBiosSorted = [...bios]
    .filter((b) => b && b.weight > 0)
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const rangeBios = rangeDays === 0
    ? [...allBiosSorted].reverse()
    : allBiosSorted.filter((b) => inRange(b.date)).reverse();
  const latestBio = allBiosSorted.length ? allBiosSorted[allBiosSorted.length - 1] : null;
  // If range has no weigh-ins, still include latest 5 historical weigh-ins so weight context is never lost
  const biosToShow = rangeBios.length > 0 ? rangeBios : [...allBiosSorted].slice(-5).reverse();

  const activities = [...garminActivities]
    .filter((a) => inRange(a.date))
    .sort((a, b) => (b.startTimeLocal || b.date || "").localeCompare(a.startTimeLocal || a.date || ""));

  const hevyInRange = [...hevySets]
    .filter((s) => inRange(s.date))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (a.set_index || 0) - (b.set_index || 0));

  const strInRange = [...strLog]
    .filter((s) => inRange(s.date))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const runsInRange = [...runs]
    .filter((r) => inRange(r.date))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  // Group activities by date for daily strain calculation
  const actsByDate = {};
  for (const a of garminActivities) {
    if (!a?.date) continue;
    if (!actsByDate[a.date]) actsByDate[a.date] = [];
    actsByDate[a.date].push(a);
  }

  const rangeLabel = rangeDays === 0 ? "Todo el historial" : `Últimos ${rangeDays} días (${minDate} a ${refDate})`;
  const effGoals = getEffectiveDayGoals(refDate, goals, planConfig);
  const weekInfo = getPlanWeekInfo(refDate, planConfig);
  const weekDaysForActive = allDayData.filter((d) => d.date >= weekInfo.weekStart && d.date <= weekInfo.weekEnd);
  const bicepsInfo = countWeeklyBicepsSets(hevySets, strLog, weekInfo.weekStart, weekInfo.weekEnd);
  const weightRule = computeWeightTrendRule(bios, refDate);
  const focusDay = allDayData.find((d) => d.date === refDate);
  const guardrailsEval = evaluatePlanAlerts({
    day: focusDay || { date: refDate },
    weekDays: weekDaysForActive,
    today,
    dayGoals: effGoals,
    bicepsInfo,
    weekInfo,
    planConfig,
  });

  const lines = [];

  // ── 1. HEADER & PROFILE ───────────────────────────────────────────────────
  lines.push(`# ARISTEIA OS — Briefing Completo para Coach IA`);
  lines.push(`- **Generado:** ${new Date().toLocaleString("es-ES")}`);
  lines.push(`- **Período:** ${rangeLabel} (Día activo: ${refDate}${refDate === today ? " · Hoy" : ""})`);
  if (planConfig) {
    lines.push(`- **Plan activo:** ${planConfig.name} | **${weekInfo.weekNum > 0 ? `Semana ${weekInfo.weekNum}/${weekInfo.totalWeeks} · Bloque ${weekInfo.blockNum} (${weekInfo.blockName})${weekInfo.isDeload ? " · ⚡ DESCARGA" : ""}` : weekInfo.blockName}** (${weekInfo.progressPct}% avance)`);
  }
  lines.push(`- **Último sync Garmin:** ${garminMeta?.lastSyncAt ? new Date(garminMeta.lastSyncAt).toLocaleString("es-ES") : "Sin registrar"}`);
  lines.push(`- **Perfil:** Estatura ${userHeight} cm${latestBio ? ` · Peso actual ${latestBio.weight.toFixed(1)} kg (${latestBio.date}${latestBio.imc ? `, IMC ${latestBio.imc}` : ""}${latestBio.fat ? `, Grasa ${latestBio.fat}%` : ""}${latestBio.muscle ? `, Músculo ${latestBio.muscle} kg` : ""})` : ""}`);
  if (garminMeta?.latestVo2Max?.value) {
    lines.push(`- **VO2 Max (Garmin):** ${garminMeta.latestVo2Max.value} ml/kg/min (medido ${garminMeta.latestVo2Max.date})`);
  }
  lines.push(`- **Metas del día (${effGoals.dayTypeLabel}):** ${nf(effGoals.cal)} kcal · Proteína ${effGoals.p}g${latestBio ? ` (${(effGoals.p / latestBio.weight).toFixed(1)} g/kg)` : ""} · Carbos ≤ ${effGoals.c}g · Grasas ${effGoals.g || 65}g · Agua ${(waterGoalMl / 1000).toFixed(2)} L`);
  lines.push(`- **Programa actual (${program}):** ${Object.entries(plans[program] || {}).map(([k, v]) => `${k}: ${v}`).join(" | ")}`);
  lines.push(`- **Meta Running:** ${runGoal} km en ${targetTime}`);
  lines.push("");

  // ── 1B. PLAN 12 SEMANAS: REGLA 3 SEM, GUARDRAILS, BÍCEPS, HÁBITOS, MEDIDAS ─
  if (planConfig) {
    lines.push(`## 0. Seguimiento del Plan de 12 Semanas (${planConfig.name})`);
    lines.push(`- **Regla de ajuste de peso (3 sem):** ${weightRule.headline} → ${weightRule.action}${weightRule.rolling7d ? ` (Media móvil 7d: ${weightRule.rolling7d.toFixed(1)} kg)` : ""}`);
    lines.push(`- **Series directas de bíceps (Sem ${weekInfo.weekNum || "actual"}):** ${bicepsInfo.total} / 12–14 series${bicepsInfo.exercises.length ? ` (${bicepsInfo.exercises.map((e) => `${e.name}: ${e.sets}`).join(", ")})` : ""}`);
    lines.push(`- **Alertas / Guardrails activos:** ${guardrailsEval.alerts.length ? guardrailsEval.alerts.map((a) => `${a.title}`).join(" | ") : "Ninguna (todo en regla)"}`);
    lines.push(`- **Confiabilidad balance semanal:** ${guardrailsEval.balanceReliable ? "Confiable (sin días cerrados faltantes)" : `Parcial / no confiable (${guardrailsEval.missingFoodDaysCount} días cerrados sin registro de comida)`}`);

    // Daily habits & check-ins in range
    const logDates = Object.keys(planLogs || {}).filter((dt) => inRange(dt)).sort().reverse();
    if (logDates.length > 0) {
      lines.push(`### Hábitos diarios y Check-in (1–10) en el período (${logDates.length} días)`);
      for (const dt of logDates) {
        const lg = planLogs[dt] || {};
        const doneList = PLAN_HABITS.filter((h) => lg.habits?.[h.id]).map((h) => h.short);
        const scores = [
          lg.energy ? `Energía ${lg.energy}/10` : null,
          lg.hunger ? `Hambre ${lg.hunger}/10` : null,
          lg.mood ? `Ánimo ${lg.mood}/10` : null,
          lg.pain ? `Dolor ${lg.pain}/10` : null,
        ].filter(Boolean).join(" · ");
        lines.push(`- **${dt}:** Hábitos ${doneList.length}/${PLAN_HABITS.length} (${doneList.join(", ") || "ninguno"})${scores ? ` | ${scores}` : ""}${lg.note ? ` | Nota: "${lg.note}"` : ""}`);
      }
    }

    // Sunday body measurements
    if (planMeasurements.length > 0) {
      lines.push(`### Medidas dominicales (pulgadas) y fotos (${planMeasurements.length} registros)`);
      lines.push(`| Fecha | Semana | Cintura (in) | Brazo (in) | Muslo (in) | Foto |`);
      lines.push(`| --- | --- | --- | --- | --- | --- |`);
      for (const m of planMeasurements) {
        const wi = getPlanWeekInfo(m.date, planConfig);
        lines.push(`| ${m.date} | ${wi.shortTag || "—"} | ${m.waistIn ?? "—"} | ${m.armIn ?? "—"} | ${m.thighIn ?? "—"} | ${m.photoDone ? "Sí" : "No"} |`);
      }
    }

    // Weekly notes
    const noteEntries = Object.entries(planWeekNotes || {}).filter(([, txt]) => txt && txt.trim());
    if (noteEntries.length > 0) {
      lines.push(`### Notas semanales del plan`);
      for (const [wk, txt] of noteEntries.sort((a, b) => b[0].localeCompare(a[0]))) {
        const wi = getPlanWeekInfo(wk, planConfig);
        lines.push(`- **${wi.shortTag || wk} (${wk}):** ${txt}`);
      }
    }
    lines.push("");
  }

  // ── 2. ACTIVE DAY / LIVE SNAPSHOT ─────────────────────────────────────────
  if (focusDay) {
    const focusActs = actsByDate[refDate] || [];
    const strain = computeWhoopStrain(focusDay, focusActs);
    const sweatMl = focusActs.reduce((s, a) => s + (Number(a.waterEstimated) || 0), 0);
    const bbLive = focusDay.bodyBatteryLatest ?? focusDay.bodyBattery;
    lines.push(`## 1. Foto en vivo del día (${refDate}${refDate === today ? " — día en curso / parcial" : ""})`);
    lines.push(`- **Recuperación:** ${focusDay.recovery ?? "—"}% | **Batería corporal:** ${bbLive ?? "—"}% actual (despertar ${focusDay.bodyBatteryWake ?? "—"}%, máx ${focusDay.bodyBattery ?? "—"}%, mín ${focusDay.bodyBatteryMin ?? "—"}%, +${focusDay.bodyBatteryCharged ?? "—"} cargada / −${focusDay.bodyBatteryDrained ?? "—"} drenada, sueño +${focusDay.bodyBatterySleepImpact ?? "—"})`);
    lines.push(`- **Sueño:** ${fmtH(focusDay.sleep)} (puntaje Garmin ${focusDay.score ?? "—"}%${focusDay.sleepNeedMin ? `, meta ${fmtMin(focusDay.sleepNeedMin)}` : ""}${focusDay.nextSleepNeedMin ? `, próxima noche ${fmtMin(focusDay.nextSleepNeedMin)}` : ""}${focusDay.napMin ? `, siesta ${focusDay.napMin}m` : ""}) | Etapas: Profundo ${fmtMin(focusDay.sleepDeep)}, REM ${fmtMin(focusDay.sleepRem)}, Ligero ${fmtMin(focusDay.sleepLight)}, Despierto ${fmtMin(focusDay.sleepAwake)} (${focusDay.awakeCount ?? "—"} despertares)`);
    lines.push(`- **HRV y Corazón:** HRV ${focusDay.hrv ?? "—"} ms (media 7d ${focusDay.hrvWeeklyAvg ?? "—"} ms, pico 5m ${focusDay.hrv5MinHigh ?? "—"} ms, estado ${focusDay.hrvStatus || "—"}${focusDay.hrvBaseline?.balancedLow ? `, base ${focusDay.hrvBaseline.balancedLow}–${focusDay.hrvBaseline.balancedUpper} ms` : ""}) | RHR ${focusDay.rhr ?? "—"} lpm (media 7d ${focusDay.rhr7dAvg ?? "—"}, mín ${focusDay.minHR ?? "—"}, máx ${focusDay.maxHR ?? "—"}, sueño ${focusDay.sleepAvgHR ?? "—"})`);
    lines.push(`- **Estrés y Signos:** Estrés prom ${focusDay.stress ?? "—"} / máx ${focusDay.stressMax ?? "—"} (${focusDay.stressQualifier || "—"}${focusDay.stressRestPct != null ? `; Desc ${focusDay.stressRestPct}% / Bajo ${focusDay.stressLowPct ?? 0}% / Med ${focusDay.stressMedPct ?? 0}% / Alto ${focusDay.stressHighPct ?? 0}%` : ""}) | SpO2 ${focusDay.spo2Avg ?? "—"}% (mín ${focusDay.spo2Min ?? "—"}%) | Respiración ${focusDay.respirationAvg ?? "—"} rpm`);
    lines.push(`- **Esfuerzo y Movimiento:** Strain Est. ${strain.value != null ? `${strain.value.toFixed(1)}/21 (${strain.label}${strain.breakdown ? ` · ${strain.breakdown}` : ""})` : "—"} | Pasos ${nf(focusDay.steps)}/${nf(focusDay.stepGoal || 10000)} (${focusDay.distanceMeters ? `${(focusDay.distanceMeters / 1000).toFixed(1)} km` : "—"}) | Intensidad: Mod ${focusDay.intensityMod ?? 0}m · Vig ${focusDay.intensityVig ?? 0}m`);
    lines.push(`- **Nutrición y Agua:** Consumidas ${nf(focusDay.calIn)} kcal vs Quemadas Garmin ${nf(focusDay.calOut)} kcal (Activas ${nf(focusDay.calActive)}, Reposo ${nf(focusDay.calRest)}) · Balance ${focusDay.calIn > 0 && focusDay.calOut > 0 ? `${focusDay.calIn - focusDay.calOut > 0 ? "+" : ""}${nf(Math.round(focusDay.calIn - focusDay.calOut))} kcal` : "—"} | Macros: P ${Math.round(focusDay.p || 0)}g / C ${Math.round(focusDay.c || 0)}g / G ${Math.round(focusDay.g || 0)}g | Agua ${focusDay.hydrationMl ? `${(focusDay.hydrationMl / 1000).toFixed(2)} L` : "0 L"} / ${((focusDay.hydrationGoalMl || waterGoalMl) / 1000).toFixed(2)} L${sweatMl > 0 ? ` (sudor est. actividades: ${nf(sweatMl)} ml)` : ""}`);
    if (focusDay.bodyBatteryEvents?.length > 0) {
      lines.push(`- **Eventos Batería Corporal hoy:** ${focusDay.bodyBatteryEvents.map((e) => `${e.type} ${e.time || ""} (${e.impact > 0 ? "+" : ""}${e.impact}${e.durationMin ? `, ${e.durationMin}m` : ""})`).join(" | ")}`);
    }
    if (focusDay.bodyBatteryTimeline?.length > 0) {
      lines.push(`- **Curva horaria Batería Corporal:** ${focusDay.bodyBatteryTimeline.map((p) => `${p.time || p.h}=${p.v}%`).join(" → ")}`);
    }
    if (focusDay.focus?.length > 0) {
      lines.push(`- **Enfoque / Notas del día:** ${focusDay.focus.join(", ")}`);
    }
    lines.push("");
  }

  // ── 3. PERIOD AVERAGES (EXCLUDING TODAY IF PARTIAL) ───────────────────────
  const closedDays = days.filter((d) => d.date !== today);
  if (closedDays.length > 0) {
    const avgCalIn = avg(closedDays.map((d) => d.calIn));
    const avgCalOut = avg(closedDays.map((d) => d.calOut));
    const avgBal = avgCalIn != null && avgCalOut != null ? avgCalIn - avgCalOut : null;
    lines.push(`## 2. Promedios del período (${closedDays.length} días cerrados, excluyendo hoy por ser parcial)`);
    lines.push(`- **Recuperación:** ${avg(closedDays.map((d) => d.recovery)) != null ? `${Math.round(avg(closedDays.map((d) => d.recovery)))}%` : "—"} | **Sueño:** ${fmtH(avg(closedDays.map((d) => d.sleep)))} (score ${avg(closedDays.map((d) => d.score)) != null ? `${Math.round(avg(closedDays.map((d) => d.score)))}%` : "—"})`);
    lines.push(`- **HRV:** ${avg(closedDays.map((d) => d.hrv)) != null ? `${Math.round(avg(closedDays.map((d) => d.hrv)))} ms` : "—"} | **RHR:** ${avg(closedDays.map((d) => d.rhr)) != null ? `${Math.round(avg(closedDays.map((d) => d.rhr)))} lpm` : "—"} | **Estrés:** ${avg(closedDays.map((d) => d.stress)) != null ? Math.round(avg(closedDays.map((d) => d.stress))) : "—"} | **Batería máx:** ${avg(closedDays.map((d) => d.bodyBattery)) != null ? `${Math.round(avg(closedDays.map((d) => d.bodyBattery)))}%` : "—"}`);
    lines.push(`- **Pasos:** ${avg(closedDays.map((d) => d.steps)) != null ? nf(Math.round(avg(closedDays.map((d) => d.steps)))) : "—"} | **Calorías quemadas:** ${avgCalOut != null ? nf(Math.round(avgCalOut)) : "—"} kcal (activas ${avg(closedDays.map((d) => d.calActive)) != null ? nf(Math.round(avg(closedDays.map((d) => d.calActive)))) : "—"})`);
    lines.push(`- **Alimentación (días con comida):** ${avgCalIn != null ? `${nf(Math.round(avgCalIn))} kcal` : "—"} | **Balance prom:** ${avgBal != null ? `${avgBal > 0 ? "+" : ""}${nf(Math.round(avgBal))} kcal` : "—"} | **Macros:** P ${avg(closedDays.filter((d) => d.calIn > 0).map((d) => d.p)) != null ? `${Math.round(avg(closedDays.filter((d) => d.calIn > 0).map((d) => d.p)))}g` : "—"} · C ${avg(closedDays.filter((d) => d.calIn > 0).map((d) => d.c)) != null ? `${Math.round(avg(closedDays.filter((d) => d.calIn > 0).map((d) => d.c)))}g` : "—"} · G ${avg(closedDays.filter((d) => d.calIn > 0).map((d) => d.g)) != null ? `${Math.round(avg(closedDays.filter((d) => d.calIn > 0).map((d) => d.g)))}g` : "—"} | **Agua:** ${avg(closedDays.map((d) => d.hydrationMl)) != null ? `${(avg(closedDays.map((d) => d.hydrationMl)) / 1000).toFixed(2)} L` : "—"}`);
    lines.push("");
  }

  // ── 4. DAILY MASTER TABLE ─────────────────────────────────────────────────
  lines.push(`## 3. Telemetría diaria completa (${days.length} días)`);
  if (days.length > 0) {
    lines.push(`| Fecha | Rec% | Sueño | Score | Prof/REM/Lig/Desp | HRV | RHR | Batt (Live/Máx/Mín) | Estrés | SpO2/Resp | Strain | Pasos | Int (M/V) | Out (Act) | In | Bal | P/C/G (g) | Agua | Focus |`);
    lines.push(`| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
    for (const d of days) {
      const st = computeWhoopStrain(d, actsByDate[d.date] || []);
      const stages = (d.sleepDeep != null || d.sleepRem != null)
        ? `${d.sleepDeep ?? 0}/${d.sleepRem ?? 0}/${d.sleepLight ?? 0}/${d.sleepAwake ?? 0}m`
        : "—";
      const batt = (d.bodyBatteryLatest != null || d.bodyBattery != null)
        ? `${d.bodyBatteryLatest ?? d.bodyBattery ?? "—"}/${d.bodyBattery ?? "—"}/${d.bodyBatteryMin ?? "—"}`
        : "—";
      const bal = d.calIn > 0 && d.calOut > 0 ? `${d.calIn - d.calOut > 0 ? "+" : ""}${Math.round(d.calIn - d.calOut)}` : "—";
      const macros = d.calIn > 0 ? `${Math.round(d.p || 0)}/${Math.round(d.c || 0)}/${Math.round(d.g || 0)}` : "—";
      const outTxt = d.calOut > 0 ? `${Math.round(d.calOut)}${d.calActive != null ? ` (${Math.round(d.calActive)})` : ""}` : "—";
      const spo2Resp = (d.spo2Avg != null || d.respirationAvg != null)
        ? `${d.spo2Avg ?? "—"}% / ${d.respirationAvg ?? "—"}`
        : "—";
      const intTxt = (d.intensityMod != null || d.intensityVig != null) ? `${d.intensityMod ?? 0}/${d.intensityVig ?? 0}` : "—";
      lines.push(
        `| ${d.date}${d.date === today ? "*" : ""} | ${d.recovery ?? "—"} | ${fmtH(d.sleep)} | ${d.score ?? "—"} | ${stages} | ${d.hrv ?? "—"} | ${d.rhr ?? "—"} | ${batt} | ${d.stress ?? "—"} | ${spo2Resp} | ${st.value != null ? st.value.toFixed(1) : "—"} | ${d.steps ? nf(d.steps) : "—"} | ${intTxt} | ${outTxt} | ${d.calIn ? Math.round(d.calIn) : "—"} | ${bal} | ${macros} | ${d.hydrationMl ? `${(d.hydrationMl / 1000).toFixed(2)}L` : "—"} | ${d.focus?.length ? d.focus.join(", ") : "—"} |`
      );
    }
  } else {
    lines.push(`_Sin días registrados en este período._`);
  }
  lines.push("");

  // ── 5. DETAILED FOOD LOG ──────────────────────────────────────────────────
  lines.push(`## 4. Detalle de alimentación (${foods.length} registros)`);
  if (foods.length > 0) {
    const byDate = {};
    for (const f of foods) {
      if (!byDate[f.date]) byDate[f.date] = [];
      byDate[f.date].push(f);
    }
    for (const dt of Object.keys(byDate).sort().reverse()) {
      const list = byDate[dt];
      const totCal = list.reduce((s, f) => s + (f.cal || 0), 0);
      const totP = list.reduce((s, f) => s + (f.p || 0), 0);
      const totC = list.reduce((s, f) => s + (f.c || 0), 0);
      const totG = list.reduce((s, f) => s + (f.g || 0), 0);
      lines.push(`### ${dt} — Total: ${nf(Math.round(totCal))} kcal · P ${Math.round(totP)}g · C ${Math.round(totC)}g · G ${Math.round(totG)}g`);
      for (const f of list) {
        const qtyTxt = f.qty && f.unit ? ` (${f.qty} × ${f.unit})` : "";
        lines.push(`- ${f.name}${qtyTxt}: ${Math.round(f.cal || 0)} kcal · P ${f1(f.p || 0)}g · C ${f1(f.c || 0)}g · G ${f1(f.g || 0)}g`);
      }
    }
  } else {
    lines.push(`_Sin comidas individuales registradas en este período._`);
  }
  lines.push("");

  // ── 6. WEIGHT & BODY COMPOSITION ──────────────────────────────────────────
  lines.push(`## 5. Peso y composición corporal (${biosToShow.length} registros${rangeBios.length === 0 && biosToShow.length > 0 ? " recientes fuera del rango" : ""})`);
  if (biosToShow.length > 0) {
    if (allBiosSorted.length >= 2) {
      const first = allBiosSorted[0], last = allBiosSorted[allBiosSorted.length - 1];
      const dAll = Math.round((last.weight - first.weight) * 10) / 10;
      lines.push(`- **Tendencia histórica (${first.date} → ${last.date}):** ${first.weight.toFixed(1)} kg → ${last.weight.toFixed(1)} kg (${dAll > 0 ? "+" : ""}${dAll} kg)`);
    }
    lines.push(`| Fecha | Peso (kg) | IMC | Grasa % | Músculo (kg) | Visceral | Agua % | Proteína % | BMR | Origen |`);
    lines.push(`| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`);
    for (const b of biosToShow) {
      lines.push(`| ${b.date} | ${b.weight.toFixed(1)} | ${b.imc ?? "—"} | ${b.fat != null ? `${b.fat}%` : "—"} | ${b.muscle != null ? b.muscle : "—"} | ${b.visceral ?? "—"} | ${b.water != null ? `${b.water}%` : "—"} | ${b.protein != null ? `${b.protein}%` : "—"} | ${b.dmr ?? "—"} | ${b.source || "manual"} |`);
    }
  } else {
    lines.push(`_Sin pesajes registrados._`);
  }
  lines.push("");

  // ── 7. GARMIN ACTIVITIES ──────────────────────────────────────────────────
  lines.push(`## 6. Actividades de Garmin (${activities.length} sesiones)`);
  if (activities.length > 0) {
    for (const a of activities) {
      const zones = Array.isArray(a.hrZones) && a.hrZones.some((z) => z > 0)
        ? ` | Zonas FC: ${a.hrZones.map((s, i) => `Z${i + 1} ${Math.round(s / 60)}m`).join(", ")}`
        : "";
      const extras = [
        a.calories != null ? `${nf(a.calories)} kcal` : null,
        a.avgHR != null ? `FC ${a.avgHR}/${a.maxHR ?? "—"} lpm` : null,
        a.trainingLoad != null ? `Carga ${a.trainingLoad}` : null,
        a.aerobicTE != null ? `TE Aer ${a.aerobicTE}` : null,
        a.anaerobicTE != null && a.anaerobicTE > 0 ? `Anaer ${a.anaerobicTE}` : null,
        a.trainingEffectLabel ? a.trainingEffectLabel : null,
        a.waterEstimated ? `Sudor est. ${nf(a.waterEstimated)} ml` : null,
        a.diffBodyBattery != null ? `BB ${a.diffBodyBattery}` : null,
        a.cadence ? `Cad ${a.cadence} ppm` : null,
        a.avgStrideLength ? `Zancada ${a.avgStrideLength} cm` : null,
        a.elevationGain ? `+${a.elevationGain}m desnivel` : null,
        a.isPR ? "🏆 PR" : null,
      ].filter(Boolean).join(" · ");
      lines.push(`- **${a.date}${a.startTimeLocal ? ` ${a.startTimeLocal.slice(11, 16)}` : ""} — ${a.name} (${a.typeKey})**: ${fmtSecDur(a.durationSec)}${a.km > 0 ? `, ${a.km} km (${a.pace})` : ""} | ${extras}${zones}`);
    }
  } else {
    lines.push(`_Sin actividades de Garmin en este período._`);
  }
  lines.push("");

  // ── 8. STRENGTH TRAINING (HEVY + MANUAL) ──────────────────────────────────
  const hevySessionsMap = {};
  for (const s of hevyInRange) {
    const key = `${s.date}|${s.title || "Sesión de fuerza"}`;
    if (!hevySessionsMap[key]) hevySessionsMap[key] = { date: s.date, title: s.title || "Sesión de fuerza", exercises: {} };
    const exName = s.exercise_title || "Ejercicio";
    if (!hevySessionsMap[key].exercises[exName]) hevySessionsMap[key].exercises[exName] = [];
    hevySessionsMap[key].exercises[exName].push(s);
  }
  const hevySessions = Object.values(hevySessionsMap).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  lines.push(`## 7. Entrenamiento de Fuerza (${hevySessions.length} sesiones Hevy · ${hevyInRange.length} series${strInRange.length ? ` + ${strInRange.length} registros manuales` : ""})`);
  if (hevySessions.length > 0) {
    for (const sess of hevySessions) {
      let totalVol = 0;
      const exLines = [];
      for (const [exName, setsList] of Object.entries(sess.exercises)) {
        for (const st of setsList) {
          if (st.weight_lbs > 0 && st.reps > 0) totalVol += st.weight_lbs * st.reps;
        }
        exLines.push(`  - ${exName}: ${setsList.map(formatHevySetShort).join(", ")}`);
      }
      lines.push(`### ${sess.date} — ${sess.title}${totalVol > 0 ? ` (Volumen: ${nf(Math.round(totalVol))} lb)` : ""}`);
      lines.push(...exLines);
    }
  }
  if (strInRange.length > 0) {
    lines.push(`### Registros manuales de fuerza`);
    for (const s of strInRange) {
      lines.push(`- ${s.date} — ${s.exercise}: ${s.sets}×${s.reps}${s.weight ? ` @ ${s.weight} kg` : ""}${s.rpe ? ` (RPE ${s.rpe})` : ""}`);
    }
  }
  if (hevySessions.length === 0 && strInRange.length === 0) {
    lines.push(`_Sin entrenamientos de fuerza en este período._`);
  }
  lines.push("");

  // ── 9. RUNNING LOG & SHOES ────────────────────────────────────────────────
  if (runsInRange.length > 0 || shoes.length > 0) {
    lines.push(`## 8. Running y Zapatillas (${runsInRange.length} carreras en período)`);
    for (const r of runsInRange) {
      lines.push(`- ${r.date}: ${r.km} km en ${r.time} (${r.pace})${r.lpm ? ` · FC ${r.lpm}` : ""}${r.ppm ? ` · Cad ${r.ppm}` : ""}${r.shoe ? ` · Tenis: ${r.shoe}` : ""}`);
    }
    if (shoes.length > 0) {
      const shoeTotals = shoes.map((sh) => {
        const km = runs.filter((r) => r.shoe === sh.name).reduce((s, r) => s + (Number(r.km) || 0), 0);
        return `${sh.name} (${(km + (sh.initKm || 0)).toFixed(1)}/${sh.maxKm || 500} km)`;
      });
      lines.push(`- **Zapatillas:** ${shoeTotals.join(" | ")}`);
    }
    lines.push("");
  }

  // ── 10. AI COACH PROMPT FOOTER ────────────────────────────────────────────
  lines.push(`---`);
  lines.push(`**Instrucción para mi Coach IA:** Analizá todos mis datos de arriba (recuperación, sueño, HRV, carga de entrenamiento, fuerza, peso, nutrición e hidratación) y dame: (1) diagnóstico claro de cómo viene mi cuerpo, (2) qué ajustar en entrenamiento esta semana, (3) ajustes concretos en calorías/proteína/agua, y (4) prioridades para dormir y recuperar mejor.`);

  const markdown = lines.join("\n");
  return {
    markdown,
    stats: {
      days: days.length,
      foodEntries: foods.length,
      weighIns: biosToShow.length,
      garminActivities: activities.length,
      hevySessions: hevySessions.length,
      hevySets: hevyInRange.length,
      runs: runsInRange.length,
      chars: markdown.length,
    },
  };
}
