const r1 = (n) => Math.round(n * 10) / 10;

export function calcPersonalizedRecovery(day, fallbackHrvMid, fallbackRhrBase) {
  const parts = [];
  if (day.score != null && day.score > 0) {
    parts.push({ weight: 0.35, score: Math.min(100, Math.max(1, day.score)) });
  }
  if (day.hrv != null && day.hrv > 0) {
    const bl = day.hrvBaseline;
    const hrvMid =
      bl && bl.balancedLow && bl.balancedUpper
        ? (bl.balancedLow + bl.balancedUpper) / 2
        : fallbackHrvMid || 75;
    const ratio = day.hrv / hrvMid;
    const hrvScore = Math.min(100, Math.max(10, Math.round(78 + (ratio - 1) * 110)));
    parts.push({ weight: 0.4, score: hrvScore });
  }
  if (day.rhr != null && day.rhr > 0) {
    const rhrBase = day.rhr7dAvg || fallbackRhrBase || 55;
    const diff = rhrBase - day.rhr;
    const rhrScore = Math.min(100, Math.max(10, Math.round(78 + diff * 5.5)));
    parts.push({ weight: 0.25, score: rhrScore });
  }
  if (parts.length === 0) return null;
  const totalW = parts.reduce((a, p) => a + p.weight, 0);
  const weighted = parts.reduce((a, p) => a + p.score * p.weight, 0) / totalW;
  return Math.round(Math.min(100, Math.max(1, weighted)));
}

function cleanNonNull(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== null && v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Non-destructive merge of Garmin daily records into existing healthLog.
 * Preserves manual fields (focus, goals, calIn, p, c, g) and never overwrites
 * existing values with nulls.
 */
export function mergeGarminDays(prevHealthLog, garminDays, defaultGoals) {
  const map = {};
  for (const h of prevHealthLog || []) {
    if (h?.date) map[h.date] = { ...h };
  }

  for (const g of garminDays || []) {
    if (!g?.date) continue;
    const existing = map[g.date] || {};
    const incoming = cleanNonNull(g);
    const mergedHydration =
      existing.hydrationManual && existing.hydrationMl != null
        ? Math.max(existing.hydrationMl, incoming.hydrationMl || 0)
        : incoming.hydrationMl ?? existing.hydrationMl;
    map[g.date] = {
      ...existing,
      ...incoming,
      ...(mergedHydration != null ? { hydrationMl: mergedHydration } : {}),
      ...(existing.hydrationManual ? { hydrationManual: true } : {}),
      goals: existing.goals || { ...defaultGoals },
      ...(existing.focus?.length ? { focus: existing.focus } : {}),
    };
  }

  const list = Object.values(map).sort((a, b) => a.date.localeCompare(b.date));

  // Ensure any day with HRV/RHR/Score but missing recovery gets computed cleanly
  const hrvVals = list.map((d) => d.hrv).filter((v) => v != null && v > 0);
  const rhrVals = list.map((d) => d.rhr).filter((v) => v != null && v > 0);
  const avgHrv = hrvVals.length ? hrvVals.reduce((a, b) => a + b, 0) / hrvVals.length : null;
  const avgRhr = rhrVals.length ? rhrVals.reduce((a, b) => a + b, 0) / rhrVals.length : null;

  return list.map((d) => {
    if (d.recovery == null && (d.hrv || d.rhr || d.score)) {
      const rec = calcPersonalizedRecovery(d, avgHrv, avgRhr);
      return rec != null ? { ...d, recovery: rec } : d;
    }
    return d;
  });
}

/**
 * Non-destructive merge of Garmin running activities into existing runs.
 * Preserves user-assigned shoes and manual runs.
 */
export function mergeGarminRuns(prevRuns, garminRuns, uidFn) {
  const list = [...(prevRuns || [])];
  for (const gr of garminRuns || []) {
    if (!gr?.date || !gr?.km) continue;
    const byGarminId = list.findIndex(
      (r) => gr.garminActivityId && r.garminActivityId === gr.garminActivityId
    );
    if (byGarminId >= 0) {
      const existing = list[byGarminId];
      list[byGarminId] = {
        ...existing,
        ...cleanNonNull(gr),
        id: existing.id,
        shoe: existing.shoe || gr.shoe || "",
      };
      continue;
    }
    // Avoid duplicating a manually entered run on the same day with nearly identical distance
    const likelyDup = list.findIndex(
      (r) => !r.garminActivityId && r.date === gr.date && Math.abs((+r.km || 0) - gr.km) <= 0.15
    );
    if (likelyDup >= 0) {
      const existing = list[likelyDup];
      list[likelyDup] = {
        ...existing,
        garminActivityId: gr.garminActivityId,
        lpm: existing.lpm || gr.lpm,
        ppm: existing.ppm || gr.ppm,
        calories: gr.calories ?? existing.calories,
        trainingLoad: gr.trainingLoad ?? existing.trainingLoad,
        aerobicTE: gr.aerobicTE ?? existing.aerobicTE,
        elevationGain: gr.elevationGain ?? existing.elevationGain,
      };
      continue;
    }
    list.push({
      ...gr,
      id: uidFn(),
    });
  }
  return list.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}

/**
 * Merge all Garmin activities (fútbol, fuerza, caminata, running, ciclismo, etc.).
 */
export function mergeGarminActivities(prevActs, incomingActs) {
  const map = {};
  for (const a of prevActs || []) {
    if (a?.garminActivityId) map[a.garminActivityId] = a;
  }
  for (const a of incomingActs || []) {
    if (a?.garminActivityId) {
      map[a.garminActivityId] = { ...(map[a.garminActivityId] || {}), ...a };
    }
  }
  return Object.values(map).sort((a, b) =>
    (b.startTimeLocal || b.date || "").localeCompare(a.startTimeLocal || a.date || "")
  );
}

/**
 * Non-destructive merge of Garmin weight entries into biometrics.
 * Never overwrites an existing manual reading on the same date.
 */
export function mergeGarminBiometrics(prevBios, garminBios, userHeight, uidFn) {
  const list = [...(prevBios || [])];
  const cm = Number(userHeight) || 181;
  for (const gb of garminBios || []) {
    if (!gb?.date || !gb?.weight) continue;
    const byId = list.findIndex(
      (b) => gb.garminWeightId && b.garminWeightId === gb.garminWeightId
    );
    const imc = gb.imc ?? r1(gb.weight / (cm / 100) ** 2);
    if (byId >= 0) {
      list[byId] = { ...list[byId], ...cleanNonNull(gb), imc, height: cm };
      continue;
    }
    const sameDay = list.findIndex((b) => b.date === gb.date);
    if (sameDay >= 0) {
      // Preserve manual composition entry on the same date
      continue;
    }
    list.push({
      id: uidFn(),
      height: cm,
      ...gb,
      imc,
    });
  }
  return list.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}

export async function fetchGarminSync({ days = 14, to, activitiesLimit = 40 } = {}) {
  const params = new URLSearchParams();
  params.set("days", String(days));
  params.set("activitiesLimit", String(activitiesLimit));
  if (to) params.set("to", to);

  const res = await fetch(`/api/garmin/sync?${params.toString()}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Error sincronizando Garmin (HTTP ${res.status})`);
  }
  return data;
}

export async function fetchGarminCached() {
  const res = await fetch("/api/garmin/cached", {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Error cargando sync automático (HTTP ${res.status})`);
  }
  return data;
}

