const GARMIN_BASE = "https://personal.connectapi.garmin.com";

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function fmtDate(d) {
  return d.toISOString().split("T")[0];
}

function addDays(dateStr, delta) {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return fmtDate(d);
}

function buildChunks(fromStr, toStr, maxSpan = 27) {
  const chunks = [];
  let cur = fromStr;
  while (cur <= toStr) {
    let end = addDays(cur, maxSpan);
    if (end > toStr) end = toStr;
    chunks.push({ from: cur, to: end });
    cur = addDays(end, 1);
  }
  return chunks;
}

function secToHMS(totalSec) {
  if (!totalSec || !isFinite(totalSec) || totalSec <= 0) return "00:00:00";
  const s = Math.round(totalSec);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function calcPaceStr(km, durationSec) {
  if (!km || km <= 0 || !durationSec || durationSec <= 0) return "--:--";
  const ps = durationSec / km;
  const m = Math.floor(ps / 60);
  const s = Math.round(ps % 60);
  if (s === 60) return `${m + 1}:00/km`;
  return `${m}:${String(s).padStart(2, "0")}/km`;
}

function round1(n) {
  return n == null || isNaN(n) ? null : Math.round(n * 10) / 10;
}

function round2(n) {
  return n == null || isNaN(n) ? null : Math.round(n * 100) / 100;
}

async function getGarminToken(apiKey) {
  const res = await fetch(
    `${GARMIN_BASE}/personalapitoken-service/personal-api/personal-api-key/token`,
    {
      method: "POST",
      headers: { Authorization: `ApiKey ${apiKey}` },
    }
  );
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Garmin token error (${res.status}): ${text.slice(0, 180)}`);
  }
  let token = text.trim();
  try {
    const parsed = JSON.parse(token);
    token = parsed.token || parsed.access_token || parsed.jwt || token;
  } catch {
    // Plain-text JWT
  }
  return token.replace(/^"|"$/g, "");
}

async function garminGet(path, token) {
  const res = await fetch(`${GARMIN_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    console.error(
      JSON.stringify({ message: "garmin endpoint non-ok", path, status: res.status })
    );
    return null;
  }
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function computePersonalizedRecovery(day, fallbackHrvMid, fallbackRhrBase) {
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
    // At personal baseline midpoint (~1.0) -> 78; +20% -> ~98; -25% -> ~35
    const hrvScore = Math.min(100, Math.max(10, Math.round(78 + (ratio - 1) * 110)));
    parts.push({ weight: 0.4, score: hrvScore });
  }

  if (day.rhr != null && day.rhr > 0) {
    const rhrBase = day.rhr7dAvg || fallbackRhrBase || 55;
    const diff = rhrBase - day.rhr; // positive = lower RHR than baseline = better recovery
    const rhrScore = Math.min(100, Math.max(10, Math.round(78 + diff * 5.5)));
    parts.push({ weight: 0.25, score: rhrScore });
  }

  if (parts.length === 0) return null;
  const totalW = parts.reduce((acc, p) => acc + p.weight, 0);
  const weighted = parts.reduce((acc, p) => acc + p.score * p.weight, 0) / totalW;
  return Math.round(Math.min(100, Math.max(1, weighted)));
}

function ensureDay(map, date) {
  if (!date) return null;
  if (!map[date]) {
    map[date] = { date };
  }
  return map[date];
}

async function syncGarminData(apiKey, fromStr, toStr, activitiesLimit) {
  const token = await getGarminToken(apiKey);
  const chunks = buildChunks(fromStr, toStr, 27);
  const daysMap = {};
  const bioMap = {};
  let latestVo2Max = null;

  // Fetch recent single-day summaries (gives exact bodyBatteryAtWakeTime & lastSevenDaysAvgRestingHeartRate)
  const recentDates = [toStr, addDays(toStr, -1), addDays(toStr, -2)].filter(
    (d) => d >= fromStr && d <= toStr
  );

  const vo2From = addDays(toStr, -45);
  const weightFrom = addDays(toStr, -365);

  const [chunkResults, recentSingles, activitiesRaw, vo2RecentRaw, weightYearRaw] = await Promise.all([
    Promise.all(
      chunks.map(async ({ from, to }) => {
        const [v2, sleeps, hrv, bb, hydration, maxMet, weights] = await Promise.all([
          garminGet(`/usersummary-service/v2/dailysummaries?startDate=${from}&endDate=${to}`, token),
          garminGet(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${from}&endDate=${to}`, token),
          garminGet(`/hrv-service/hrv/daily/${from}/${to}`, token),
          garminGet(`/wellness-service/wellness/bodyBattery/reports/daily?startDate=${from}&endDate=${to}`, token),
          garminGet(`/usersummary-service/stats/hydration/daily/${from}/${to}`, token),
          garminGet(`/metrics-service/metrics/maxmet/daily/${from}/${to}`, token),
          garminGet(`/weight-service/weight/range/${from}/${to}`, token),
        ]);
        return { v2, sleeps, hrv, bb, hydration, maxMet, weights };
      })
    ),
    Promise.all(
      recentDates.map((d) =>
        garminGet(`/usersummary-service/usersummary/daily?calendarDate=${d}`, token)
      )
    ),
    garminGet(
      `/activitylist-service/activities/search/activities?start=0&limit=${activitiesLimit}`,
      token
    ),
    garminGet(`/metrics-service/metrics/maxmet/daily/${vo2From}/${toStr}`, token),
    garminGet(`/weight-service/weight/range/${weightFrom}/${toStr}`, token),
  ]);

  // 1. Merge chunked daily metrics
  for (const res of chunkResults) {
    // Daily Summary v2
    const v2List = Array.isArray(res.v2?.data) ? res.v2.data : [];
    for (const item of v2List) {
      const d = ensureDay(daysMap, item.calendarDate);
      if (!d) continue;

      if (item.movement?.steps?.value != null) d.steps = Math.round(item.movement.steps.value);
      if (item.movement?.steps?.goal != null) d.stepGoal = Math.round(item.movement.steps.goal);
      if (item.movement?.steps?.distanceInMeters != null) {
        d.distanceMeters = Math.round(item.movement.steps.distanceInMeters);
      }
      if (item.movement?.floorsAscended?.value != null) {
        d.floorsAscended = Math.round(item.movement.floorsAscended.value);
      }

      if (item.calories?.burnedTotal != null) d.calOut = Math.round(item.calories.burnedTotal);
      if (item.calories?.burnedActive != null) d.calActive = Math.round(item.calories.burnedActive);
      if (item.calories?.burnedResting != null) d.calRest = Math.round(item.calories.burnedResting);

      if (item.heartRate?.restingValue != null) d.rhr = Math.round(item.heartRate.restingValue);
      if (item.heartRate?.minValue != null) d.minHR = Math.round(item.heartRate.minValue);
      if (item.heartRate?.maxValue != null) d.maxHR = Math.round(item.heartRate.maxValue);

      if (item.intensityMinutes?.moderate != null) {
        d.intensityMod = Math.round(item.intensityMinutes.moderate);
      }
      if (item.intensityMinutes?.vigorous != null) {
        d.intensityVig = Math.round(item.intensityMinutes.vigorous);
      }
      if (item.intensityMinutes?.goal != null) {
        d.intensityGoal = Math.round(item.intensityMinutes.goal);
      }

      if (item.stress?.avgLevel != null && item.stress.avgLevel >= 0) {
        d.stress = Math.round(item.stress.avgLevel);
      }
      if (item.stress?.maxLevel != null && item.stress.maxLevel >= 0) {
        d.stressMax = Math.round(item.stress.maxLevel);
      }
      if (item.stress?.qualifier) d.stressQualifier = item.stress.qualifier;
      if (item.stress?.restProportion != null) d.stressRestPct = Math.round(item.stress.restProportion * 100);
      if (item.stress?.lowStressProportion != null) d.stressLowPct = Math.round(item.stress.lowStressProportion * 100);
      if (item.stress?.mediumStressProportion != null) d.stressMedPct = Math.round(item.stress.mediumStressProportion * 100);
      if (item.stress?.highStressProportion != null) d.stressHighPct = Math.round(item.stress.highStressProportion * 100);

      if (item.bodyBattery) {
        if (item.bodyBattery.maxValue != null) d.bodyBattery = Math.round(item.bodyBattery.maxValue);
        if (item.bodyBattery.minValue != null) d.bodyBatteryMin = Math.round(item.bodyBattery.minValue);
        if (item.bodyBattery.chargedValue != null) d.bodyBatteryCharged = Math.round(item.bodyBattery.chargedValue);
        if (item.bodyBattery.drainedValue != null) d.bodyBatteryDrained = Math.round(item.bodyBattery.drainedValue);
        if (item.bodyBattery.latestValue != null) d.bodyBatteryLatest = Math.round(item.bodyBattery.latestValue);
        const rawEvents = Array.isArray(item.bodyBattery.activityEvents)
          ? item.bodyBattery.activityEvents
          : [];
        const sleepEvt = rawEvents.find((e) => e.eventType === "SLEEP");
        if (sleepEvt?.bodyBatteryImpact != null) {
          d.bodyBatterySleepImpact = Math.round(sleepEvt.bodyBatteryImpact);
        }
        if (rawEvents.length > 0) {
          d.bodyBatteryEvents = rawEvents
            .filter((e) => e.eventType && e.bodyBatteryImpact != null)
            .map((e) => ({
              type: e.eventType,
              time: typeof e.eventStartTimeLocal === "string" ? e.eventStartTimeLocal.slice(11, 16) : "",
              impact: Math.round(e.bodyBatteryImpact),
              durationMin: e.durationInMillis ? Math.round(e.durationInMillis / 60000) : null,
              feedback: e.shortFeedback || null,
            }));
        }
      }

      if (item.respiration?.avgValue != null) d.respirationAvg = round1(item.respiration.avgValue);
      if (item.respiration?.minValue != null) d.respirationMin = round1(item.respiration.minValue);
      if (item.respiration?.maxValue != null) d.respirationMax = round1(item.respiration.maxValue);

      if (item.pulseOx) {
        const avgOx = item.pulseOx.avgValue ?? item.pulseOx.averageSpo2;
        const minOx = item.pulseOx.minValue ?? item.pulseOx.lowestSpo2;
        if (avgOx != null) d.spo2Avg = Math.round(avgOx);
        if (minOx != null) d.spo2Min = Math.round(minOx);
      }
    }

    // Sleep summaries
    const sleepList = Array.isArray(res.sleeps) ? res.sleeps : [];
    for (const sl of sleepList) {
      const d = ensureDay(daysMap, sl.calendarDate);
      if (!d) continue;

      if (sl.sleepTimeSeconds != null && sl.sleepTimeSeconds > 0) {
        d.sleep = round2(sl.sleepTimeSeconds / 3600);
      }
      if (sl.napTimeSeconds != null && sl.napTimeSeconds > 0) {
        d.napMin = Math.round(sl.napTimeSeconds / 60);
      }
      if (sl.deepSleepSeconds != null) d.sleepDeep = Math.round(sl.deepSleepSeconds / 60);
      if (sl.remSleepSeconds != null) d.sleepRem = Math.round(sl.remSleepSeconds / 60);
      if (sl.lightSleepSeconds != null) d.sleepLight = Math.round(sl.lightSleepSeconds / 60);
      if (sl.awakeSleepSeconds != null) d.sleepAwake = Math.round(sl.awakeSleepSeconds / 60);
      if (sl.sleepScores?.overall?.value != null) {
        d.score = Math.round(sl.sleepScores.overall.value);
      }
      if (sl.sleepScores?.overall?.qualifierKey) {
        d.sleepQualifier = sl.sleepScores.overall.qualifierKey;
      }
      if (sl.sleepNeed?.actual != null) d.sleepNeedMin = Math.round(sl.sleepNeed.actual);
      if (sl.nextSleepNeed?.actual != null) d.nextSleepNeedMin = Math.round(sl.nextSleepNeed.actual);
      if (sl.avgHeartRate != null) d.sleepAvgHR = Math.round(sl.avgHeartRate);
      if (sl.avgSleepStress != null) d.sleepStress = Math.round(sl.avgSleepStress);
      if (sl.awakeCount != null) d.awakeCount = Math.round(sl.awakeCount);
      if (sl.averageSpO2Value != null && d.spo2Avg == null) d.spo2Avg = Math.round(sl.averageSpO2Value);
      if (sl.lowestSpO2Value != null && d.spo2Min == null) d.spo2Min = Math.round(sl.lowestSpO2Value);
      if (sl.averageRespirationValue != null && d.respirationAvg == null) {
        d.respirationAvg = round1(sl.averageRespirationValue);
      }
      if (sl.sleepStartTimestampLocal != null) d.sleepStartLocal = sl.sleepStartTimestampLocal;
      if (sl.sleepEndTimestampLocal != null) d.sleepEndLocal = sl.sleepEndTimestampLocal;
    }

    // HRV summaries
    const hrvList = Array.isArray(res.hrv?.hrvSummaries) ? res.hrv.hrvSummaries : [];
    for (const h of hrvList) {
      const d = ensureDay(daysMap, h.calendarDate);
      if (!d) continue;
      if (h.lastNightAvg != null) d.hrv = Math.round(h.lastNightAvg);
      if (h.weeklyAvg != null) d.hrvWeeklyAvg = Math.round(h.weeklyAvg);
      if (h.lastNight5MinHigh != null) d.hrv5MinHigh = Math.round(h.lastNight5MinHigh);
      if (h.status) d.hrvStatus = h.status;
      if (h.baseline) {
        d.hrvBaseline = {
          lowUpper: h.baseline.lowUpper ?? null,
          balancedLow: h.baseline.balancedLow ?? null,
          balancedUpper: h.baseline.balancedUpper ?? null,
        };
      }
    }

    // Body Battery reports (extracts wake value, charged, drained, min, max)
    const bbList = Array.isArray(res.bb) ? res.bb : [];
    for (const b of bbList) {
      const d = ensureDay(daysMap, b.date);
      if (!d) continue;
      if (b.charged != null && d.bodyBatteryCharged == null) d.bodyBatteryCharged = Math.round(b.charged);
      if (b.drained != null && d.bodyBatteryDrained == null) d.bodyBatteryDrained = Math.round(b.drained);
      const vals = Array.isArray(b.bodyBatteryValuesArray)
        ? b.bodyBatteryValuesArray.filter((pair) => Array.isArray(pair) && pair[1] != null)
        : [];
      if (vals.length > 0) {
        const levels = vals.map((p) => p[1]);
        const maxVal = Math.max(...levels);
        const minVal = Math.min(...levels);
        if (d.bodyBattery == null) d.bodyBattery = maxVal;
        if (d.bodyBatteryMin == null) d.bodyBatteryMin = minVal;
        if (d.bodyBatteryLatest == null) d.bodyBatteryLatest = levels[levels.length - 1];
        if (d.bodyBatteryWake == null) {
          const morningCutoff = vals[0][0] + 12 * 3600 * 1000;
          const morningVals = vals.filter((p) => p[0] <= morningCutoff).map((p) => p[1]);
          if (morningVals.length > 0) d.bodyBatteryWake = Math.max(...morningVals);
        }

        // Build compact intraday timeline (~1 point per hour, local UTC-6) preserving min/max/latest
        const byHour = new Map();
        for (const [ts, val] of vals) {
          const localMs = ts - 6 * 3600 * 1000;
          const localDate = new Date(localMs);
          const hr = localDate.getUTCHours();
          const min = localDate.getUTCMinutes();
          const hLabel = `${String(hr).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
          const prev = byHour.get(hr);
          // Keep the last reading of each hour (or peak if morning)
          if (!prev || ts > prev.ts) {
            byHour.set(hr, { h: `${String(hr).padStart(2, "0")}h`, time: hLabel, v: Math.round(val), ts });
          }
        }
        const timeline = [...byHour.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([, item]) => ({ h: item.h, time: item.time, v: item.v }));
        if (timeline.length >= 2) {
          d.bodyBatteryTimeline = timeline;
        }
      }
    }

    // Hydration
    const hydList = Array.isArray(res.hydration) ? res.hydration : [];
    for (const hy of hydList) {
      const d = ensureDay(daysMap, hy.calendarDate);
      if (!d) continue;
      if (hy.valueInML != null) d.hydrationMl = Math.round(hy.valueInML);
      if (hy.goalInML != null) d.hydrationGoalMl = Math.round(hy.goalInML);
    }

    // Max Metrics (VO2 Max)
    const maxList = Array.isArray(res.maxMet) ? res.maxMet : [];
    for (const mm of maxList) {
      const g = mm?.generic;
      if (!g?.calendarDate) continue;
      const vo2 = g.vo2MaxPreciseValue ?? g.vo2MaxValue;
      if (vo2 != null) {
        const d = ensureDay(daysMap, g.calendarDate);
        if (d) d.vo2Max = round1(vo2);
        if (!latestVo2Max || g.calendarDate >= latestVo2Max.date) {
          latestVo2Max = { date: g.calendarDate, value: round1(vo2) };
        }
      }
    }

    // Weight & Body Composition
    const weightSummaries = Array.isArray(res.weights?.dailyWeightSummaries)
      ? res.weights.dailyWeightSummaries
      : [];
    for (const ws of weightSummaries) {
      const date = ws.summaryDate;
      const lm = ws.latestWeight || ws.allWeightMetrics?.[0];
      if (!date || !lm?.weight) continue;
      const kg = round1(lm.weight / 1000);
      bioMap[date] = {
        date,
        garminWeightId: lm.samplePk || date,
        weight: kg,
        imc: lm.bmi != null ? round1(lm.bmi) : null,
        fat: lm.bodyFat != null ? round1(lm.bodyFat) : null,
        muscle: lm.muscleMass != null ? round1(lm.muscleMass / 1000) : null,
        water: lm.bodyWater != null ? round1(lm.bodyWater) : null,
        visceral: lm.visceralFat != null ? Math.round(lm.visceralFat) : null,
        source: "garmin",
      };
    }
  }

  // 2. Overlay exact recent single-day summary fields (bodyBatteryAtWakeTime, 7d RHR, SpO2)
  for (const s of recentSingles) {
    if (!s?.calendarDate) continue;
    const d = ensureDay(daysMap, s.calendarDate);
    if (!d) continue;
    if (s.bodyBatteryAtWakeTime != null) d.bodyBatteryWake = Math.round(s.bodyBatteryAtWakeTime);
    if (s.bodyBatteryDuringSleep != null) d.bodyBatterySleepImpact = Math.round(s.bodyBatteryDuringSleep);
    if (s.lastSevenDaysAvgRestingHeartRate != null) d.rhr7dAvg = Math.round(s.lastSevenDaysAvgRestingHeartRate);
    if (s.averageSpo2 != null) d.spo2Avg = Math.round(s.averageSpo2);
    if (s.lowestSpo2 != null) d.spo2Min = Math.round(s.lowestSpo2);
    if (s.avgWakingRespirationValue != null) d.respirationAvg = round1(s.avgWakingRespirationValue);
    if (s.dailyStepGoal != null) d.stepGoal = Math.round(s.dailyStepGoal);
  }

  // Pick up latest VO2 Max from 45-day lookback even on short syncs
  if (Array.isArray(vo2RecentRaw)) {
    for (const mm of vo2RecentRaw) {
      const g = mm?.generic;
      const vo2 = g?.vo2MaxPreciseValue ?? g?.vo2MaxValue;
      if (g?.calendarDate && vo2 != null) {
        if (!latestVo2Max || g.calendarDate >= latestVo2Max.date) {
          latestVo2Max = { date: g.calendarDate, value: round1(vo2) };
        }
      }
    }
  }

  // Pick up historical Garmin weight entries (up to 1 year) so weight always appears even on 14-day syncs
  const yearWeights = Array.isArray(weightYearRaw?.dailyWeightSummaries)
    ? weightYearRaw.dailyWeightSummaries
    : [];
  for (const ws of yearWeights) {
    const date = ws.summaryDate;
    const lm = ws.latestWeight || ws.allWeightMetrics?.[0];
    if (!date || !lm?.weight || bioMap[date]) continue;
    bioMap[date] = {
      date,
      garminWeightId: lm.samplePk || date,
      weight: round1(lm.weight / 1000),
      imc: lm.bmi != null ? round1(lm.bmi) : null,
      fat: lm.bodyFat != null ? round1(lm.bodyFat) : null,
      muscle: lm.muscleMass != null ? round1(lm.muscleMass / 1000) : null,
      water: lm.bodyWater != null ? round1(lm.bodyWater) : null,
      visceral: lm.visceralFat != null ? Math.round(lm.visceralFat) : null,
      source: "garmin",
    };
  }

  // 3. Filter out empty placeholder days & compute personalized Recovery score
  const sortedDays = Object.values(daysMap)
    .filter((d) => Object.keys(d).length > 1)
    .sort((a, b) => a.date.localeCompare(b.date));
  const hrvValues = sortedDays.map((d) => d.hrv).filter((v) => v != null && v > 0);
  const rhrValues = sortedDays.map((d) => d.rhr).filter((v) => v != null && v > 0);
  const avgHrv = hrvValues.length ? hrvValues.reduce((a, b) => a + b, 0) / hrvValues.length : null;
  const avgRhr = rhrValues.length ? rhrValues.reduce((a, b) => a + b, 0) / rhrValues.length : null;

  for (const d of sortedDays) {
    const rec = computePersonalizedRecovery(d, avgHrv, avgRhr);
    if (rec != null) d.recovery = rec;
    d.garminSyncedAt = new Date().toISOString();
  }

  // 4. Normalize Activities (all sports + extracted running activities)
  const actList = Array.isArray(activitiesRaw) ? activitiesRaw : [];
  const activities = actList.map((a) => {
    const date = (a.startTimeLocal || a.startTimeGMT || "").slice(0, 10);
    const km = a.distance ? round2(a.distance / 1000) : 0;
    const durationSec = Math.round(a.duration || a.elapsedDuration || 0);
    const typeKey = a.activityType?.typeKey || "other";
    return {
      garminActivityId: a.activityId,
      date,
      startTimeLocal: a.startTimeLocal || "",
      name: a.activityName || typeKey,
      typeKey,
      km,
      durationSec,
      time: secToHMS(durationSec),
      pace: km > 0.1 ? calcPaceStr(km, durationSec) : "--:--",
      calories: a.calories != null ? Math.round(a.calories) : null,
      avgHR: a.averageHR != null ? Math.round(a.averageHR) : null,
      maxHR: a.maxHR != null ? Math.round(a.maxHR) : null,
      cadence: a.averageRunningCadenceInStepsPerMinute != null
        ? Math.round(a.averageRunningCadenceInStepsPerMinute)
        : null,
      elevationGain: a.elevationGain != null ? Math.round(a.elevationGain) : null,
      aerobicTE: a.aerobicTrainingEffect != null ? round1(a.aerobicTrainingEffect) : null,
      anaerobicTE: a.anaerobicTrainingEffect != null ? round1(a.anaerobicTrainingEffect) : null,
      trainingLoad: a.activityTrainingLoad != null ? Math.round(a.activityTrainingLoad) : null,
      trainingEffectLabel: a.trainingEffectLabel || null,
      aerobicTEMsg: a.aerobicTrainingEffectMessage || null,
      waterEstimated: a.waterEstimated != null ? Math.round(a.waterEstimated) : null,
      avgStrideLength: a.avgStrideLength != null ? round1(a.avgStrideLength) : null,
      locationName: a.locationName || null,
      isPR: Boolean(a.pr || a.isPR),
      diffBodyBattery: a.differenceBodyBattery != null ? Math.round(a.differenceBodyBattery) : null,
      intensityMod: a.moderateIntensityMinutes != null ? Math.round(a.moderateIntensityMinutes) : null,
      intensityVig: a.vigorousIntensityMinutes != null ? Math.round(a.vigorousIntensityMinutes) : null,
      hrZones: [
        Math.round(a.hrTimeInZone_1 || 0),
        Math.round(a.hrTimeInZone_2 || 0),
        Math.round(a.hrTimeInZone_3 || 0),
        Math.round(a.hrTimeInZone_4 || 0),
        Math.round(a.hrTimeInZone_5 || 0),
      ],
    };
  });

  const isRunType = (tk) =>
    ["running", "treadmill_running", "trail_running", "track_running", "street_running", "virtual_run"].includes(
      String(tk || "").toLowerCase()
    );

  const runs = activities
    .filter((a) => isRunType(a.typeKey) && a.km > 0)
    .map((a) => ({
      garminActivityId: a.garminActivityId,
      date: a.date,
      km: a.km,
      time: a.time,
      pace: a.pace,
      lpm: a.avgHR ?? "",
      ppm: a.cadence ?? "",
      shoe: "",
      name: a.name,
      calories: a.calories,
      trainingLoad: a.trainingLoad,
      aerobicTE: a.aerobicTE,
      elevationGain: a.elevationGain,
      source: "garmin",
    }));

  const biometrics = Object.values(bioMap).sort((a, b) => a.date.localeCompare(b.date));

  return {
    ok: true,
    syncedAt: new Date().toISOString(),
    range: { from: fromStr, to: toStr },
    days: sortedDays,
    activities,
    runs,
    biometrics,
    summary: {
      daysCount: sortedDays.length,
      activitiesCount: activities.length,
      runsCount: runs.length,
      biometricsCount: biometrics.length,
      latestVo2Max,
    },
  };
}

function getHondurasYYYYMMDD() {
  // Honduras is UTC-6 year-round (no DST)
  const d = new Date(Date.now() - 6 * 3600 * 1000);
  return d.toISOString().split("T")[0];
}

export default {
  async scheduled(controller, env, ctx) {
    if (!env.GARMIN_API_KEY) {
      console.error(JSON.stringify({ message: "scheduled sync skipped: missing GARMIN_API_KEY" }));
      return;
    }

    const work = (async () => {
      try {
        const toStr = getHondurasYYYYMMDD();
        const fromStr = addDays(toStr, -13);
        console.log(
          JSON.stringify({
            message: "scheduled garmin sync started",
            cron: controller.cron,
            from: fromStr,
            to: toStr,
          })
        );
        const payload = await syncGarminData(env.GARMIN_API_KEY, fromStr, toStr, 40);
        payload.source = "cron";
        if (env.ARISTEIA_KV) {
          await env.ARISTEIA_KV.put("garmin:latest", JSON.stringify(payload));
        }
        console.log(
          JSON.stringify({
            message: "scheduled garmin sync completed",
            summary: payload.summary,
          })
        );
      } catch (err) {
        console.error(
          JSON.stringify({
            message: "scheduled garmin sync failed",
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    })();

    ctx.waitUntil(work);
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      let lastCronSyncAt = null;
      let hasCloudBackup = false;
      if (env.ARISTEIA_KV) {
        try {
          const [cached, backupMeta] = await Promise.all([
            env.ARISTEIA_KV.get("garmin:latest", "json"),
            env.ARISTEIA_KV.get("user:backup:meta", "json"),
          ]);
          lastCronSyncAt = cached?.syncedAt || null;
          hasCloudBackup = Boolean(backupMeta?.updatedAt);
        } catch {
          // ignore KV read issues on health check
        }
      }
      return jsonResponse({
        ok: true,
        service: "aristeia-os",
        garminConfigured: Boolean(env.GARMIN_API_KEY),
        kvConfigured: Boolean(env.ARISTEIA_KV),
        cronSchedule: "0 */2 * * *",
        lastCronSyncAt,
        hasCloudBackup,
        timestamp: new Date().toISOString(),
      });
    }

    if (url.pathname === "/api/garmin/cached") {
      if (env.ARISTEIA_KV) {
        const cached = await env.ARISTEIA_KV.get("garmin:latest", "json");
        if (cached?.ok) {
          return jsonResponse({ ...cached, fromCache: true }, 200);
        }
      }
      // Fallback to live 14-day sync if KV cache is empty
      if (!env.GARMIN_API_KEY) {
        return jsonResponse({ ok: false, error: "Falta configurar GARMIN_API_KEY." }, 500);
      }
      try {
        const toStr = getHondurasYYYYMMDD();
        const fromStr = addDays(toStr, -13);
        const payload = await syncGarminData(env.GARMIN_API_KEY, fromStr, toStr, 40);
        if (env.ARISTEIA_KV) {
          ctx.waitUntil(env.ARISTEIA_KV.put("garmin:latest", JSON.stringify(payload)));
        }
        return jsonResponse({ ...payload, fromCache: false }, 200);
      } catch (err) {
        return jsonResponse(
          { ok: false, error: err instanceof Error ? err.message : "Error sincronizando Garmin" },
          502
        );
      }
    }

    if (url.pathname === "/api/garmin/sync") {
      if (!env.GARMIN_API_KEY) {
        return jsonResponse(
          {
            ok: false,
            error: "Falta configurar el secreto GARMIN_API_KEY en Cloudflare Workers.",
          },
          500
        );
      }

      try {
        const toParam = url.searchParams.get("to");
        const fromParam = url.searchParams.get("from");
        const daysParam = Math.min(90, Math.max(1, Number(url.searchParams.get("days")) || 14));
        const activitiesLimit = Math.min(100, Math.max(5, Number(url.searchParams.get("activitiesLimit")) || 40));

        const dateRe = /^\d{4}-\d{2}-\d{2}$/;
        const toStr = toParam && dateRe.test(toParam) ? toParam : getHondurasYYYYMMDD();
        const fromStr =
          fromParam && dateRe.test(fromParam)
            ? fromParam
            : addDays(toStr, -(daysParam - 1));

        console.log(
          JSON.stringify({
            message: "garmin sync started",
            from: fromStr,
            to: toStr,
            activitiesLimit,
          })
        );

        const payload = await syncGarminData(
          env.GARMIN_API_KEY,
          fromStr,
          toStr,
          activitiesLimit
        );

        if (env.ARISTEIA_KV && daysParam <= 30) {
          ctx.waitUntil(env.ARISTEIA_KV.put("garmin:latest", JSON.stringify(payload)));
        }

        console.log(
          JSON.stringify({
            message: "garmin sync completed",
            summary: payload.summary,
          })
        );

        return jsonResponse(payload, 200);
      } catch (err) {
        console.error(
          JSON.stringify({
            message: "garmin sync failed",
            error: err instanceof Error ? err.message : String(err),
          })
        );
        return jsonResponse(
          {
            ok: false,
            error: err instanceof Error ? err.message : "Error desconocido sincronizando Garmin",
          },
          502
        );
      }
    }

    if (url.pathname === "/api/backup") {
      if (!env.ARISTEIA_KV) {
        return jsonResponse({ ok: false, error: "Almacenamiento en la nube no configurado." }, 500);
      }
      if (request.method === "GET") {
        const raw = await env.ARISTEIA_KV.get("user:backup:data", "json");
        if (!raw) {
          return jsonResponse({ ok: false, error: "Aún no hay ningún respaldo guardado en la nube." }, 404);
        }
        return jsonResponse({ ok: true, backup: raw }, 200);
      }
      if (request.method === "PUT" || request.method === "POST") {
        try {
          const body = await request.json();
          if (!body || typeof body !== "object") {
            return jsonResponse({ ok: false, error: "Payload inválido" }, 400);
          }
          const updatedAt = new Date().toISOString();
          const saved = { ...body, cloudSavedAt: updatedAt };
          await Promise.all([
            env.ARISTEIA_KV.put("user:backup:data", JSON.stringify(saved)),
            env.ARISTEIA_KV.put(
              "user:backup:meta",
              JSON.stringify({
                updatedAt,
                healthDays: Array.isArray(body.healthLog) ? body.healthLog.length : 0,
                foodEntries: Array.isArray(body.foodLog) ? body.foodLog.length : 0,
                hevySets: Array.isArray(body.hevySets) ? body.hevySets.length : 0,
                biosCount: Array.isArray(body.biometrics) ? body.biometrics.length : 0,
              })
            ),
          ]);
          return jsonResponse({ ok: true, updatedAt }, 200);
        } catch (err) {
          return jsonResponse(
            { ok: false, error: err instanceof Error ? err.message : "Error guardando respaldo" },
            400
          );
        }
      }
      return jsonResponse({ ok: false, error: "Method Not Allowed" }, 405);
    }

    // Serve Vite SPA static assets
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
};
