import { useState, useMemo } from "react";
import { Check, AlertTriangle, Dumbbell, Scale, Target, Sparkles, Ruler, ChevronDown, ChevronUp } from "lucide-react";
import {
  PLAN_HABITS,
  RECOMP_WEEKLY_SPLIT,
  buildPlanWeeks,
  getPlanWeekInfo,
  getEffectiveDayGoals,
  countWeeklyBicepsSets,
  computeWeightTrendRule,
  evaluatePlanAlerts,
} from "./planEngine.js";

const nf = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("en-US"));
const fmtHM = (h) => {
  if (!h || isNaN(h) || h <= 0) return "—";
  const tot = Math.round(h * 60);
  const hh = Math.floor(tot / 60), mm = tot % 60;
  return mm === 0 ? `${hh}h` : `${hh}h ${String(mm).padStart(2, "0")}m`;
};

function fmtShortRange(s, e) {
  const f = (d) => new Date(d + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  return `${f(s)} – ${f(e)}`;
}

function Card({ T, title, icon, right, children, style }) {
  return (
    <div style={{
      background: T.card, border: `1px solid ${T.border}`, borderRadius: 18,
      padding: 20, color: T.text, fontFamily: T.font, ...style,
    }}>
      {(title || right) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: T.muted }}>
            {icon}
            <span>{title}</span>
          </div>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

export default function PlanRecompTab({
  planConfig,
  setPlanConfig,
  planLogs = {},
  setPlanLogs,
  planMeasurements = [],
  setPlanMeasurements,
  planWeekNotes = {},
  setPlanWeekNotes,
  activeDate,
  today,
  activeDayData,
  allDayData = [],
  bios = [],
  hevySets = [],
  strLog = [],
  fallbackGoals,
  onApplyRecompSplit,
  onOpenBriefing,
  showToast,
  T,
}) {
  const [showRules, setShowRules] = useState(false);
  const [mForm, setMForm] = useState({ date: activeDate, waistIn: "", armIn: "", thighIn: "", photoDone: false, note: "" });
  const [editingNoteWk, setEditingNoteWk] = useState(null);
  const [noteDraft, setNoteDraft] = useState("");

  const weekInfo = useMemo(() => getPlanWeekInfo(activeDate, planConfig), [activeDate, planConfig]);
  const dayGoals = useMemo(() => getEffectiveDayGoals(activeDate, fallbackGoals, planConfig), [activeDate, fallbackGoals, planConfig]);
  const planWeeks = useMemo(() => buildPlanWeeks(planConfig), [planConfig]);

  const activeWeekDays = useMemo(
    () => allDayData.filter((d) => d.date >= weekInfo.weekStart && d.date <= weekInfo.weekEnd),
    [allDayData, weekInfo.weekStart, weekInfo.weekEnd]
  );

  const bicepsInfo = useMemo(
    () => countWeeklyBicepsSets(hevySets, strLog, weekInfo.weekStart, weekInfo.weekEnd),
    [hevySets, strLog, weekInfo.weekStart, weekInfo.weekEnd]
  );

  const weightRule = useMemo(
    () => computeWeightTrendRule(bios, activeDate),
    [bios, activeDate]
  );

  const guardrailsEval = useMemo(
    () => evaluatePlanAlerts({
      day: activeDayData,
      weekDays: activeWeekDays,
      today,
      dayGoals,
      bicepsInfo,
      weekInfo,
      planConfig,
    }),
    [activeDayData, activeWeekDays, today, dayGoals, bicepsInfo, weekInfo, planConfig]
  );

  const dayLog = planLogs[activeDate] || { habits: {}, energy: null, hunger: null, mood: null, pain: null, note: "" };
  const habitsDoneCount = PLAN_HABITS.filter((h) => Boolean(dayLog.habits?.[h.id])).length;

  const toggleHabit = (habitId) => {
    setPlanLogs((prev) => {
      const cur = prev[activeDate] || { habits: {} };
      return {
        ...prev,
        [activeDate]: {
          ...cur,
          habits: { ...(cur.habits || {}), [habitId]: !cur.habits?.[habitId] },
        },
      };
    });
  };

  const setCheckInField = (field, value) => {
    setPlanLogs((prev) => {
      const cur = prev[activeDate] || { habits: {} };
      return {
        ...prev,
        [activeDate]: { ...cur, [field]: value },
      };
    });
  };

  const handleSaveMeasurement = (e) => {
    e.preventDefault();
    const w = parseFloat(mForm.waistIn) || null;
    const a = parseFloat(mForm.armIn) || null;
    const th = parseFloat(mForm.thighIn) || null;
    if (!w && !a && !th && !mForm.photoDone) return;
    const dt = mForm.date || activeDate;
    setPlanMeasurements((prev) => {
      const next = {
        id: Date.now() + Math.random(),
        date: dt,
        waistIn: w,
        armIn: a,
        thighIn: th,
        photoDone: Boolean(mForm.photoDone),
        note: (mForm.note || "").trim(),
      };
      const idx = prev.findIndex((x) => x.date === dt);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...next, id: copy[idx].id };
        return copy.sort((x, y) => y.date.localeCompare(x.date));
      }
      return [next, ...prev].sort((x, y) => y.date.localeCompare(x.date));
    });
    setMForm({ date: activeDate, waistIn: "", armIn: "", thighIn: "", photoDone: false, note: "" });
    if (showToast) showToast(`📏 Medidas guardadas (${dt})`);
  };

  // Precompute real metrics for each of the 12 weeks
  const weeksWithStats = useMemo(() => {
    return planWeeks.map((pw) => {
      const wDays = allDayData.filter((d) => d.date >= pw.weekStart && d.date <= pw.weekEnd);
      const closed = wDays.filter((d) => d.date < today);
      const foodDays = closed.filter((d) => d.calIn > 0);
      const calOutDays = closed.filter((d) => d.calOut > 0);
      const sleepDays = wDays.filter((d) => d.sleep > 0);
      const stepDays = closed.filter((d) => d.steps > 0);
      const wBios = bios.filter((b) => b.weight > 0 && b.date >= pw.weekStart && b.date <= pw.weekEnd);
      const biceps = countWeeklyBicepsSets(hevySets, strLog, pw.weekStart, pw.weekEnd);

      const avgWeight = wBios.length ? wBios.reduce((s, b) => s + b.weight, 0) / wBios.length : null;
      const avgCalIn = foodDays.length ? foodDays.reduce((s, d) => s + d.calIn, 0) / foodDays.length : null;
      const avgCalOut = calOutDays.length ? calOutDays.reduce((s, d) => s + d.calOut, 0) / calOutDays.length : null;
      const avgProt = foodDays.length ? foodDays.reduce((s, d) => s + (d.p || 0), 0) / foodDays.length : null;
      const avgSleep = sleepDays.length ? sleepDays.reduce((s, d) => s + d.sleep, 0) / sleepDays.length : null;
      const avgSteps = stepDays.length ? stepDays.reduce((s, d) => s + d.steps, 0) / stepDays.length : null;
      const reliable = closed.length === 0 ? true : foodDays.length >= Math.min(closed.length, 5);

      return {
        ...pw,
        avgWeight,
        avgCalIn,
        avgBal: avgCalIn != null && avgCalOut != null ? avgCalIn - avgCalOut : null,
        avgProt,
        avgSleep,
        avgSteps,
        bicepsTotal: biceps.total,
        foodDaysCount: foodDays.length,
        closedDaysCount: closed.length,
        reliable,
      };
    });
  }, [planWeeks, allDayData, bios, hevySets, strLog, today]);

  const toneColor = (tone) => (tone === "ok" ? T.green : tone === "mid" ? T.orange : tone === "bad" ? T.red : T.blue);
  const bMin = planConfig?.guardrails?.bicepsMinSets || 12;
  const bMax = planConfig?.guardrails?.bicepsMaxSets || 14;
  const bicepsCol = bicepsInfo.total > bMax ? T.orange : bicepsInfo.total >= bMin ? T.green : T.blue;

  const inpStyle = {
    background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 8,
    padding: "8px 10px", color: T.text, fontSize: 13, fontFamily: T.font, width: "100%", boxSizing: "border-box", outline: "none",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* 1. HERO BANNER DEL PLAN */}
      <Card
        T={T}
        icon={<Target size={16} color={T.accent} />}
        title={planConfig.name}
        right={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => setPlanConfig((p) => ({ ...p, autoDayGoals: !p.autoDayGoals }))}
              style={{
                background: planConfig.autoDayGoals ? T.accentDim : T.card2,
                color: planConfig.autoDayGoals ? T.accent : T.muted,
                border: `1px solid ${planConfig.autoDayGoals ? T.accent : T.border}`,
                borderRadius: 10, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: T.font,
              }}
            >
              {planConfig.autoDayGoals ? "✓ Metas auto Gym/Descanso: ON" : "Metas auto Gym/Descanso: OFF"}
            </button>
            {onApplyRecompSplit && (
              <button
                type="button"
                onClick={onApplyRecompSplit}
                style={{
                  background: T.card2, color: T.text, border: `1px solid ${T.border}`,
                  borderRadius: 10, padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: T.font,
                }}
              >
                Aplicar rutina Lun–Vie
              </button>
            )}
            {onOpenBriefing && (
              <button
                type="button"
                onClick={onOpenBriefing}
                style={{
                  background: T.btn, color: T.btnt, border: "none",
                  borderRadius: 10, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: T.font,
                }}
              >
                📋 Briefing IA
              </button>
            )}
          </div>
        }
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 24, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                {weekInfo.weekNum > 0 ? `Semana ${weekInfo.weekNum} de ${weekInfo.totalWeeks}` : weekInfo.blockName}
              </span>
              {weekInfo.blockNum > 0 && (
                <span style={{
                  fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 999,
                  background: T.accentDim, color: T.accent, border: `1px solid ${T.accent}55`,
                }}>
                  Bloque {weekInfo.blockNum} · {weekInfo.blockName}
                </span>
              )}
              {weekInfo.isDeload && (
                <span style={{
                  fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 999,
                  background: `${T.orange}22`, color: T.orange, border: `1px solid ${T.orange}66`,
                }}>
                  ⚡ Semana de Descarga
                </span>
              )}
              {weekInfo.isPhotoWeek && (
                <span style={{
                  fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 999,
                  background: `${T.blue}22`, color: T.blue, border: `1px solid ${T.blue}66`,
                }}>
                  📸 Foto de progreso
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: T.muted, marginTop: 6 }}>
              Ciclo: 21 dic 2026 – 14 mar 2027 (arranque 16 dic) · Hoy ({activeDate}):{" "}
              <b style={{ color: T.text }}>{dayGoals.dayTypeLabel}</b> →{" "}
              <b style={{ color: T.accent }}>{nf(dayGoals.cal)} kcal</b> · {dayGoals.p}P / {dayGoals.c}C / {dayGoals.g}G
            </div>
          </div>

          <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: T.accent, lineHeight: 1 }}>{weekInfo.progressPct}%</div>
            <div style={{ fontSize: 11, color: T.muted, marginTop: 3 }}>avance del ciclo</div>
          </div>
        </div>

        {/* 12-week visual progress bar */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 6 }}>
          {planWeeks.map((pw) => {
            const isCurrent = weekInfo.weekNum === pw.weekNum;
            const isPast = pw.weekEnd < today;
            const bg = isCurrent
              ? T.accent
              : isPast
              ? `${T.accent}55`
              : pw.isDeload
              ? `${T.orange}25`
              : T.card2;
            const col = isCurrent ? T.btnt : pw.isDeload ? T.orange : isPast ? T.text : T.muted;
            return (
              <div
                key={pw.weekNum}
                title={`Sem ${pw.weekNum} · B${pw.blockNum} ${pw.blockName} (${fmtShortRange(pw.weekStart, pw.weekEnd)})${pw.isDeload ? " · DESCARGA" : ""}`}
                style={{
                  background: bg,
                  color: col,
                  border: `1px solid ${isCurrent ? T.accent : pw.isDeload ? `${T.orange}66` : T.border}`,
                  borderRadius: 8,
                  padding: "7px 4px",
                  textAlign: "center",
                  fontSize: 11,
                  fontWeight: 700,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                <div>S{pw.weekNum}</div>
                <div style={{ fontSize: 9, opacity: 0.85, marginTop: 1 }}>
                  {pw.isDeload ? "DESC" : `B${pw.blockNum}`}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 2. SEMÁFORO 3 SEMANAS + GUARDRAILS + BÍCEPS */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        <Card T={T} icon={<Scale size={15} color={toneColor(weightRule.tone)} />} title="Regla de ajuste (tendencia 3 sem)">
          <div style={{ fontSize: 15, fontWeight: 700, color: toneColor(weightRule.tone), marginBottom: 6 }}>
            {weightRule.headline}
          </div>
          <div style={{ fontSize: 13, color: T.text, lineHeight: 1.55, marginBottom: 12 }}>
            {weightRule.action}
          </div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", paddingTop: 10, borderTop: `1px solid ${T.border}`, fontSize: 12, color: T.muted, fontVariantNumeric: "tabular-nums" }}>
            <span>Último: <b style={{ color: T.text }}>{weightRule.latestWeight != null ? `${weightRule.latestWeight.toFixed(1)} kg` : "—"}</b></span>
            <span>Media 7d: <b style={{ color: T.accent }}>{weightRule.rolling7d != null ? `${weightRule.rolling7d.toFixed(1)} kg` : "—"}</b></span>
            {weightRule.rateKgPerWeek != null && (
              <span>Ritmo: <b style={{ color: toneColor(weightRule.tone) }}>{weightRule.rateKgPerWeek > 0 ? "+" : ""}{weightRule.rateKgPerWeek.toFixed(2)} kg/sem</b></span>
            )}
          </div>
        </Card>

        <Card T={T} icon={<AlertTriangle size={15} color={guardrailsEval.alerts.length ? T.orange : T.green} />} title="Alertas y Guardrails del plan">
          {guardrailsEval.alerts.length === 0 ? (
            <div style={{ fontSize: 13, color: T.green, fontWeight: 600, lineHeight: 1.5 }}>
              ✓ Todo dentro de los guardrails del plan hoy y esta semana (sueño ≥6h30m, proteína, calorías y registros al día).
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {guardrailsEval.alerts.map((al) => (
                <div key={al.id} style={{
                  padding: "9px 12px", borderRadius: 10, background: T.card2,
                  borderLeft: `3px solid ${toneColor(al.tone)}`, borderTop: `1px solid ${T.border}`, borderRight: `1px solid ${T.border}`, borderBottom: `1px solid ${T.border}`,
                }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: toneColor(al.tone) }}>{al.title}</div>
                  <div style={{ fontSize: 12, color: T.muted, marginTop: 3, lineHeight: 1.45 }}>{al.detail}</div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card T={T} icon={<Dumbbell size={15} color={bicepsCol} />} title={`Series directas de bíceps (Sem ${weekInfo.weekNum || "actual"})`}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 8 }}>
            <div>
              <span style={{ fontSize: 32, fontWeight: 700, color: bicepsCol, fontVariantNumeric: "tabular-nums" }}>{bicepsInfo.total}</span>
              <span style={{ fontSize: 13, color: T.muted }}> / {bMin}–{bMax} series</span>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: bicepsCol }}>
              {bicepsInfo.total >= bMin && bicepsInfo.total <= bMax
                ? "✓ En meta"
                : bicepsInfo.total > bMax
                ? "Sobre tope"
                : `Faltan ${bMin - bicepsInfo.total}`}
            </span>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: "rgba(128,140,170,0.22)", overflow: "hidden", marginBottom: 12 }}>
            <div style={{ height: "100%", width: `${Math.min(100, (bicepsInfo.total / bMax) * 100)}%`, background: bicepsCol, borderRadius: 4, transition: "width 0.35s ease" }} />
          </div>
          {bicepsInfo.exercises.length > 0 ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {bicepsInfo.exercises.map((ex) => (
                <span key={ex.name} style={{ fontSize: 11, background: T.card2, border: `1px solid ${T.border}`, borderRadius: 999, padding: "3px 9px", color: T.text }}>
                  {ex.name}: <b>{ex.sets}</b>
                </span>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: T.muted, lineHeight: 1.45 }}>
              Se cuentan automáticamente desde tus entrenos de <b>Hevy</b> (repartidos entre martes y jueves).
            </div>
          )}
        </Card>
      </div>

      {/* 3. CHECKLIST DIARIO DE HÁBITOS + CHECK-IN 1–10 */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        <Card
          T={T}
          icon={<Check size={15} color={T.accent} />}
          title={`Checklist diario · ${activeDate}`}
          right={
            <span style={{ fontSize: 12, fontWeight: 700, color: habitsDoneCount >= 6 ? T.green : T.muted, fontVariantNumeric: "tabular-nums" }}>
              {habitsDoneCount}/{PLAN_HABITS.length} ({Math.round((habitsDoneCount / PLAN_HABITS.length) * 100)}%)
            </span>
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {PLAN_HABITS.map((h) => {
              const done = Boolean(dayLog.habits?.[h.id]);
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => toggleHabit(h.id)}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, textAlign: "left",
                    padding: "9px 12px", borderRadius: 10, cursor: "pointer", fontFamily: T.font,
                    background: done ? T.accentDim : T.card2,
                    border: `1px solid ${done ? T.accent : T.border}`,
                    color: done ? T.text : T.muted, transition: "all 0.15s",
                  }}
                >
                  <span style={{
                    width: 18, height: 18, borderRadius: 5, flexShrink: 0,
                    background: done ? T.accent : "transparent",
                    border: `1.5px solid ${done ? T.accent : T.muted}`,
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    color: T.btnt, fontSize: 12, fontWeight: 800,
                  }}>
                    {done ? "✓" : ""}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: done ? 600 : 500, textDecoration: done ? "line-through" : "none" }}>
                    {h.label}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card T={T} icon={<Sparkles size={15} color={T.blue} />} title={`Check-in diario (1–10) · ${activeDate}`}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {[
              { k: "energy", label: "⚡ Energía", goodHigh: true },
              { k: "hunger", label: "🍽️ Hambre (10 = mucha)", goodHigh: false },
              { k: "mood", label: "🧠 Ánimo", goodHigh: true },
              { k: "pain", label: "🩹 Dolor / molestia (10 = alto)", goodHigh: false },
            ].map((m) => {
              const val = dayLog[m.k];
              return (
                <div key={m.k}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                    <span style={{ color: T.muted, fontWeight: 600 }}>{m.label}</span>
                    <b style={{ color: val ? T.accent : T.muted, fontVariantNumeric: "tabular-nums" }}>{val ? `${val}/10` : "Sin marcar"}</b>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1fr)", gap: 4 }}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                      const active = val === n;
                      const col = m.goodHigh
                        ? n >= 7 ? T.green : n >= 4 ? T.orange : T.red
                        : n <= 3 ? T.green : n <= 6 ? T.orange : T.red;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCheckInField(m.k, active ? null : n)}
                          style={{
                            padding: "6px 0", borderRadius: 6, fontSize: 12, fontWeight: 700,
                            cursor: "pointer", fontFamily: T.font, fontVariantNumeric: "tabular-nums",
                            background: active ? col : T.card2,
                            color: active ? "#06140E" : T.muted,
                            border: `1px solid ${active ? col : T.border}`,
                          }}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div>
              <div style={{ fontSize: 12, color: T.muted, fontWeight: 600, marginBottom: 6 }}>Nota rápida del día</div>
              <input
                type="text"
                placeholder="Ej. Entreno sólido en espalda, buena energía, sin dolor de rodilla..."
                value={dayLog.note || ""}
                onChange={(e) => setCheckInField("note", e.target.value)}
                style={inpStyle}
              />
            </div>
          </div>
        </Card>
      </div>

      {/* 4. MEDIDAS DOMINICALES (PULGADAS) + FOTOS CADA 4 SEM */}
      <Card T={T} icon={<Ruler size={15} color={T.accent} />} title="Medidas dominicales (pulgadas) y fotos cada 4 semanas">
        <form onSubmit={handleSaveMeasurement} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, alignItems: "end", marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 11, color: T.muted, marginBottom: 4 }}>Fecha</div>
            <input type="date" value={mForm.date} onChange={(e) => setMForm((p) => ({ ...p, date: e.target.value }))} style={inpStyle} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: T.muted, marginBottom: 4 }}>Cintura ombligo (in)</div>
            <input type="number" step="0.1" placeholder="Ej. 33.5" value={mForm.waistIn} onChange={(e) => setMForm((p) => ({ ...p, waistIn: e.target.value }))} style={inpStyle} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: T.muted, marginBottom: 4 }}>Brazo flexionado (in)</div>
            <input type="number" step="0.1" placeholder="Ej. 15.2" value={mForm.armIn} onChange={(e) => setMForm((p) => ({ ...p, armIn: e.target.value }))} style={inpStyle} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: T.muted, marginBottom: 4 }}>Muslo (in)</div>
            <input type="number" step="0.1" placeholder="Ej. 23.0" value={mForm.thighIn} onChange={(e) => setMForm((p) => ({ ...p, thighIn: e.target.value }))} style={inpStyle} />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.text, cursor: "pointer", paddingBottom: 8 }}>
            <input type="checkbox" checked={mForm.photoDone} onChange={(e) => setMForm((p) => ({ ...p, photoDone: e.target.checked }))} />
            📸 Foto tomada
          </label>
          <button type="submit" style={{
            background: T.btn, color: T.btnt, border: "none", borderRadius: 8,
            padding: "9px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: T.font,
          }}>
            Guardar medidas
          </button>
        </form>

        {planMeasurements.length > 0 ? (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${T.border}`, background: T.card2 }}>
                  {["Fecha", "Semana", "Cintura (in)", "Brazo (in)", "Muslo (in)", "Foto", ""].map((h) => (
                    <th key={h} style={{ padding: "8px 10px", textAlign: h === "Fecha" || h === "Semana" ? "left" : "right", color: T.muted, fontWeight: 600 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {planMeasurements.map((m) => {
                  const wi = getPlanWeekInfo(m.date, planConfig);
                  return (
                    <tr key={m.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                      <td style={{ padding: "9px 10px", fontWeight: 600 }}>{m.date}</td>
                      <td style={{ padding: "9px 10px", color: T.accent, fontSize: 12 }}>{wi.shortTag || "—"}</td>
                      <td style={{ padding: "9px 10px", textAlign: "right" }}>{m.waistIn ? `${m.waistIn}"` : "—"}</td>
                      <td style={{ padding: "9px 10px", textAlign: "right", color: T.green }}>{m.armIn ? `${m.armIn}"` : "—"}</td>
                      <td style={{ padding: "9px 10px", textAlign: "right" }}>{m.thighIn ? `${m.thighIn}"` : "—"}</td>
                      <td style={{ padding: "9px 10px", textAlign: "right" }}>{m.photoDone ? "📸 Sí" : "—"}</td>
                      <td style={{ padding: "9px 10px", textAlign: "right" }}>
                        <button
                          type="button"
                          onClick={() => setPlanMeasurements((prev) => prev.filter((x) => x.id !== m.id))}
                          style={{ background: "none", border: "none", color: T.red, cursor: "pointer", fontSize: 12, fontWeight: 600 }}
                        >
                          Borrar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: T.muted }}>
            Aún no registraste medidas dominicales. Cargá tu primera lectura el domingo en ayunas para medir progreso real junto al peso.
          </div>
        )}
      </Card>

      {/* 5. TABLA COMPLETA DE LAS 12 SEMANAS (CON NOTAS EDITABLES) */}
      <Card T={T} title="Mapa de las 12 semanas (Bloques 1–3 y descargas)">
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 820, fontVariantNumeric: "tabular-nums" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${T.border}`, background: T.card2 }}>
                {["Sem", "Bloque", "Fechas", "Peso (kg)", "Cal In", "Bal", "Prot", "Sueño", "Pasos", "Bíceps", "Nota semanal"].map((h) => (
                  <th key={h} style={{ padding: "9px 8px", textAlign: ["Sem", "Bloque", "Fechas", "Nota semanal"].includes(h) ? "left" : "right", color: T.muted, fontWeight: 600 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeksWithStats.map((w) => {
                const isCur = weekInfo.weekNum === w.weekNum;
                const note = planWeekNotes[w.weekStart] || "";
                return (
                  <tr key={w.weekNum} style={{ borderBottom: `1px solid ${T.border}`, background: isCur ? T.accentDim : "transparent" }}>
                    <td style={{ padding: "10px 8px", fontWeight: 700, color: isCur ? T.accent : T.text }}>
                      S{w.weekNum} {w.isDeload && <span style={{ color: T.orange, fontSize: 10 }}>⚡DESC</span>}
                    </td>
                    <td style={{ padding: "10px 8px", color: T.muted }}>B{w.blockNum} · {w.blockName}</td>
                    <td style={{ padding: "10px 8px", color: T.muted, whiteSpace: "nowrap" }}>{fmtShortRange(w.weekStart, w.weekEnd)}</td>
                    <td style={{ padding: "10px 8px", textAlign: "right", fontWeight: 600 }}>{w.avgWeight ? `${w.avgWeight.toFixed(1)}` : "—"}</td>
                    <td style={{ padding: "10px 8px", textAlign: "right" }}>{w.avgCalIn ? nf(Math.round(w.avgCalIn)) : "—"}</td>
                    <td style={{ padding: "10px 8px", textAlign: "right", color: w.avgBal == null ? T.muted : w.avgBal < 0 ? T.green : T.red }}>
                      {w.avgBal != null ? `${w.avgBal > 0 ? "+" : ""}${nf(Math.round(w.avgBal))}` : "—"}
                      {!w.reliable && w.closedDaysCount > 0 && (
                        <span title={`Solo ${w.foodDaysCount}/${w.closedDaysCount} días cerrados con comida`} style={{ color: T.orange, marginLeft: 4 }}>⚠</span>
                      )}
                    </td>
                    <td style={{ padding: "10px 8px", textAlign: "right", color: w.avgProt && w.avgProt >= 160 ? T.green : T.text }}>
                      {w.avgProt ? `${Math.round(w.avgProt)}g` : "—"}
                    </td>
                    <td style={{ padding: "10px 8px", textAlign: "right", color: w.avgSleep && w.avgSleep < 6.5 ? T.red : T.text }}>
                      {w.avgSleep ? fmtHM(w.avgSleep) : "—"}
                    </td>
                    <td style={{ padding: "10px 8px", textAlign: "right" }}>{w.avgSteps ? nf(Math.round(w.avgSteps)) : "—"}</td>
                    <td style={{ padding: "10px 8px", textAlign: "right", color: w.bicepsTotal >= bMin ? T.green : T.muted }}>
                      {w.bicepsTotal > 0 ? `${w.bicepsTotal}` : "—"}
                    </td>
                    <td style={{ padding: "10px 8px", minWidth: 160 }}>
                      {editingNoteWk === w.weekStart ? (
                        <div style={{ display: "flex", gap: 4 }}>
                          <input
                            autoFocus
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                setPlanWeekNotes((p) => ({ ...p, [w.weekStart]: noteDraft.trim() }));
                                setEditingNoteWk(null);
                              } else if (e.key === "Escape") {
                                setEditingNoteWk(null);
                              }
                            }}
                            onBlur={() => {
                              setPlanWeekNotes((p) => ({ ...p, [w.weekStart]: noteDraft.trim() }));
                              setEditingNoteWk(null);
                            }}
                            style={{ ...inpStyle, padding: "4px 8px", fontSize: 12 }}
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setEditingNoteWk(w.weekStart); setNoteDraft(note); }}
                          style={{
                            background: "transparent", border: "none", padding: 0, textAlign: "left",
                            color: note ? T.text : T.muted, fontSize: 12, cursor: "pointer", fontFamily: T.font,
                          }}
                        >
                          {note || "+ Agregar nota..."}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 6. REFERENCIA RÁPIDA DEL PLAN (ACORDEÓN) */}
      <Card
        T={T}
        title="Reglas y protocolo de referencia (Plan 12 semanas)"
        right={
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            style={{
              background: T.card2, border: `1px solid ${T.border}`, color: T.text,
              borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer",
              display: "inline-flex", alignItems: "center", gap: 4, fontFamily: T.font,
            }}
          >
            {showRules ? <><ChevronUp size={14} /> Ocultar</> : <><ChevronDown size={14} /> Ver protocolo</>}
          </button>
        }
      >
        {showRules ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, fontSize: 12, lineHeight: 1.6, color: T.muted }}>
            <div style={{ background: T.card2, border: `1px solid ${T.border}`, borderRadius: 12, padding: 14 }}>
              <div style={{ fontWeight: 700, color: T.accent, marginBottom: 6 }}>🏋️ Rutina fija (Lun–Vie)</div>
              {Object.entries(RECOMP_WEEKLY_SPLIT).map(([d, txt]) => (
                <div key={d}><b style={{ color: T.text }}>{d}:</b> {txt}</div>
              ))}
              <div style={{ marginTop: 8 }}>• 1–2 RIR en compuestos · Doble progresión · 60–70 min (~16–18 series) · Bíceps 12–14 series/sem.</div>
            </div>

            <div style={{ background: T.card2, border: `1px solid ${T.border}`, borderRadius: 12, padding: 14 }}>
              <div style={{ fontWeight: 700, color: T.accent, marginBottom: 6 }}>🥗 Nutrición y Guardrails</div>
              <div>• <b style={{ color: T.text }}>Gym (Lun–Vie):</b> 2,200 kcal (2,150–2,250) · 170P · 230C · 65G</div>
              <div>• <b style={{ color: T.text }}>Descanso (Sáb–Dom):</b> 2,000 kcal (1,950–2,050) · 170P · 170C · 65G</div>
              <div>• Piso absoluto 1,700 kcal · Piso práctico ≥1,850 kcal · Proteína mín. 160–170g · Sodio &lt;2,000 mg.</div>
              <div>• Suplementos: solo whey (1 scoop) + creatina.</div>
            </div>

            <div style={{ background: T.card2, border: `1px solid ${T.border}`, borderRadius: 12, padding: 14 }}>
              <div style={{ fontWeight: 700, color: T.accent, marginBottom: 6 }}>🏃 Cardio y Actividad</div>
              <div>• Pasos diarios: 8,000–10,000 pasos/día.</div>
              <div>• Caminata inclinada: 30–40 min (3–8%), 4–6 días/sem (reducible si sueño &lt;6.5 h).</div>
              <div>• Zona 2 (bici/elíptica): 2×/sem, 25–40 min.</div>
              <div>• Intervalos inclinada: 1×/sem.</div>
              <div>• <b style={{ color: weekInfo.weekNum > 5 ? T.green : T.orange }}>Trote suave:</b> {weekInfo.weekNum > 5 ? "Habilitado (post-Sem 5) solo si no hay dolor." : "Suspendido hasta después de la Semana 5 y solo sin dolor."}</div>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: T.muted }}>
            Gym 2,200 kcal (170P/230C/65G) · Descanso 2,000 kcal (170P/170C/65G) · Piso ≥1,850 kcal · Bíceps 12–14 series/sem · Descargas: Sem 4, 8 y 12.
          </div>
        )}
      </Card>
    </div>
  );
}
