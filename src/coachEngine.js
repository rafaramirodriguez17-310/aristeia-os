const fmtMin = (m) => {
  if (!m || m <= 0) return "—";
  const r = Math.round(m);
  return r >= 60 ? `${Math.floor(r / 60)}h ${String(r % 60).padStart(2, "0")}m` : `${r}m`;
};

const fmtH = (h) => {
  if (!h || h <= 0) return "—";
  return fmtMin(Math.round(h * 60));
};

/**
 * Computes a WHOOP-style logarithmic Strain score (0.0 – 21.0)
 * from real Garmin daily signals:
 * - Activity Training Load (Garmin EPOC-based load)
 * - Intensity Minutes (moderate + 2 * vigorous)
 * - Active Calories burned
 * - Daily steps baseline
 */
export function computeWhoopStrain(day = {}, dayActivities = []) {
  const actLoad = (dayActivities || []).reduce((sum, a) => sum + (Number(a.trainingLoad) || 0), 0);
  const effIntMin = (day.intensityMod || 0) + 2 * (day.intensityVig || 0);
  const calActive = day.calActive || 0;
  const steps = day.steps || 0;

  if (actLoad <= 0 && effIntMin <= 0 && calActive <= 0 && steps <= 0) {
    return { value: null, label: "Sin datos", level: "none", breakdown: "" };
  }

  // Weighted physiological load index calibrated to WHOOP's 0–21 logarithmic curve
  const loadComponent = actLoad * 0.65;
  const intensityComponent = effIntMin * 0.95;
  const activeCalComponent = calActive * 0.11;
  const stepsComponent = Math.min(steps, 25000) * 0.0022;

  // Avoid double-counting: take the dominant cardio driver + baseline movement
  const cardioDriver = Math.max(loadComponent, intensityComponent * 0.85) + activeCalComponent * 0.65;
  const rawLoad = cardioDriver + stepsComponent;

  const strain = Math.min(20.9, Math.max(0.5, 21 * (1 - Math.exp(-rawLoad / 175))));
  const rounded = Math.round(strain * 10) / 10;

  let label = "Ligero";
  let level = "low";
  if (rounded >= 18) { label = "Máximo"; level = "max"; }
  else if (rounded >= 14) { label = "Alto"; level = "high"; }
  else if (rounded >= 10) { label = "Moderado"; level = "med"; }

  const parts = [];
  if (actLoad > 0) parts.push(`Carga Garmin ${Math.round(actLoad)}`);
  if (calActive > 0) parts.push(`${Math.round(calActive)} kcal activas`);
  if (effIntMin > 0) parts.push(`${effIntMin} min intensidad`);
  if (steps > 0) parts.push(`${steps.toLocaleString("en-US")} pasos`);

  return {
    value: rounded,
    label,
    level,
    breakdown: parts.join(" · "),
  };
}

/**
 * Generates an extensive, multi-factor interactive Coach analysis using
 * all synced Garmin metrics + nutrition + hydration.
 */
export function buildCoachAnalysis({
  day = {},
  goals = { cal: 2400, p: 180, c: 280, g: 60 },
  waterGoalMl = 3000,
  dayActivities = [],
  last7 = [],
  latestVo2Max = null,
  latestWeightKg = null,
  isToday = true,
}) {
  const strain = computeWhoopStrain(day, dayActivities);
  const rec = day.recovery;
  const bbLive = day.bodyBatteryLatest ?? day.bodyBattery;
  const bbMax = day.bodyBattery;
  const bbDrained = day.bodyBatteryDrained;
  const hrv = day.hrv;
  const bl = day.hrvBaseline;
  const rhr = day.rhr;
  const rhr7d = day.rhr7dAvg;
  const sl = day.sleep;
  const score = day.score;
  const needMin = day.sleepNeedMin || 480;
  const nextNeedMin = day.nextSleepNeedMin || needMin;
  const calIn = day.calIn || 0;
  const calOut = day.calOut || 0;
  const waterMl = day.hydrationMl || 0;
  const effWaterGoal = day.hydrationGoalMl || waterGoalMl || 3000;
  const stress = day.stress;
  const vo2 = day.vo2Max ?? latestVo2Max?.value ?? null;

  const signals = [];

  // 1. HRV signal
  if (hrv != null) {
    if (bl?.balancedLow && bl?.balancedUpper) {
      if (hrv >= bl.balancedLow && hrv <= bl.balancedUpper) {
        signals.push({ text: `HRV ${hrv} ms (en rango base ${bl.balancedLow}–${bl.balancedUpper})`, tone: "ok" });
      } else if (hrv > bl.balancedUpper) {
        signals.push({ text: `HRV ${hrv} ms (por encima de tu base)`, tone: "ok" });
      } else {
        signals.push({ text: `HRV ${hrv} ms (debajo de base ${bl.balancedLow}–${bl.balancedUpper})`, tone: "mid" });
      }
    } else {
      signals.push({ text: `HRV ${hrv} ms`, tone: "info" });
    }
  }

  // 2. RHR signal
  if (rhr != null && rhr7d != null) {
    const diff = rhr - rhr7d;
    if (diff <= -2) signals.push({ text: `RHR ${rhr} lpm (${diff} vs 7d · excelente)`, tone: "ok" });
    else if (diff >= 3) signals.push({ text: `RHR ${rhr} lpm (+${diff} vs 7d · fatiga)`, tone: "bad" });
    else signals.push({ text: `RHR ${rhr} lpm (estable vs ${rhr7d})`, tone: "info" });
  } else if (rhr != null) {
    signals.push({ text: `RHR ${rhr} lpm`, tone: "info" });
  }

  // 3. Live Body Battery signal
  if (bbLive != null) {
    if (bbLive <= 30) signals.push({ text: `Batería actual ${bbLive}% (reserva baja)`, tone: "bad" });
    else if (bbLive >= 70) signals.push({ text: `Batería actual ${bbLive}% (energía alta)`, tone: "ok" });
    else signals.push({ text: `Batería actual ${bbLive}%`, tone: "mid" });
  }

  // 4. Sleep quality / fragmentation signal
  if (score != null) {
    if (day.awakeCount >= 4 || (day.sleepAwake && day.sleepAwake >= 60)) {
      signals.push({ text: `Sueño fragmentado (${day.awakeCount || "varios"} despertares)`, tone: "mid" });
    } else if (score >= 80) {
      signals.push({ text: `Sueño óptimo (${score}%)`, tone: "ok" });
    } else if (score < 60) {
      signals.push({ text: `Puntaje sueño bajo (${score}%)`, tone: "bad" });
    }
  }

  // 5. Stress & SpO2
  if (stress != null && stress >= 55) {
    signals.push({ text: `Estrés elevado (${stress})`, tone: "bad" });
  } else if (stress != null && stress <= 28) {
    signals.push({ text: `Estrés en calma (${stress})`, tone: "ok" });
  }
  if (vo2 != null) {
    signals.push({ text: `VO2 Max ${vo2} · Superior`, tone: "ok" });
  }

  // Headline & Main Summary
  let tone = "info";
  let headline = "Esperando telemetría de Garmin para este día";
  const summaryParts = [];

  if (rec != null) {
    if (rec >= 67) {
      tone = "ok";
      headline = `Recuperación alta (${rec}%) · Cuerpo listo para rendir`;
    } else if (rec >= 34) {
      tone = "mid";
      headline = `Recuperación moderada (${rec}%) · Entrenamiento controlado`;
    } else {
      tone = "bad";
      headline = `Recuperación baja (${rec}%) · Priorizá descanso y nutrición`;
    }
  }

  if (hrv != null && rhr != null) {
    const rhrTxt = rhr7d != null
      ? rhr < rhr7d
        ? `${rhr} lpm (${rhr7d - rhr} lpm por debajo de tu media de 7 días, señal de gran adaptación)`
        : `${rhr} lpm (media 7d: ${rhr7d} lpm)`
      : `${rhr} lpm`;
    summaryParts.push(`Tu sistema nervioso muestra HRV de ${hrv} ms y pulso en reposo de ${rhrTxt}.`);
  }

  if (sl != null) {
    const diffMin = Math.round(sl * 60 - needMin);
    const needTxt = diffMin >= 0
      ? `cumpliendo tu necesidad de ${fmtMin(needMin)}`
      : `con un déficit de ${fmtMin(Math.abs(diffMin))} frente a tu necesidad de ${fmtMin(needMin)}`;
    const fragTxt = day.awakeCount >= 4
      ? ` aunque estuvo interrumpido (${day.awakeCount} despertares, puntaje ${score ?? "—"}%)`
      : score != null
      ? ` con puntaje Garmin de ${score}%`
      : "";
    summaryParts.push(`Dormiste ${fmtH(sl)} (${needTxt}${fragTxt}).`);
  }

  if (bbLive != null && bbMax != null) {
    const actName = dayActivities?.[0]?.name;
    if (bbLive <= 35 && bbMax >= 75) {
      summaryParts.push(
        `Arrancaste con energía alta (${bbMax}%), pero tu batería corporal ya bajó a ${bbLive}%${actName ? ` tras ${actName}` : ""}${bbDrained ? ` (−${bbDrained} drenados hoy)` : ""}.`
      );
    } else if (bbLive >= 65) {
      summaryParts.push(`Tu batería corporal sigue fuerte en ${bbLive}%${bbDrained ? ` (drenaje moderado de −${bbDrained})` : ""}.`);
    } else {
      summaryParts.push(`Tu batería corporal actual está en ${bbLive}% (máximo del día ${bbMax}%).`);
    }
  }

  // Training Tab Advice
  const trainingBullets = [];
  if (strain.value != null && strain.value >= 14) {
    trainingBullets.push(
      `Ya acumulaste un Strain alto (${strain.value} / 21${dayActivities[0] ? ` con ${dayActivities[0].name}` : ""}). No hace falta meter otra sesión exigente hoy: priorizá vuelta a la calma, estiramientos y recarga.`
    );
  } else if (rec != null && rec >= 67 && (bbLive == null || bbLive >= 50)) {
    trainingBullets.push(
      `Ventana ideal para entrenar fuerte (fuerza pesada, HIIT o zonas Z3–Z4). Tu fisiología soporta un Strain objetivo de 14–17.`
    );
  } else if (bbLive != null && bbLive < 35) {
    trainingBullets.push(
      `Aunque tu recuperación matutina fue ${rec ?? "buena"}%, tu batería actual está en ${bbLive}%. Si entrenás ahora, mantenelo en Zona 1–2, técnica o movilidad suave.`
    );
  } else if (rec != null && rec >= 34) {
    trainingBullets.push(
      `Recuperación media (${rec}%): apuntá a volumen moderado (RPE 7–8 o cardio aeróbico Z2, Strain objetivo 10–13) sin llevar series al fallo extremo.`
    );
  } else if (rec != null) {
    trainingBullets.push(
      `Recuperación baja (${rec}%): día recomendado para descanso activo (caminata ligera, movilidad o sueño extra) para evitar acumular fatiga.`
    );
  } else {
    trainingBullets.push("Sincronizá Garmin para recibir una recomendación de intensidad basada en tu HRV, RHR y Strain.");
  }

  if (dayActivities.length > 0) {
    const totalLoad = dayActivities.reduce((s, a) => s + (a.trainingLoad || 0), 0);
    const totalKcal = dayActivities.reduce((s, a) => s + (a.calories || 0), 0);
    trainingBullets.push(
      `Hoy registraste ${dayActivities.length} actividad${dayActivities.length > 1 ? "es" : ""} en Garmin (${totalKcal.toLocaleString("en-US")} kcal${totalLoad > 0 ? ` · Carga total ${totalLoad}` : ""}).`
    );
  }
  if (vo2 != null) {
    trainingBullets.push(`Tu VO2 Max actual de Garmin es ${vo2} ml/kg/min (rango atlético superior).`);
  }

  // Nutrition & Hydration Tab Advice
  const nutritionBullets = [];
  const remCal = Math.max(0, Math.round(goals.cal - calIn));
  const remProt = Math.max(0, Math.round(goals.p - (day.p || 0)));
  if (calIn > 0) {
    const bal = calOut > 0 ? Math.round(calIn - calOut) : null;
    nutritionBullets.push(
      `Llevás ${calIn.toLocaleString("en-US")} de ${goals.cal.toLocaleString("en-US")} kcal (${remCal > 0 ? `te quedan ${remCal.toLocaleString("en-US")} kcal` : "meta alcanzada"})${bal != null ? ` · Balance real vs Garmin: ${bal > 0 ? "+" : ""}${bal.toLocaleString("en-US")} kcal.` : "."}`
    );
    if (remProt > 0) {
      const protPerKg = latestWeightKg ? ` (${((day.p || 0) / latestWeightKg).toFixed(1)} g/kg)` : "";
      nutritionBullets.push(
        `Proteína: ${Math.round(day.p || 0)}g / ${goals.p}g${protPerKg}. Te faltan ${remProt}g para proteger masa muscular y acelerar la recuperación.`
      );
    } else {
      const protPerKg = latestWeightKg ? ` · ${((day.p || 0) / latestWeightKg).toFixed(1)} g/kg` : "";
      nutritionBullets.push(`Meta de proteína cumplida (${Math.round(day.p || 0)}g / ${goals.p}g${protPerKg}).`);
    }
  } else {
    const protTargetKg = latestWeightKg ? ` (~${(goals.p / latestWeightKg).toFixed(1)} g/kg para tus ${latestWeightKg} kg)` : "";
    nutritionBullets.push(
      `Aún no cargaste comidas ${isToday ? "hoy" : "este día"}. Meta: ${goals.cal.toLocaleString("en-US")} kcal y ${goals.p}g de proteína${protTargetKg}.${calOut > 0 ? ` Garmin ya reporta ${calOut.toLocaleString("en-US")} kcal quemadas.` : ""}`
    );
  }

  const sweatLossMl = (dayActivities || []).reduce((s, a) => s + (Number(a.waterEstimated) || 0), 0);
  const extraSweatNote = sweatLossMl >= 250
    ? ` Garmin estima ${sweatLossMl.toLocaleString("en-US")} ml perdidos en sudor hoy — reponé agua + electrolitos.`
    : (day.calActive || 0) >= 600
    ? " Por tu alto gasto activo de hoy, sumá electrolitos/sodio además del agua."
    : "";
  const remWater = Math.max(0, effWaterGoal - waterMl);
  if (remWater > 0) {
    nutritionBullets.push(
      `Hidratación: ${(waterMl / 1000).toFixed(2)} L / ${(effWaterGoal / 1000).toFixed(2)} L. Te faltan ${remWater.toLocaleString("en-US")} ml.${extraSweatNote}`
    );
  } else {
    nutritionBullets.push(
      `Hidratación cumplida (${(waterMl / 1000).toFixed(2)} L).${extraSweatNote}`
    );
  }

  // Sleep & Recovery Plan Tab Advice
  const sleepBullets = [];
  sleepBullets.push(
    `Objetivo sugerido para esta noche: dormir al menos ${fmtMin(nextNeedMin)} (calculado por Garmin Sleep Coach según tu carga y deuda de sueño).`
  );
  if (day.sleepDeep != null && day.sleepRem != null) {
    const restPct = day.sleep ? Math.round(((day.sleepDeep + day.sleepRem) / (day.sleep * 60)) * 100) : null;
    sleepBullets.push(
      `Anoche tuviste ${fmtMin(day.sleepDeep)} de sueño profundo y ${fmtMin(day.sleepRem)} de REM${restPct ? ` (${restPct}% de sueño restaurador)` : ""}.`
    );
  }
  if (day.awakeCount >= 4 || (day.sleepAwake && day.sleepAwake >= 60)) {
    sleepBullets.push(
      `Tuviste ${day.awakeCount || "varios"} despertares (${fmtMin(day.sleepAwake)} despierto). Evitá pantallas/cafeína tarde y cená al menos 2 h antes de acostarte.`
    );
  }
  const avg7Sleep = last7.filter((x) => x.sleep > 0);
  if (avg7Sleep.length >= 3) {
    const meanH = avg7Sleep.reduce((s, x) => s + x.sleep, 0) / avg7Sleep.length;
    sleepBullets.push(`Tu promedio de sueño de los últimos ${avg7Sleep.length} días es ${fmtH(meanH)}.`);
  }
  if (day.spo2Avg != null || day.respirationAvg != null) {
    sleepBullets.push(
      `Signos nocturnos: SpO2 ${day.spo2Avg ?? "—"}%${day.spo2Min ? ` (mín ${day.spo2Min}%)` : ""} · Respiración ${day.respirationAvg ?? "—"} rpm.`
    );
  }

  return {
    strain,
    tone,
    headline,
    summary: summaryParts.join(" ") || "Sincronizá Garmin para ver tu diagnóstico diario completo.",
    signals: signals.slice(0, 5),
    tabs: {
      training: trainingBullets,
      nutrition: nutritionBullets,
      sleep: sleepBullets,
    },
  };
}
