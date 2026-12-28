import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line,
  PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine
} from "recharts";
import {
  Home, Pencil, BarChart3, Calendar, Utensils, Scale, Moon, Dumbbell, Activity,
  Settings, ChevronLeft, ChevronRight, Copy, Check, RefreshCw, Download, FileText, X, Target
} from "lucide-react";
import {
  calcPersonalizedRecovery,
  mergeGarminDays,
  mergeGarminRuns,
  mergeGarminActivities,
  mergeGarminBiometrics,
  fetchGarminSync,
  fetchGarminCached,
} from "./garminSync.js";
import { buildCoachAnalysis } from "./coachEngine.js";
import { buildFullBriefing } from "./briefingExport.js";
import PlanRecompTab from "./PlanTab.jsx";
import {
  DEFAULT_RECOMP_PLAN,
  RECOMP_WEEKLY_SPLIT,
  PLAN_HABITS,
  getEffectiveDayGoals,
  getPlanWeekInfo,
  countWeeklyBicepsSets,
  evaluatePlanAlerts,
} from "./planEngine.js";

// ─────────────────────────────────────────────────────────────────────────────
// DESIGN TOKENS (WHOOP DARK + CLEAN LIGHT)
// ─────────────────────────────────────────────────────────────────────────────
const DARK = {
  bg: "#070B14",
  card: "#0F1626",
  card2: "#151F35",
  card3: "#1B2844",
  accent: "#16E08B",
  accentDim: "rgba(22, 224, 139, 0.13)",
  navy: "#070B14",
  navyBright: "#151F35",
  text: "#F1F5F9",
  muted: "#94A3B8",
  border: "rgba(148, 163, 184, 0.16)",
  inputBg: "#151F35",
  green: "#16E08B",
  red: "#F87171",
  blue: "#38BDF8",
  purple: "#A78BFA",
  orange: "#F5B73B",
  teal: "#38BDF8",
  pink: "#F87171",
  btn: "#16E08B",
  btnt: "#052014",
  shadow: "0 8px 28px rgba(0,0,0,0.42)",
  pickerBg: "#151F35",
  font: "'DM Sans', sans-serif",
};

const LIGHT = {
  bg: "#F3F6FB",
  card: "#FFFFFF",
  card2: "#EEF2F9",
  card3: "#E4EBF7",
  accent: "#0FA968",
  accentDim: "rgba(15, 169, 104, 0.12)",
  navy: "#FFFFFF",
  navyBright: "#EEF2F9",
  text: "#0F172A",
  muted: "#475569",
  border: "rgba(15, 23, 42, 0.10)",
  inputBg: "#EEF2F9",
  green: "#0FA968",
  red: "#DC2626",
  blue: "#0284C7",
  purple: "#7C3AED",
  orange: "#D97706",
  teal: "#0284C7",
  pink: "#DC2626",
  btn: "#0F172A",
  btnt: "#FFFFFF",
  shadow: "0 2px 12px rgba(15,23,42,0.06)",
  pickerBg: "#EEF2F9",
  font: "'DM Sans', sans-serif",
};

// ─────────────────────────────────────────────────────────────────────────────
// ICONS
// ─────────────────────────────────────────────────────────────────────────────
const EditIcon = ({ color }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const DeleteIcon = ({ color }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

// ─────────────────────────────────────────────────────────────────────────────
// STATIC DATA & HELPERS
// ─────────────────────────────────────────────────────────────────────────────
const PLANS = {
  Recomposición: { ...RECOMP_WEEKLY_SPLIT },
  Hipertrofia: { Lun: "Pecho + Tríceps", Mar: "Espalda + Bíceps", Mié: "Piernas + Glúteos", Jue: "Hombros + Core", Vie: "Upper Compuesto", Sáb: "Piernas + Cardio", Dom: "🔋 Descanso" },
  Fuerza: { Lun: "Squat Heavy", Mar: "Press Banca Heavy", Mié: "Descanso activo", Jue: "Peso Muerto", Vie: "OHP + Accesorios", Sáb: "Cardio LISS", Dom: "🔋 Descanso" },
  Definición: { Lun: "Full Body A", Mar: "HIIT 30min", Mié: "Full Body B", Jue: "LISS 45min", Vie: "Full Body C + Cardio", Sáb: "HIIT 30min", Dom: "🔋 Descanso" },
  Power: { Lun: "Potencia Sup.", Mar: "Potencia Inf.", Mié: "🔋 Descanso", Jue: "Olímpicos + Fuerza", Vie: "Pliometría + Velocidad", Sáb: "LISS", Dom: "🔋 Descanso" },
};

const PLAN_KEYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DAY_FULL_ES = { Lun: "Lunes", Mar: "Martes", Mié: "Miércoles", Jue: "Jueves", Vie: "Viernes", Sáb: "Sábado", Dom: "Domingo" };

const getLocalYYYYMMDD = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split("T")[0];
};
const DEFAULT_GOALS = { cal: 2400, p: 180, c: 280, g: 60 };

const getRecoveryColor = (score, T) => {
  if (!score || isNaN(score)) return T.muted;
  if (score >= 67) return T.green;
  if (score >= 34) return T.orange;
  return T.red;
};

const SEED_HEALTH = [];
const SEED_DB = [];

// EXACT SAME LOCALSTORAGE PREFIX SO ZERO EXISTING DATA IS LOST
const LS = "aristeia_v7_";
function lsGet(key, fallback) {
  try {
    const r = localStorage.getItem(LS + key);
    return r === null ? fallback : JSON.parse(r);
  } catch {
    return fallback;
  }
}
function lsSet(key, val, onError) {
  try {
    localStorage.setItem(LS + key, JSON.stringify(val));
  } catch (err) {
    if (onError) onError(err);
  }
}

const uid = () => Date.now() + Math.random();
const r1 = (n) => Math.round(n * 10) / 10;
const fmtN = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("en-US"));
const fmt = (n, d = 1) =>
  n == null || isNaN(n)
    ? "—"
    : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

const calcPace = (km, t) => {
  if (!km || !t) return "--:--";
  const p = String(t).split(":").map(Number);
  const s = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + (p[1] || 0);
  if (!s) return "--:--";
  const ps = s / km;
  const mins = Math.floor(ps / 60);
  const secs = Math.round(ps % 60);
  if (secs === 60) return `${mins + 1}:00/km`;
  return `${mins}:${String(secs).padStart(2, "0")}/km`;
};
const calcIMC = (kg, cm) => (cm && kg && !isNaN(kg) ? r1(kg / (cm / 100) ** 2) : null);

const paceToSecs = (p) => {
  if (!p || p === "--:--") return 0;
  const parts = String(p).replace("/km", "").split(":").map(Number);
  return parts.length === 2 ? parts[0] * 60 + parts[1] : 0;
};
const secsToPace = (s) => {
  if (!s || isNaN(s)) return "--:--";
  const m = Math.floor(s / 60);
  const sc = Math.round(s % 60);
  if (sc === 60) return `${m + 1}:00/km`;
  return `${m}:${String(sc).padStart(2, "0")}/km`;
};

const fmtHM = (h, short = false) => {
  if (h == null || isNaN(h) || h <= 0) return "—";
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60), mm = total % 60;
  if (mm === 0) return short ? `${hh}h` : `${hh} h`;
  return short ? `${hh}h ${String(mm).padStart(2, "0")}m` : `${hh} h ${mm} min`;
};

const fmtMinHM = (mins) => {
  if (mins == null || isNaN(mins) || mins <= 0) return "—";
  const m = Math.round(mins);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
};

const fmtSecDur = (sec) => {
  if (!sec || sec <= 0) return "—";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(rem).padStart(2, "0")}s`;
};

const ACTIVITY_LABELS = {
  running: "Running",
  treadmill_running: "Cinta",
  trail_running: "Trail",
  soccer: "Fútbol",
  strength_training: "Fuerza",
  walking: "Caminata",
  cycling: "Ciclismo",
  indoor_cycling: "Bici indoor",
  hiit: "HIIT",
  swimming: "Natación",
  lap_swimming: "Natación",
  stop_watch: "Cronómetro",
  fitness_equipment: "Gimnasio",
  cardio: "Cardio",
  yoga: "Yoga",
  hiking: "Senderismo",
};

const HRV_STATUS_ES = {
  BALANCED: "Equilibrada",
  UNBALANCED: "Desequilibrada",
  LOW: "Baja",
  POOR: "Muy baja",
  NONE: "Sin estado",
};

const STRESS_QUALIFIER_ES = {
  calm: "Calma",
  balanced: "Equilibrado",
  stressful: "Estresante",
  very_stressful: "Muy estresante",
  calm_awake: "Calma",
  balanced_awake: "Equilibrado",
  stressful_awake: "Estresante",
  very_stressful_awake: "Muy estresante",
};

function getWeekStart(dateStr) {
  const d = new Date(dateStr + "T12:00:00"), dow = d.getDay() || 7;
  d.setDate(d.getDate() - dow + 1);
  return d.toISOString().split("T")[0];
}
function getMonthKey(dateStr) { return dateStr.slice(0, 7); }
function fmtMonth(mk) {
  if (!mk || !mk.includes("-")) return "—";
  const [y, m] = mk.split("-");
  return new Date(+y, +m - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
}
function fmtWeek(mon) {
  const s = new Date(mon + "T12:00:00"), e = new Date(s);
  e.setDate(e.getDate() + 6);
  const f = (d) => d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  return `${f(s)} – ${f(e)}`;
}
function getCurrentWeekDates(refDateStr) {
  const today = new Date(refDateStr + "T12:00:00");
  const dow = today.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(today);
  mon.setDate(today.getDate() + diffToMon);
  mon.setHours(0, 0, 0, 0);
  return PLAN_KEYS.map((_, i) => {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    return d.toISOString().split("T")[0];
  });
}

const SVG_ARROW = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='7' viewBox='0 0 12 7'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%23888' stroke-width='1.5' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
function mkS(T) {
  return {
    card: { background: T.card, borderRadius: 12, padding: 18, color: T.text, boxShadow: T.shadow, fontFamily: T.font, border: `1px solid ${T.border}`, position: "relative" },
    card2: { background: T.card2, borderRadius: 8, padding: 14, color: T.text, fontFamily: T.font, border: `1px solid ${T.border}` },
    lbl: { fontSize: 12, color: T.muted, marginBottom: 6, display: "block", fontWeight: 500 },
    inp: { background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 6, padding: "10px 14px", color: T.text, fontSize: 13, width: "100%", outline: "none", boxSizing: "border-box", fontFamily: T.font, transition: "border-color 0.15s" },
    sel: { background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 6, padding: "10px 34px 10px 14px", color: T.text, fontSize: 13, width: "100%", outline: "none", boxSizing: "border-box", fontFamily: T.font, appearance: "none", WebkitAppearance: "none", backgroundImage: SVG_ARROW, backgroundRepeat: "no-repeat", backgroundPosition: "right 12px center", cursor: "pointer" },
    btn: { background: T.btn, color: T.btnt, border: "none", borderRadius: 6, padding: "12px 22px", fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: T.font, width: "100%" },
    btnSm: { background: T.card3, color: T.text, border: `1px solid ${T.border}`, borderRadius: 6, padding: "8px 16px", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: T.font, whiteSpace: "nowrap" },
    ghost: (a) => ({ background: a ? T.accentDim : "transparent", color: a ? T.accent : T.muted, border: `1px solid ${a ? T.accent : T.border}`, borderRadius: 6, padding: "8px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: T.font, whiteSpace: "nowrap", transition: "all 0.15s" }),
    icon: (c) => ({ background: "none", border: "none", cursor: "pointer", color: c || T.muted, padding: "6px", borderRadius: 4, display: "inline-flex", alignItems: "center", justifyContent: "center", transition: "background 0.15s" }),
    g2: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(290px,1fr))", gap: 16 },
  };
}

const NAV_GROUPS = [
  {
    label: "Hoy",
    items: [
      { id: "dashboard", icon: Home, label: "Resumen" },
      { id: "daily", icon: Pencil, label: "Registro diario" }
    ]
  },
  {
    label: "Progreso",
    items: [
      { id: "plan", icon: Target, label: "Plan 12 sem" },
      { id: "recap", icon: BarChart3, label: "Resumen semanal" },
      { id: "calendario", icon: Calendar, label: "Calendario" }
    ]
  },
  {
    label: "Cuerpo",
    items: [
      { id: "nutricion", icon: Utensils, label: "Alimentación" },
      { id: "bio", icon: Scale, label: "Peso y composición" },
      { id: "sleep", icon: Moon, label: "Sueño y recuperación" },
      { id: "fuerza", icon: Dumbbell, label: "Fuerza" },
      { id: "running", icon: Activity, label: "Actividad" }
    ]
  },
  {
    label: "Ajustes",
    items: [
      { id: "ajustes", icon: Settings, label: "Ajustes" }
    ]
  }
];

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENTES GLOBALES
// ─────────────────────────────────────────────────────────────────────────────
function NumberPicker({ value, onChange, options = [], label, T }) {
  const selRef = useRef(null);
  useEffect(() => {
    if (selRef.current && typeof selRef.current.scrollIntoView === "function") {
      try { selRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch { /* ignore */ }
    }
  }, [value]);

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flexShrink: 0 }}>
      <span style={{ fontSize: 12, color: T.muted, fontWeight: 500, fontFamily: T.font }}>{label}</span>
      <div style={{
        background: T.pickerBg, border: `1px solid ${T.border}`, borderRadius: 6, padding: "8px 5px",
        height: 210, overflowY: "auto", width: 62,
        display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
        scrollbarWidth: "none", msOverflowStyle: "none",
      }}>
        {options.map((opt) => {
          const isSel = String(opt) === String(value);
          return (
            <button key={opt} ref={isSel ? selRef : null}
              type="button"
              onClick={() => onChange(String(opt))}
              style={{
                width: 50, minHeight: 38, flexShrink: 0,
                border: isSel ? `1px solid ${T.accent}` : "1px solid transparent",
                background: isSel ? T.accentDim : "transparent",
                borderRadius: 4,
                color: isSel ? T.accent : T.text,
                fontWeight: isSel ? 600 : 400, fontSize: 15,
                fontVariantNumeric: "tabular-nums",
                cursor: "pointer", fontFamily: T.font, textAlign: "center",
                transition: "all 0.12s",
              }}>
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ChartTip({ active, payload, T }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 4, padding: "8px 12px", boxShadow: T.shadow, fontSize: 13, fontFamily: T.font }}>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color }}>
          {p.name}: <b style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{fmt(p.value)}</b>
        </div>
      ))}
    </div>
  );
}

function SH({ title, right }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
      {right}
    </div>
  );
}

function ProgBar({ value = 0, max = 1, color, h = 4 }) {
  const safeVal = isNaN(value) ? 0 : Number(value);
  const safeMax = !max || isNaN(max) ? 1 : Number(max);
  return (
    <div style={{ height: h, borderRadius: 2, overflow: "hidden", background: "rgba(150,150,150,0.15)", marginTop: 6 }}>
      <div style={{ height: "100%", width: `${Math.min((safeVal / safeMax) * 100, 100)}%`, background: color, borderRadius: 2, transition: "width 0.45s ease" }} />
    </div>
  );
}

function MiniRing({ pct = 0, color, size = 42, sw = 4 }) {
  const safePct = isNaN(pct) ? 0 : Math.max(0, Math.min(Number(pct), 1));
  const r = (size - sw) / 2, c = 2 * Math.PI * r, off = c * (1 - safePct);
  return (
    <svg width={size} height={size} style={{ transform: "rotate(-90deg)", flexShrink: 0 }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(150,150,150,0.15)" strokeWidth={sw} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={sw}
        strokeLinecap="butt" strokeDasharray={`${c} ${c}`} strokeDashoffset={off}
        style={{ transition: "stroke-dashoffset 0.5s ease" }} />
    </svg>
  );
}

function PaceRing({ currentPaceSecs, targetPaceSecs, T }) {
  const size = 200, sw = 18, r = (size - sw) / 2, circ = 2 * Math.PI * r;
  const basePace = (targetPaceSecs || 0) + 180;
  let rawPct = 0;
  if (currentPaceSecs > 0 && targetPaceSecs > 0) {
    const progress = basePace - currentPaceSecs;
    const totalRange = basePace - targetPaceSecs;
    rawPct = totalRange > 0 ? Math.max(0, progress / totalRange) : 0;
  }
  const pct = Math.min(isNaN(rawPct) ? 0 : rawPct, 1);
  const off = circ * (1 - pct);
  const done = currentPaceSecs > 0 && currentPaceSecs <= targetPaceSecs;

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ display: "block" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(150,150,150,0.15)" strokeWidth={sw}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        {pct > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={done ? T.green : T.accent}
            strokeWidth={sw} strokeLinecap="butt"
            strokeDasharray={`${circ} ${circ}`} strokeDashoffset={off}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: "stroke-dashoffset 0.8s ease" }} />
        )}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2 }}>
        <div style={{ fontSize: 11, color: T.muted, fontWeight: 500 }}>Ritmo promedio</div>
        <div style={{ fontSize: 32, fontWeight: 600, color: done ? T.green : T.accent, lineHeight: 1, fontFamily: T.font, fontVariantNumeric: "tabular-nums" }}>
          {currentPaceSecs > 0 ? secsToPace(currentPaceSecs) : "--:--"}
        </div>
        <div style={{ fontSize: 13, color: T.muted, fontFamily: T.font, fontVariantNumeric: "tabular-nums" }}>
          Obj {secsToPace(targetPaceSecs)}
        </div>
      </div>
    </div>
  );
}

function HRZonesBar({ zones = [], T }) {
  const total = zones.reduce((a, b) => a + (b || 0), 0);
  if (total <= 0) return null;
  const colors = ["#7FA8D1", "#5DBFA0", "#D8AA5A", "#E08A54", "#D87474"];
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", gap: 2, height: 8, borderRadius: 4, overflow: "hidden" }}>
        {zones.map((z, idx) =>
          z > 0 ? (
            <div key={idx} title={`Z${idx + 1}: ${fmtSecDur(z)} (${Math.round((z / total) * 100)}%)`}
              style={{ width: `${(z / total) * 100}%`, background: colors[idx] }} />
          ) : null
        )}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 6, fontSize: 11, color: T.muted, fontVariantNumeric: "tabular-nums" }}>
        {zones.map((z, idx) =>
          z > 0 ? (
            <span key={idx} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <span style={{ width: 6, height: 6, borderRadius: 3, background: colors[idx] }} />
              Z{idx + 1} {Math.round((z / total) * 100)}%
            </span>
          ) : null
        )}
      </div>
    </div>
  );
}

function EditRow({ fields, vals, onChange, onSave, onCancel, T }) {
  const st = mkS(T);
  return (
    <div style={{ ...st.card2, border: `1px solid ${T.accent}`, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(110px,1fr))", gap: 6 }}>
        {fields.map((f) => (
          <div key={f.k}>
            <span style={st.lbl}>{f.l}</span>
            <input style={{ ...st.inp, padding: "6px 10px" }} type={f.t || "text"} step={f.step} value={vals[f.k] ?? ""} onChange={(e) => onChange(f.k, e.target.value)} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button style={{ ...st.btnSm, background: T.green, color: T.btnt, border: "none", flex: 1 }} onClick={onSave}>✓ Guardar</button>
        <button style={{ ...st.btnSm, flex: 1 }} onClick={onCancel}>✕ Cancelar</button>
      </div>
    </div>
  );
}

function FoodEditRow({ entry, onSave, onCancel, T }) {
  const st = mkS(T);
  const hasUnit = !!entry.unitCal;
  const [qty, setQty] = useState(entry.qty || 1);
  const [raw, setRaw] = useState({ name: entry.name, cal: entry.cal, p: entry.p, c: entry.c, g: entry.g });
  const preview = hasUnit ? { cal: Math.round(entry.unitCal * qty), p: r1(entry.unitP * qty), c: r1(entry.unitC * qty), g: r1(entry.unitG * qty) } : null;
  const doSave = () =>
    onSave(
      hasUnit
        ? { ...entry, qty, ...preview }
        : { ...entry, ...raw, cal: +raw.cal, p: +raw.p || 0, c: +raw.c || 0, g: +raw.g || 0 }
    );
  if (hasUnit)
    return (
      <div style={{ ...st.card2, border: `1px solid ${T.accent}`, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 600 }}>{entry.name}</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <span style={st.lbl}>Cantidad</span>
            <input style={{ ...st.inp, padding: "6px 10px" }} type="number" value={qty} min="0.25" step="0.25" onChange={(e) => setQty(+e.target.value)} />
          </div>
          <div style={{ fontSize: 13, color: T.muted, paddingTop: 16, fontFamily: T.font }}>× {entry.unit}</div>
        </div>
        {preview && (
          <div style={{ fontSize: 12, color: T.muted, fontFamily: T.font, fontVariantNumeric: "tabular-nums" }}>
            = {fmtN(preview.cal)} kcal · {preview.p}p · {preview.c}c · {preview.g}g
          </div>
        )}
        <div style={{ display: "flex", gap: 6 }}>
          <button style={{ ...st.btnSm, background: T.green, color: T.btnt, border: "none", flex: 1 }} onClick={doSave}>✓ Guardar</button>
          <button style={{ ...st.btnSm, flex: 1 }} onClick={onCancel}>✕ Cancelar</button>
        </div>
      </div>
    );
  return (
    <EditRow
      fields={[
        { k: "name", l: "Descripción" },
        { k: "cal", l: "Kcal", t: "number" },
        { k: "p", l: "P", t: "number" },
        { k: "c", l: "C", t: "number" },
        { k: "g", l: "G", t: "number" },
      ]}
      vals={raw}
      onChange={(k, v) => setRaw((p) => ({ ...p, [k]: v }))}
      onSave={doSave}
      onCancel={onCancel}
      T={T}
    />
  );
}

function KPICard({ id, label, value, sub, color, T }) {
  return (
    <div style={{
      background: T.card2, border: `1px solid ${T.border}`,
      borderRadius: 8, padding: "14px",
      color: T.text, minHeight: 90, display: "flex", flexDirection: "column", justifyContent: "space-between",
      position: "relative", overflow: "hidden"
    }}>
      <div style={{ position: "absolute", top: 0, left: 0, width: 3, height: "100%", background: color }} />
      <div style={{ fontSize: 12, color: T.muted, fontWeight: 500, marginLeft: 6 }}>
        {id} · {label}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 12, marginLeft: 6 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 600, color, lineHeight: 1, fontFamily: T.font, fontVariantNumeric: "tabular-nums" }}>{value}</div>
          {sub && <div style={{ fontSize: 12, color: T.muted, marginTop: 4, fontFamily: T.font }}>{sub}</div>}
        </div>
      </div>
    </div>
  );
}

function Placeholder({ msg, T }) {
  return <div style={{ height: 120, display: "flex", alignItems: "center", justifyContent: "center", color: T.muted, fontSize: 13, fontFamily: T.font }}>[{msg}]</div>;
}

class TabBoundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err) { console.error(err); }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.err) this.setState({ err: null });
  }
  render() {
    if (this.state.err) {
      return (
        <div style={{ padding: 24, border: "1px solid #D87474", borderRadius: 12, fontSize: 14 }}>
          Esta pestaña tuvo un error: <b>{String(this.state.err.message || this.state.err)}</b>.
          Tus datos siguen guardados.
        </div>
      );
    }
    return this.props.children;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DASHBOARD ESTILO WHOOP + TELEMETRÍA COMPLETA GARMIN
// ─────────────────────────────────────────────────────────────────────────────
const WH_ICO = {
  moon: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"],
  heart: ["M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z", "M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"],
  battery: ["M4 7h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z", "M22 11v2", "M6 11v2", "M10 11v2", "M14 11v2"],
  steps: ["M22 12h-4l-3 9L9 3l-3 9H2"],
  flame: ["M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"],
  food: ["M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2", "M7 2v20", "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"],
  drop: ["M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"],
  wind: ["M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2", "M9.6 4.6A2 2 0 1 1 11 8H2", "M12.6 19.4A2 2 0 1 0 14 16H2"],
  scale: ["M12 3v18", "M5 7h14", "M5 7l-2 6h4l-2-6z", "M19 7l-2 6h4l-2-6z", "M8 21h8"],
};

function WhIco({ n, color }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      {(WH_ICO[n] || []).map((p, i) => <path key={i} d={p} />)}
    </svg>
  );
}

function WhRing({ C, pct, color, text, size = 150, sw = 10 }) {
  const r = (size - sw) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(pct || 0, 1));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: "block", margin: "0 auto" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.track} strokeWidth={sw} />
      {p > 0 && (
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      )}
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize={size * 0.26} fontWeight="700" fill={C.tx}>{text}</text>
    </svg>
  );
}

function WhCard({ C, icon, title, right, children, style }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.bd}`, borderRadius: 18, padding: 22, color: C.tx, fontFamily: C.font, ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13, color: C.mu, fontWeight: 600, marginBottom: 14 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {icon && <WhIco n={icon} color={C.mu} />}{title}
        </span>
        {right}
      </div>
      {children}
    </div>
  );
}

function WhBars({ C, items, max, goal }) {
  const H = 120;
  return (
    <div style={{ position: "relative", height: H + 40, display: "flex", alignItems: "flex-end", gap: 8 }}>
      {goal != null && <div style={{ position: "absolute", left: 0, right: 0, bottom: 18 + (goal / max) * H, borderTop: `1px dashed ${C.mu}`, opacity: 0.6 }} />}
      {items.map((it, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>
          <span style={{ fontSize: 11, color: C.mu, height: 14, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{it.text}</span>
          <div style={{
            width: "100%", maxWidth: 30, height: it.value ? Math.max(4, (it.value / max) * H) : 4,
            background: it.value ? it.color : C.track, borderRadius: "6px 6px 2px 2px",
            outline: it.active ? `2px solid ${C.tx}` : "none", outlineOffset: 1
          }} />
          <span style={{ fontSize: 11, height: 14, color: it.active ? C.tx : C.mu }}>{it.label}</span>
        </div>
      ))}
    </div>
  );
}

function WhExtras({ C, d, isToday }) {
  const stages = [
    ["Profundo", d.sleepDeep, "#5C7CC0"],
    ["REM", d.sleepRem, "#8E7CC3"],
    ["Ligero", d.sleepLight, "#7FA8D1"],
    ["Despierto", d.sleepAwake, "#C9A15A"],
  ].filter((s) => s[1] > 0);
  const total = stages.reduce((a, s) => a + s[1], 0);
  const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`);

  const hasInt = d.intensityMod != null || d.intensityVig != null;
  const eff = hasInt ? (d.intensityMod || 0) + 2 * (d.intensityVig || 0) : null;
  const INT_REF = d.intensityGoal ? Math.round(d.intensityGoal / 7) : 30;
  const stress = d.stress;
  const stLabel = stress == null ? "" : (STRESS_QUALIFIER_ES[String(d.stressQualifier || "").toLowerCase()] || (stress <= 25 ? "Descanso" : stress <= 50 ? "Bajo" : stress <= 75 ? "Medio" : "Alto"));

  if (!total && !hasInt && stress == null) return null;

  const stressParts = [
    ["Descanso", d.stressRestPct, "#5DBFA0"],
    ["Bajo", d.stressLowPct, "#7FA8D1"],
    ["Medio", d.stressMedPct, "#D8AA5A"],
    ["Alto", d.stressHighPct, "#D87474"],
  ].filter((p) => p[1] > 0);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
      <WhCard C={C} icon="moon" title="Etapas de sueño"
        right={d.sleepNeedMin ? <span style={{ fontSize: 12, fontWeight: 500 }}>Necesidad: {fmtMinHM(d.sleepNeedMin)}</span> : null}>
        {total > 0 ? (
          <>
            <div style={{ display: "flex", gap: 2, height: 14, borderRadius: 7, overflow: "hidden" }}>
              {stages.map(([n, v, col]) => <div key={n} style={{ width: `${(v / total) * 100}%`, background: col }} />)}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${stages.length}, 1fr)`, gap: 12, marginTop: 16 }}>
              {stages.map(([n, v, col]) => (
                <div key={n}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: C.mu }}>
                    <span style={{ width: 8, height: 8, borderRadius: 4, background: col }} />{n}
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{hm(v)}</div>
                  <div style={{ fontSize: 12, color: C.mu }}>{Math.round((v / total) * 100)}%</div>
                </div>
              ))}
            </div>
            {(d.napMin > 0 || d.awakeCount != null || d.sleepAvgHR != null || d.sleepStress != null) && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.bd}`, display: "flex", gap: 18, flexWrap: "wrap", fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
                {d.sleepAvgHR != null && <span>FC sueño: <b style={{ color: C.tx }}>{d.sleepAvgHR} lpm</b></span>}
                {d.sleepStress != null && <span>Estrés sueño: <b style={{ color: C.tx }}>{d.sleepStress}</b></span>}
                {d.awakeCount != null && <span>Despertares: <b style={{ color: C.tx }}>{d.awakeCount}</b></span>}
                {d.napMin > 0 && <span>Siesta: <b style={{ color: C.tx }}>{fmtMinHM(d.napMin)}</b></span>}
              </div>
            )}
          </>
        ) : <div style={{ fontSize: 13, color: C.mu }}>Sin datos de etapas para este día.</div>}
      </WhCard>

      <WhCard C={C} icon="flame" title={`Esfuerzo y estrés${isToday ? " · parcial" : ""}`}>
        {hasInt ? (
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <WhRing C={C} size={84} sw={9} pct={eff / INT_REF} color={C.tx} text={String(eff)} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>min de intensidad</div>
              <div style={{ fontSize: 12, color: C.mu, marginTop: 4 }}>Moderada {d.intensityMod || 0} · Vigorosa {d.intensityVig || 0} (×2)</div>
              {d.calActive != null && <div style={{ fontSize: 12, color: C.mu, marginTop: 2 }}>Calorías activas: {Number(d.calActive).toLocaleString("en-US")}</div>}
            </div>
          </div>
        ) : <div style={{ fontSize: 13, color: C.mu }}>Sin minutos de intensidad.</div>}
        {stress != null && (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: `1px solid ${C.bd}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontSize: 12, color: C.mu }}>Estrés promedio {d.stressMax != null ? `· máx ${d.stressMax}` : ""}</span>
              <span style={{ fontSize: 20, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{stress}<span style={{ fontSize: 12, color: C.mu }}> · {stLabel}</span></span>
            </div>
            {stressParts.length > 0 && (
              <>
                <div style={{ display: "flex", gap: 2, height: 8, borderRadius: 4, overflow: "hidden", marginTop: 10 }}>
                  {stressParts.map(([n, v, col]) => <div key={n} style={{ width: `${v}%`, background: col }} />)}
                </div>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6, fontSize: 11, color: C.mu }}>
                  {stressParts.map(([n, v, col]) => (
                    <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span style={{ width: 6, height: 6, borderRadius: 3, background: col }} />{n} {v}%
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </WhCard>
    </div>
  );
}

function WhGarminDetails({ C, d, dayActivities, latestVo2Max, T }) {
  const hasHrv = d.hrv != null || d.hrvWeeklyAvg != null;
  const hasHr = d.rhr != null || d.minHR != null || d.maxHR != null;
  const hasBb = d.bodyBatteryCharged != null || d.bodyBatteryDrained != null || d.bodyBatteryMin != null;
  const hasBioVitals = d.spo2Avg != null || d.respirationAvg != null || d.hydrationMl != null || d.vo2Max != null || latestVo2Max != null;

  if (!hasHrv && !hasHr && !hasBb && !hasBioVitals && dayActivities.length === 0) return null;

  const vo2Val = d.vo2Max ?? latestVo2Max?.value ?? null;
  const hrvStatusLabel = d.hrvStatus ? (HRV_STATUS_ES[d.hrvStatus] || d.hrvStatus) : null;
  const hrvStatusCol = d.hrvStatus === "BALANCED" ? C.ok : d.hrvStatus === "UNBALANCED" ? C.mid : d.hrvStatus ? C.bad : C.mu;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
        {hasHrv && (
          <WhCard C={C} icon="heart" title="HRV (VFC nocturna)"
            right={hrvStatusLabel ? <span style={{ color: hrvStatusCol, fontSize: 12 }}>{hrvStatusLabel}</span> : null}>
            <div style={{ fontSize: 30, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              {d.hrv != null ? `${d.hrv}` : "—"}<span style={{ fontSize: 13, color: C.mu }}> ms</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 10, fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
              {d.hrvWeeklyAvg != null && <div>Media 7 días: <b style={{ color: C.tx }}>{d.hrvWeeklyAvg} ms</b></div>}
              {d.hrv5MinHigh != null && <div>Pico 5 min: <b style={{ color: C.tx }}>{d.hrv5MinHigh} ms</b></div>}
              {d.hrvBaseline?.balancedLow && d.hrvBaseline?.balancedUpper && (
                <div>Rango base: <b style={{ color: C.tx }}>{d.hrvBaseline.balancedLow}–{d.hrvBaseline.balancedUpper} ms</b></div>
              )}
            </div>
          </WhCard>
        )}

        {hasHr && (
          <WhCard C={C} icon="heart" title="Frecuencia cardíaca">
            <div style={{ fontSize: 30, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              {d.rhr != null ? d.rhr : "—"}<span style={{ fontSize: 13, color: C.mu }}> lpm reposo</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12, fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
              <div>Mínima: <b style={{ color: C.tx }}>{d.minHR ?? "—"}</b></div>
              <div>Máxima: <b style={{ color: C.tx }}>{d.maxHR ?? "—"}</b></div>
              {d.rhr7dAvg != null && <div>Media 7d: <b style={{ color: C.tx }}>{d.rhr7dAvg} lpm</b></div>}
              {d.sleepAvgHR != null && <div>Sueño: <b style={{ color: C.tx }}>{d.sleepAvgHR} lpm</b></div>}
            </div>
          </WhCard>
        )}

        {hasBb && (
          <WhCard C={C} icon="battery" title="Batería corporal (detalle)">
            <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
              <span style={{ fontSize: 30, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                {d.bodyBatteryLatest ?? d.bodyBattery ?? "—"}%
              </span>
              <span style={{ fontSize: 12, color: C.mu }}>{d.bodyBatteryLatest != null ? "última lectura" : "máximo"}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12, fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
              <div>Cargada: <b style={{ color: C.ok }}>+{d.bodyBatteryCharged ?? "—"}</b></div>
              <div>Drenada: <b style={{ color: C.bad }}>-{d.bodyBatteryDrained ?? "—"}</b></div>
              <div>Mín / Máx: <b style={{ color: C.tx }}>{d.bodyBatteryMin ?? "—"} / {d.bodyBattery ?? "—"}</b></div>
              {d.bodyBatterySleepImpact != null && <div>Sueño: <b style={{ color: C.ok }}>+{d.bodyBatterySleepImpact}</b></div>}
            </div>
          </WhCard>
        )}

        {hasBioVitals && (
          <WhCard C={C} icon="wind" title="Oxígeno, respiración y fitness">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontVariantNumeric: "tabular-nums" }}>
              <div>
                <div style={{ fontSize: 11, color: C.mu }}>SpO2 prom / mín</div>
                <div style={{ fontSize: 20, fontWeight: 600 }}>
                  {d.spo2Avg != null ? `${d.spo2Avg}%` : "—"}
                  {d.spo2Min != null && <span style={{ fontSize: 12, color: C.mu }}> / {d.spo2Min}%</span>}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: C.mu }}>Respiración</div>
                <div style={{ fontSize: 20, fontWeight: 600 }}>
                  {d.respirationAvg != null ? `${d.respirationAvg}` : "—"}
                  <span style={{ fontSize: 12, color: C.mu }}> rpm</span>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: C.mu }}>VO2 Max</div>
                <div style={{ fontSize: 20, fontWeight: 600, color: C.ok }}>
                  {vo2Val != null ? vo2Val : "—"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: C.mu }}>Distancia diaria</div>
                <div style={{ fontSize: 20, fontWeight: 600 }}>
                  {d.distanceMeters != null ? `${(d.distanceMeters / 1000).toFixed(1)}` : "—"}
                  <span style={{ fontSize: 12, color: C.mu }}> km</span>
                </div>
              </div>
            </div>
          </WhCard>
        )}
      </div>

      {dayActivities.length > 0 && (
        <WhCard C={C} icon="steps" title={`Actividades de Garmin (${dayActivities.length})`}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {dayActivities.map((a) => (
              <div key={a.garminActivityId} style={{ padding: 14, borderRadius: 10, background: T.card2, border: `1px solid ${C.bd}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>
                    {a.name} <span style={{ fontSize: 12, color: C.mu, fontWeight: 500 }}>· {ACTIVITY_LABELS[a.typeKey] || a.typeKey}</span>
                  </div>
                  <div style={{ fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
                    {fmtSecDur(a.durationSec)}
                    {a.km > 0 ? ` · ${a.km} km` : ""}
                    {a.pace && a.pace !== "--:--" ? ` · ${a.pace}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
                  {a.calories != null && <span>Calorías: <b style={{ color: C.tx }}>{fmtN(a.calories)}</b></span>}
                  {a.avgHR != null && <span>FC: <b style={{ color: C.tx }}>{a.avgHR}</b>{a.maxHR ? ` / ${a.maxHR} lpm` : " lpm"}</span>}
                  {a.trainingLoad != null && <span>Carga: <b style={{ color: C.ok }}>{a.trainingLoad}</b></span>}
                  {a.aerobicTE != null && <span>TE Aeróbico: <b style={{ color: C.tx }}>{a.aerobicTE}</b></span>}
                  {a.anaerobicTE != null && a.anaerobicTE > 0 && <span>Anaeróbico: <b style={{ color: C.mid }}>{a.anaerobicTE}</b></span>}
                  {a.waterEstimated != null && a.waterEstimated > 0 && <span>Sudor est.: <b style={{ color: T.blue }}>{fmtN(a.waterEstimated)} ml</b></span>}
                  {a.diffBodyBattery != null && <span>Body Battery: <b style={{ color: C.bad }}>{a.diffBodyBattery}</b></span>}
                </div>
                <HRZonesBar zones={a.hrZones} T={T} />
              </div>
            ))}
          </div>
        </WhCard>
      )}
    </div>
  );
}

function BodyBatteryCurveCard({ C, d, isToday, T }) {
  const timeline = Array.isArray(d.bodyBatteryTimeline) ? d.bodyBatteryTimeline : [];
  const [hovered, setHovered] = useState(null);
  const bbLive = d.bodyBatteryLatest ?? d.bodyBattery;
  const bbCol = bbLive == null ? C.mu : bbLive >= 67 ? C.ok : bbLive >= 34 ? C.mid : C.bad;

  if (timeline.length < 2 && bbLive == null) return null;

  const W = 720, H = 178, padL = 34, padR = 16, padT = 16, padB = 28;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const coords = timeline.map((p, i) => ({
    ...p,
    x: padL + (i / Math.max(1, timeline.length - 1)) * innerW,
    y: padT + (1 - Math.max(0, Math.min(100, p.v)) / 100) * innerH,
  }));
  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const areaPath = coords.length
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(H - padB).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(H - padB).toFixed(1)} Z`
    : "";

  const labelStep = coords.length > 14 ? 2 : 1;

  return (
    <WhCard
      C={C}
      icon="battery"
      title={`Batería corporal · Evolución del día${isToday ? " (en vivo)" : ""}`}
      right={
        <div style={{
          background: T.card2, border: `1px solid ${C.bd}`, borderRadius: 10,
          padding: "5px 10px", fontSize: 12, color: hovered ? C.tx : C.mu, fontVariantNumeric: "tabular-nums"
        }}>
          {hovered ? (
            <>
              <b style={{ color: T.blue }}>{hovered.time || hovered.h}</b> · <b>{hovered.v}%</b>
            </>
          ) : (
            "Pasá o tocá un punto para ver la hora"
          )}
        </div>
      }
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap", marginBottom: 12 }}>
        <span style={{ fontSize: 30, fontWeight: 700, color: bbCol, fontVariantNumeric: "tabular-nums" }}>
          {bbLive != null ? `${bbLive}%` : "—"}
        </span>
        <span style={{ fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
          {isToday ? "Nivel actual" : "Cierre"}
          {d.bodyBatteryCharged != null ? ` · +${d.bodyBatteryCharged} cargada` : ""}
          {d.bodyBatteryDrained != null ? ` · −${d.bodyBatteryDrained} drenada` : ""}
          {d.bodyBatterySleepImpact != null ? ` · sueño +${d.bodyBatterySleepImpact}` : ""}
          {d.bodyBatteryMin != null && d.bodyBattery != null ? ` · mín ${d.bodyBatteryMin}% / máx ${d.bodyBattery}%` : ""}
        </span>
      </div>

      {coords.length >= 2 ? (
        <div style={{ width: "100%", overflowX: "auto" }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 420, height: "auto", display: "block", userSelect: "none" }}>
            <defs>
              <linearGradient id="aristeiaBbGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={T.blue} stopOpacity="0.34" />
                <stop offset="100%" stopColor={T.blue} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {[25, 50, 75, 100].map((g) => {
              const y = padT + (1 - g / 100) * innerH;
              return (
                <g key={g}>
                  <line x1={padL} x2={W - padR} y1={y} y2={y} stroke={C.bd} strokeDasharray="3 3" />
                  <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="11" fill={C.mu}>{g}</text>
                </g>
              );
            })}
            <path d={areaPath} fill="url(#aristeiaBbGrad)" />
            <path d={linePath} fill="none" stroke={T.blue} strokeWidth="2.5" strokeLinejoin="round" />
            {coords.map((c, idx) => {
              const isLast = idx === coords.length - 1;
              const isHov = hovered?.h === c.h;
              const dotCol = c.v >= 67 ? C.ok : c.v >= 34 ? C.mid : C.bad;
              return (
                <g key={`${c.h}-${idx}`} style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHovered(c)}
                  onClick={() => setHovered(c)}>
                  <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
                  <circle cx={c.x} cy={c.y} r={isLast || isHov ? 5.5 : 3.5} fill={dotCol} stroke={C.card} strokeWidth="2" />
                  {(idx % labelStep === 0 || isLast) && (
                    <text x={c.x} y={H - 8} textAnchor="middle" fontSize="11" fill={isLast || isHov ? C.tx : C.mu}>
                      {c.h}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: C.mu }}>Presioná <b>Sync Garmin</b> arriba para cargar la curva hora por hora de este día.</div>
      )}

      {Array.isArray(d.bodyBatteryEvents) && d.bodyBatteryEvents.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.bd}` }}>
          {d.bodyBatteryEvents.map((ev, idx) => {
            const labelMap = { SLEEP: "🌙 Sueño", NAP: "😴 Siesta", STRESS: "⚡ Estrés", RECOVERY: "🔋 Recuperación", ACTIVITY: "🏃 Actividad" };
            const evLabel = labelMap[ev.type] || ev.type;
            const col = ev.impact > 0 ? C.ok : ev.impact < 0 ? C.bad : C.mu;
            return (
              <span key={`${ev.type}-${idx}`} style={{
                fontSize: 11, fontWeight: 600, padding: "4px 9px", borderRadius: 999,
                background: T.card2, border: `1px solid ${C.bd}`, color: C.tx, fontVariantNumeric: "tabular-nums",
              }}>
                {evLabel}{ev.time ? ` ${ev.time}` : ""}{" "}
                <b style={{ color: col }}>{ev.impact > 0 ? `+${ev.impact}` : ev.impact}</b>
              </span>
            );
          })}
        </div>
      )}
    </WhCard>
  );
}

function WeightDashboardCard({ C, bios = [], activeDate, userHeight, onQuickLogWeight, onOpenBio, T }) {
  const [adding, setAdding] = useState(false);
  const [wInp, setWInp] = useState("");
  const [fInp, setFInp] = useState("");
  const [mInp, setMInp] = useState("");

  const sorted = useMemo(
    () => [...(bios || [])].filter((b) => b && b.weight > 0).sort((a, b) => (a.date || "").localeCompare(b.date || "")),
    [bios]
  );

  // Pick weigh-in on activeDate, or latest on/before activeDate, or overall latest
  const upToActive = useMemo(() => sorted.filter((b) => b.date <= activeDate), [sorted, activeDate]);
  const latest = upToActive.length > 0 ? upToActive[upToActive.length - 1] : sorted[sorted.length - 1] || null;
  const prev = useMemo(() => {
    if (!latest) return null;
    const idx = sorted.findIndex((b) => b.id === latest.id && b.date === latest.date);
    return idx > 0 ? sorted[idx - 1] : null;
  }, [sorted, latest]);

  const delta = latest && prev ? r1(latest.weight - prev.weight) : null;
  const spark = sorted.slice(-10);

  const handleSave = (e) => {
    e.preventDefault();
    const w = parseFloat(wInp);
    if (!w || isNaN(w) || w < 20 || w > 300) return;
    onQuickLogWeight(activeDate, w, parseFloat(fInp) || null, parseFloat(mInp) || null);
    setWInp("");
    setFInp("");
    setMInp("");
    setAdding(false);
  };

  // Build mini SVG sparkline
  const sparkPath = useMemo(() => {
    if (spark.length < 2) return null;
    const vals = spark.map((s) => s.weight);
    const minV = Math.min(...vals), maxV = Math.max(...vals);
    const span = Math.max(0.5, maxV - minV);
    const W = 180, H = 42, pad = 5;
    const pts = spark.map((s, i) => ({
      x: pad + (i / (spark.length - 1)) * (W - pad * 2),
      y: pad + (1 - (s.weight - minV) / span) * (H - pad * 2),
      w: s.weight,
    }));
    const dPath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    return { W, H, pts, dPath };
  }, [spark]);

  const imc = latest ? (latest.imc ?? calcIMC(latest.weight, latest.height || userHeight)) : null;

  return (
    <WhCard
      C={C}
      icon="scale"
      title="Peso y composición"
      right={
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            style={{
              background: adding ? T.card2 : `${T.accent}20`,
              color: adding ? C.mu : T.accent,
              border: `1px solid ${adding ? C.bd : `${T.accent}66`}`,
              borderRadius: 8, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: C.font,
            }}
          >
            {adding ? "Cancelar" : "+ Peso"}
          </button>
          <button
            type="button"
            onClick={onOpenBio}
            style={{
              background: "transparent", color: C.mu, border: `1px solid ${C.bd}`,
              borderRadius: 8, padding: "4px 8px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: C.font,
            }}
          >
            Ver todo
          </button>
        </div>
      }
    >
      {adding ? (
        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 12, color: C.mu }}>Registrar para <b>{activeDate}</b></div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <input
              type="number" step="0.1" required placeholder="Peso (kg)" value={wInp}
              onChange={(e) => setWInp(e.target.value)}
              style={{ background: T.inputBg, border: `1px solid ${C.bd}`, borderRadius: 8, padding: "8px 10px", color: C.tx, fontSize: 13, fontFamily: C.font, width: "100%", boxSizing: "border-box" }}
            />
            <input
              type="number" step="0.1" placeholder="Grasa %" value={fInp}
              onChange={(e) => setFInp(e.target.value)}
              style={{ background: T.inputBg, border: `1px solid ${C.bd}`, borderRadius: 8, padding: "8px 10px", color: C.tx, fontSize: 13, fontFamily: C.font, width: "100%", boxSizing: "border-box" }}
            />
            <input
              type="number" step="0.1" placeholder="Músculo kg" value={mInp}
              onChange={(e) => setMInp(e.target.value)}
              style={{ background: T.inputBg, border: `1px solid ${C.bd}`, borderRadius: 8, padding: "8px 10px", color: C.tx, fontSize: 13, fontFamily: C.font, width: "100%", boxSizing: "border-box" }}
            />
          </div>
          <button type="submit" style={{
            background: T.btn, color: T.btnt, border: "none", borderRadius: 8,
            padding: "8px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: C.font,
          }}>
            Guardar pesaje
          </button>
        </form>
      ) : latest ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12 }}>
            <div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 34, fontWeight: 700, fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>
                  {latest.weight.toFixed(1)}<span style={{ fontSize: 15, color: C.mu, fontWeight: 500 }}> kg</span>
                </span>
                {delta != null && delta !== 0 && (
                  <span style={{
                    fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums",
                    color: delta <= 0 ? C.ok : C.mid,
                  }}>
                    {delta > 0 ? `+${delta}` : delta} kg
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: C.mu, marginTop: 6 }}>
                {latest.date === activeDate ? "Pesaje de este día" : `Último registro · ${latest.date}`}
                {latest.source === "garmin" ? " · Garmin" : ""}
              </div>
            </div>

            {sparkPath && (
              <svg width={sparkPath.W} height={sparkPath.H} viewBox={`0 0 ${sparkPath.W} ${sparkPath.H}`} style={{ flexShrink: 0, maxWidth: "46%" }}>
                <path d={sparkPath.dPath} fill="none" stroke={T.accent} strokeWidth="2" strokeLinejoin="round" />
                {sparkPath.pts.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r={i === sparkPath.pts.length - 1 ? 3.5 : 2} fill={T.accent} />
                ))}
              </svg>
            )}
          </div>

          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.bd}`, fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
            {imc != null && <span>IMC: <b style={{ color: C.tx }}>{imc}</b></span>}
            {latest.fat != null && <span>Grasa: <b style={{ color: C.bad }}>{latest.fat}%</b></span>}
            {latest.muscle != null && <span>Músculo: <b style={{ color: C.ok }}>{latest.muscle} kg</b></span>}
            {latest.water != null && <span>Agua corp.: <b style={{ color: T.blue }}>{latest.water}%</b></span>}
          </div>
        </>
      ) : (
        <div style={{ fontSize: 13, color: C.mu, lineHeight: 1.5 }}>
          Aún no hay registros de peso cargados. Tocá <b>+ Peso</b> o sincronizá Garmin para ver tu evolución aquí.
        </div>
      )}
    </WhCard>
  );
}

function BriefingModal({ open, onClose, payloadProps, showToast, T }) {
  const [rangeDays, setRangeDays] = useState(14);
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const briefing = useMemo(() => {
    if (!open) return { markdown: "", stats: {} };
    return buildFullBriefing({ ...payloadProps, rangeDays });
  }, [open, payloadProps, rangeDays]);

  if (!open) return null;

  const { markdown, stats } = briefing;
  const kb = ((stats.chars || 0) / 1024).toFixed(1);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      showToast("📋 Briefing completo copiado — pegalo aquí en Antigravity (Cmd+V)");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = markdown;
      ta.style.position = "fixed";
      ta.style.left = "-999999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        showToast("📋 Briefing completo copiado — pegalo aquí en Antigravity (Cmd+V)");
      } catch {
        showToast("❌ No se pudo copiar al portapapeles. Usá el botón Descargar (.md).", true);
      }
      ta.remove();
    }
    setTimeout(() => setCopied(false), 2500);
  };

  const handleDownload = () => {
    const suffix = rangeDays === 0 ? "todo" : `${rangeDays}d`;
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aristeia_briefing_${payloadProps.activeDate || payloadProps.today}_${suffix}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("⬇️ Archivo .md descargado — arrastralo o subilo al chat con tu Coach IA");
  };

  const rangeOptions = [
    [7, "7 días"],
    [14, "14 días (Rec.)"],
    [30, "30 días"],
    [0, "Todo el historial"],
  ];

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 300,
        background: "rgba(3, 6, 14, 0.72)", backdropFilter: "blur(6px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 660, maxHeight: "88vh", overflowY: "auto",
          background: T.card, border: `1px solid ${T.border}`, borderRadius: 20,
          padding: 24, color: T.text, fontFamily: T.font, boxShadow: T.shadow,
          display: "flex", flexDirection: "column", gap: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 17, fontWeight: 700 }}>
              <FileText size={18} color={T.accent} />
              <span>Briefing completo para Coach IA</span>
            </div>
            <div style={{ fontSize: 12, color: T.muted, marginTop: 4, lineHeight: 1.5 }}>
              Empaqueta <b>absolutamente todo</b> (Garmin + curva/eventos Body Battery + sueño y fases + HRV + comidas individuales + agua + peso + actividades con zonas FC + sesiones Hevy) listo para pegar o subir en Antigravity.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            style={{ background: T.card2, border: `1px solid ${T.border}`, color: T.muted, borderRadius: 8, padding: 6, cursor: "pointer", display: "inline-flex" }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Selector de período */}
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
            Período a incluir
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
            {rangeOptions.map(([val, label]) => {
              const active = rangeDays === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRangeDays(val)}
                  style={{
                    background: active ? T.accentDim : T.card2,
                    color: active ? T.accent : T.text,
                    border: `1px solid ${active ? T.accent : T.border}`,
                    borderRadius: 10, padding: "9px 10px", fontSize: 12, fontWeight: 700,
                    cursor: "pointer", fontFamily: T.font, transition: "all 0.15s",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Qué se incluye exactamente */}
        <div style={{ background: T.card2, border: `1px solid ${T.border}`, borderRadius: 12, padding: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
            Contenido verificado sin pérdidas · {kb} KB
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
            {[
              `${stats.days || 0} días de telemetría`,
              `${stats.foodEntries || 0} comidas detalladas`,
              `${stats.weighIns || 0} pesajes`,
              `${stats.garminActivities || 0} actividades Garmin`,
              `${stats.hevySessions || 0} sesiones fuerza (${stats.hevySets || 0} series)`,
              `${stats.runs || 0} carreras`,
            ].map((txt) => (
              <span key={txt} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 999, padding: "4px 10px", color: T.text, fontWeight: 600 }}>
                ✓ {txt}
              </span>
            ))}
          </div>
        </div>

        {/* Acciones principales */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
          <button
            type="button"
            onClick={handleCopy}
            style={{
              background: copied ? T.green : T.btn, color: T.btnt, border: "none",
              borderRadius: 12, padding: "12px 16px", fontSize: 13, fontWeight: 700,
              cursor: "pointer", fontFamily: T.font, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span>{copied ? "¡Copiado! Pegalo en Antigravity" : "Copiar briefing completo"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            style={{
              background: T.card2, color: T.text, border: `1px solid ${T.border}`,
              borderRadius: 12, padding: "12px 16px", fontSize: 13, fontWeight: 700,
              cursor: "pointer", fontFamily: T.font, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            <Download size={16} color={T.blue} />
            <span>Descargar archivo (.md)</span>
          </button>
        </div>

        {/* Vista previa opcional */}
        <div>
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            style={{ background: "transparent", border: "none", color: T.muted, fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0, fontFamily: T.font }}
          >
            {showPreview ? "▲ Ocultar vista previa" : "▼ Ver vista previa del reporte"}
          </button>
          {showPreview && (
            <pre style={{
              marginTop: 10, maxHeight: 240, overflow: "auto", padding: 12,
              background: T.bg, border: `1px solid ${T.border}`, borderRadius: 10,
              fontSize: 11, lineHeight: 1.5, color: T.muted, whiteSpace: "pre-wrap", wordBreak: "break-word",
            }}>
              {markdown}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}

function InteractiveCoachCard({ C, coach, vo2Val, isToday, onOpenBriefing, T }) {
  const [coachTab, setCoachTab] = useState("training");
  const [showMetricInfo, setShowMetricInfo] = useState(false);

  const toneColor = (t) => (t === "ok" ? C.ok : t === "mid" ? C.mid : t === "bad" ? C.bad : T.blue);
  const activeBullets = coach.tabs[coachTab] || [];

  return (
    <WhCard
      C={C}
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: toneColor(coach.tone) }} />
          <span>Coach inteligente · {isToday ? "Hoy" : "Resumen del día"}</span>
        </span>
      }
      right={
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {onOpenBriefing && (
            <button
              type="button"
              onClick={onOpenBriefing}
              style={{
                background: `${T.accent}1F`, border: `1px solid ${T.accent}66`, color: T.accent,
                borderRadius: 8, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: C.font,
              }}
            >
              📋 Briefing IA
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowMetricInfo((v) => !v)}
            style={{
              background: "transparent", border: `1px solid ${C.bd}`, color: C.mu,
              borderRadius: 8, padding: "4px 10px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: C.font,
            }}
          >
            {showMetricInfo ? "Ocultar cálculo" : "¿De dónde salen Strain y VO2?"}
          </button>
        </div>
      }
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 20, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 320px", minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: toneColor(coach.tone), marginBottom: 6 }}>
            {coach.headline}
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.6, color: C.tx }}>
            {coach.summary}
          </div>

          {/* Señales detectadas */}
          {coach.signals.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
              {coach.signals.map((s, i) => (
                <span key={i} style={{
                  fontSize: 11, fontWeight: 600, padding: "4px 10px", borderRadius: 999,
                  background: T.card2, border: `1px solid ${C.bd}`, color: toneColor(s.tone),
                  fontVariantNumeric: "tabular-nums",
                }}>
                  {s.text}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Badges Strain Est. + VO2 Max */}
        <div style={{ display: "flex", gap: 10, flexShrink: 0, flexWrap: "wrap" }}>
          <div style={{
            background: T.card2, border: `1px solid ${C.bd}`, borderRadius: 14,
            padding: "12px 18px", textAlign: "center", minWidth: 106,
          }}>
            <div style={{ fontSize: 11, color: C.mu, fontWeight: 600 }}>Strain Est.</div>
            <div style={{ fontSize: 26, fontWeight: 700, color: T.blue, fontVariantNumeric: "tabular-nums", lineHeight: 1.1, marginTop: 4 }}>
              {coach.strain.value != null ? coach.strain.value.toFixed(1) : "—"}
            </div>
            <div style={{ fontSize: 11, color: C.mu, marginTop: 2 }}>{coach.strain.label} · /21</div>
          </div>

          <div style={{
            background: T.card2, border: `1px solid ${C.bd}`, borderRadius: 14,
            padding: "12px 18px", textAlign: "center", minWidth: 106,
          }}>
            <div style={{ fontSize: 11, color: C.mu, fontWeight: 600 }}>VO2 Max</div>
            <div style={{ fontSize: 26, fontWeight: 700, color: C.ok, fontVariantNumeric: "tabular-nums", lineHeight: 1.1, marginTop: 4 }}>
              {vo2Val != null ? vo2Val : "—"}
            </div>
            <div style={{ fontSize: 11, color: C.mu, marginTop: 2 }}>Garmin</div>
          </div>
        </div>
      </div>

      {showMetricInfo && (
        <div style={{
          marginTop: 14, padding: 12, borderRadius: 12, background: T.card2, border: `1px solid ${C.bd}`,
          fontSize: 12, color: C.mu, lineHeight: 1.55,
        }}>
          <div><b style={{ color: T.blue }}>Strain Est. (0–21):</b> estimación logarítmica estilo WHOOP calculada con tus datos reales de Garmin del día{coach.strain.breakdown ? ` (${coach.strain.breakdown})` : " (Training Load de actividades, minutos de intensidad, calorías activas y pasos)"}.</div>
          <div style={{ marginTop: 4 }}><b style={{ color: C.ok }}>VO2 Max:</b> viene directo de Garmin Connect (calculado por tu reloj con GPS + frecuencia cardíaca en tus carreras y partidos).</div>
        </div>
      )}

      {/* Tabs interactivos del Coach */}
      <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${C.bd}` }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {[
            ["training", "🏋️ Entrenamiento hoy"],
            ["nutrition", "🥗 Nutrición y agua"],
            ["sleep", "🌙 Plan de sueño"],
          ].map(([id, label]) => {
            const active = coachTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setCoachTab(id)}
                style={{
                  background: active ? T.accentDim : T.card2,
                  color: active ? T.accent : C.mu,
                  border: `1px solid ${active ? T.accent : C.bd}`,
                  borderRadius: 10, padding: "7px 14px", fontSize: 12, fontWeight: 600,
                  cursor: "pointer", fontFamily: C.font, transition: "all 0.15s",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {activeBullets.map((line, idx) => (
            <div key={idx} style={{
              fontSize: 13, lineHeight: 1.55, color: C.tx,
              padding: "10px 14px", borderRadius: 10, background: T.card2, border: `1px solid ${C.bd}`,
            }}>
              {line}
            </div>
          ))}
        </div>
      </div>
    </WhCard>
  );
}

function DashboardWhoop(props) {
  const { activeDayData: d, last7, allDayData = [], goals, setTab, activeDate, today, garminActivities, latestVo2Max, waterGoalMl, onAdjustWater, db = [], onQuickAddFood, bios = [], userHeight, onQuickLogWeight, onOpenBriefing, planConfig, planLogs = {}, hevySets = [], strLog = [], T } = props;
  const [detail, setDetail] = useState(false);
  const C = {
    card: T.card, tx: T.text, mu: T.muted, bd: T.border, font: T.font,
    ok: T.green || T.ok, mid: T.orange || T.mid, bad: T.red || T.bad,
    track: "rgba(128,140,170,0.22)",
  };
  const nf = (n) => Number(n).toLocaleString("en-US");
  const zone = (v, hi, lo) => (v == null ? C.mu : v >= hi ? C.ok : v >= lo ? C.mid : C.bad);
  const isToday = activeDate === today;
  const rec = d.recovery, score = d.score, bbMax = d.bodyBattery, bbCurrent = d.bodyBatteryLatest ?? d.bodyBattery, sl = d.sleep, steps = d.steps;
  const calIn = d.calIn || 0, calOut = d.calOut || 0, hasIn = calIn > 0;
  const balance = hasIn && calOut > 0 ? Math.round(calIn - calOut) : null;
  const STEPS_GOAL = d.stepGoal || 10000;
  const waterMl = d.hydrationMl || 0;
  const effectiveWaterGoal = d.hydrationGoalMl || waterGoalMl || 3000;
  const waterPct = effectiveWaterGoal > 0 ? waterMl / effectiveWaterGoal : 0;
  const waterCol = waterMl <= 0 ? C.mu : waterPct >= 1 ? C.ok : waterPct >= 0.6 ? T.blue : C.mid;
  const vo2Val = d.vo2Max ?? latestVo2Max?.value ?? null;

  const dayActivities = useMemo(
    () => (garminActivities || []).filter((a) => a.date === activeDate),
    [garminActivities, activeDate]
  );

  const planWeekInfo = useMemo(() => getPlanWeekInfo(activeDate, planConfig), [activeDate, planConfig]);
  const planWeekDays = useMemo(
    () => allDayData.filter((x) => x.date >= planWeekInfo.weekStart && x.date <= planWeekInfo.weekEnd),
    [allDayData, planWeekInfo.weekStart, planWeekInfo.weekEnd]
  );
  const planBiceps = useMemo(
    () => countWeeklyBicepsSets(hevySets, strLog, planWeekInfo.weekStart, planWeekInfo.weekEnd),
    [hevySets, strLog, planWeekInfo.weekStart, planWeekInfo.weekEnd]
  );
  const planGuardrails = useMemo(
    () => evaluatePlanAlerts({ day: d, weekDays: planWeekDays, today, dayGoals: goals, bicepsInfo: planBiceps, weekInfo: planWeekInfo, planConfig }),
    [d, planWeekDays, today, goals, planBiceps, planWeekInfo, planConfig]
  );
  const habitsDoneToday = useMemo(
    () => PLAN_HABITS.filter((h) => Boolean(planLogs?.[activeDate]?.habits?.[h.id])).length,
    [planLogs, activeDate]
  );

  const latestWeightKg = useMemo(() => {
    const valid = (bios || []).filter((b) => b && b.weight > 0).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const upTo = valid.filter((b) => b.date <= activeDate);
    const pick = upTo.length > 0 ? upTo[upTo.length - 1] : valid[valid.length - 1];
    return pick ? pick.weight : null;
  }, [bios, activeDate]);

  const coach = useMemo(
    () =>
      buildCoachAnalysis({
        day: d,
        goals,
        waterGoalMl,
        dayActivities,
        last7,
        latestVo2Max,
        latestWeightKg,
        isToday,
      }),
    [d, goals, waterGoalMl, dayActivities, last7, latestVo2Max, latestWeightKg, isToday]
  );

  const quickFoods = useMemo(() => (db || []).slice(0, 4), [db]);

  const dayLbl = (ds) => new Date(ds + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "");
  const sleepItems = last7.map((x) => ({ label: dayLbl(x.date), value: x.sleep || 0, text: x.sleep ? Number(x.sleep).toFixed(1) : "", color: zone(x.sleep, 7, 5.5), active: x.date === activeDate }));
  const recItems = last7.map((x) => ({ label: dayLbl(x.date), value: x.recovery || 0, text: x.recovery ? `${x.recovery}` : "", color: zone(x.recovery, 67, 34), active: x.date === activeDate }));
  const waterGoalL = (waterGoalMl || 3000) / 1000;
  const maxWaterL = Math.max(waterGoalL * 1.3, ...last7.map((x) => (x.hydrationMl || 0) / 1000), 3.5);
  const waterItems = last7.map((x) => {
    const l = (x.hydrationMl || 0) / 1000;
    const gL = (x.hydrationGoalMl || waterGoalMl || 3000) / 1000;
    return {
      label: dayLbl(x.date),
      value: l,
      text: l > 0 ? l.toFixed(1) : "",
      color: l >= gL ? C.ok : l >= gL * 0.6 ? T.blue : C.mid,
      active: x.date === activeDate,
    };
  });

  const macroCards = [
    { l: "Proteína", v: d.p || 0, g: goals.p || 180, c: C.ok },
    { l: "Carbos", v: d.c || 0, g: goals.c || 280, c: (d.c || 0) > (goals.c || 280) ? C.bad : T.blue },
    { l: "Grasas", v: d.g || 0, g: goals.g || 60, c: T.purple },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* 0. BARRA COMPACTA DEL PLAN DE 12 SEMANAS */}
      {planConfig && (
        <div
          onClick={() => setTab("plan")}
          style={{
            background: C.card, border: `1px solid ${planWeekInfo.isDeload ? `${C.mid}77` : C.bd}`,
            borderRadius: 14, padding: "12px 16px", cursor: "pointer",
            display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{
              fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999,
              background: T.accentDim, color: T.accent, border: `1px solid ${T.accent}55`,
            }}>
              {planWeekInfo.weekNum > 0 ? `Bloque ${planWeekInfo.blockNum} · ${planWeekInfo.blockName} · Sem ${planWeekInfo.weekNum}/12` : planWeekInfo.blockName}
            </span>
            {planWeekInfo.isDeload && (
              <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: `${C.mid}22`, color: C.mid }}>
                ⚡ Descarga
              </span>
            )}
            <span style={{ fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
              <b style={{ color: C.tx }}>{goals.dayTypeLabel || "Meta"}:</b> {nf(goals.cal)} kcal · {goals.p}P · {goals.c}C · {goals.g}G
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
            <span style={{ color: C.mu }}>Hábitos <b style={{ color: habitsDoneToday >= 6 ? C.ok : C.tx }}>{habitsDoneToday}/{PLAN_HABITS.length}</b></span>
            <span style={{ color: C.mu }}>Bíceps <b style={{ color: planBiceps.total >= 12 ? C.ok : T.blue }}>{planBiceps.total}/12–14</b></span>
            {planGuardrails.alerts.length > 0 ? (
              <span style={{ fontSize: 11, fontWeight: 700, color: C.mid, background: `${C.mid}1F`, padding: "3px 8px", borderRadius: 999 }}>
                ⚠ {planGuardrails.alerts.length} alerta{planGuardrails.alerts.length > 1 ? "s" : ""}
              </span>
            ) : (
              <span style={{ fontSize: 11, fontWeight: 700, color: C.ok }}>✓ Guardrails OK</span>
            )}
            <span style={{ fontSize: 12, fontWeight: 700, color: T.accent }}>Plan 12 sem →</span>
          </div>
        </div>
      )}

      {/* 1. 3 HERO RINGS CENTRADOS: RECUPERACIÓN · BATERÍA EN VIVO · SUEÑO */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <WhCard C={C} icon="heart" title="Recuperación" style={{ textAlign: "center" }}>
          <WhRing C={C} pct={rec != null ? rec / 100 : 0} color={zone(rec, 67, 34)} text={rec != null ? `${rec}%` : "—"} />
          <div style={{ fontSize: 12, color: C.mu, marginTop: 12, fontVariantNumeric: "tabular-nums" }}>
            HRV <b style={{ color: C.tx }}>{d.hrv ?? "—"} ms</b> · RHR <b style={{ color: C.tx }}>{d.rhr ?? "—"} lpm</b>
          </div>
        </WhCard>

        <WhCard
          C={C}
          icon="battery"
          title={
            <span style={{ color: T.blue, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: T.blue }} />
              Batería corporal{isToday && d.bodyBatteryLatest != null ? " · en vivo" : ""}
            </span>
          }
          style={{ textAlign: "center", border: `1px solid ${T.blue}55` }}
        >
          <WhRing C={C} pct={bbCurrent != null ? bbCurrent / 100 : 0} color={zone(bbCurrent, 67, 34)} text={bbCurrent != null ? `${bbCurrent}%` : "—"} />
          <div style={{ fontSize: 12, color: C.mu, marginTop: 12, fontVariantNumeric: "tabular-nums" }}>
            {d.bodyBatteryWake != null ? <>Despertar <b style={{ color: C.tx }}>{d.bodyBatteryWake}%</b> · </> : null}
            Máx <b style={{ color: C.tx }}>{bbMax ?? "—"}%</b>
            {d.bodyBatteryMin != null ? <> · Mín <b style={{ color: C.tx }}>{d.bodyBatteryMin}%</b></> : null}
          </div>
        </WhCard>

        <WhCard C={C} icon="moon" title="Sueño" style={{ textAlign: "center" }}>
          <WhRing C={C} pct={score != null ? score / 100 : 0} color={zone(score, 80, 60)} text={score != null ? `${score}%` : "—"} />
          <div style={{ fontSize: 12, color: C.mu, marginTop: 12, fontVariantNumeric: "tabular-nums" }}>
            {sl ? <><b style={{ color: C.tx }}>{fmtHM(sl, true)}</b>{d.sleepNeedMin ? ` · meta ${fmtMinHM(d.sleepNeedMin)}` : ""}{d.napMin > 0 ? ` · siesta ${d.napMin}m` : ""}</> : "Sin datos de sueño"}
          </div>
        </WhCard>
      </div>

      {/* 2. COACH INTERACTIVO + STRAIN EST. + VO2 MAX */}
      <InteractiveCoachCard C={C} coach={coach} vo2Val={vo2Val} isToday={isToday} onOpenBriefing={onOpenBriefing} T={T} />

      {/* 3. CURVA INTRADÍA REAL DE BATERÍA CORPORAL */}
      <BodyBatteryCurveCard C={C} d={d} isToday={isToday} T={T} />

      {/* 4. ALIMENTACIÓN & BALANCE + HIDRATACIÓN INTERACTIVA */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        <WhCard
          C={C}
          icon="food"
          title="Alimentación y Balance"
          right={
            <div style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
              <span style={{ fontSize: 11, color: C.mu }}>Quemadas Garmin: </span>
              <b style={{ fontSize: 13, color: T.blue }}>{calOut ? `${nf(calOut)} kcal` : "—"}</b>
            </div>
          }
        >
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            <div>
              <span style={{ fontSize: 32, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{hasIn ? nf(calIn) : "0"}</span>
              <span style={{ fontSize: 13, color: C.mu, marginLeft: 6, fontVariantNumeric: "tabular-nums" }}>/ {nf(goals.cal)} kcal</span>
            </div>
            {balance != null ? (
              <span style={{
                fontSize: 13, fontWeight: 700, padding: "4px 10px", borderRadius: 999,
                background: T.card2, border: `1px solid ${C.bd}`,
                color: balance < 0 ? C.ok : C.bad, fontVariantNumeric: "tabular-nums",
              }}>
                Balance {balance > 0 ? "+" : ""}{nf(balance)} kcal
              </span>
            ) : (
              <span style={{ fontSize: 12, color: C.mu }}>Te quedan {nf(Math.max(0, Math.round(goals.cal - calIn)))} kcal</span>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
            {macroCards.map((m) => (
              <div key={m.l} style={{ background: T.card2, border: `1px solid ${C.bd}`, borderRadius: 12, padding: "10px 12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
                  <span style={{ color: C.mu }}>{m.l}</span>
                  <span><b>{Math.round(m.v)}</b><span style={{ color: C.mu }}>/{m.g}g</span></span>
                </div>
                <div style={{ height: 6, borderRadius: 3, background: C.track, marginTop: 8, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.min(100, (m.v / (m.g || 1)) * 100)}%`, background: m.c, borderRadius: 3, transition: "width 0.35s ease" }} />
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.bd}`, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" onClick={() => setTab("nutricion")} style={{
              background: T.btn, color: T.btnt, border: "none", borderRadius: 10,
              padding: "7px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: C.font,
            }}>
              + Registrar comida
            </button>
            {quickFoods.map((f) => (
              <button key={f.id} type="button" onClick={() => onQuickAddFood && onQuickAddFood(activeDate, f)} style={{
                background: T.card2, color: C.tx, border: `1px solid ${C.bd}`, borderRadius: 10,
                padding: "6px 10px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: C.font,
              }}>
                + {f.name} ({f.p}p)
              </button>
            ))}
          </div>
        </WhCard>

        <WhCard
          C={C}
          icon="drop"
          title={`Hidratación${isToday ? " · en vivo" : ""}`}
          right={waterMl > 0 ? <span style={{ fontSize: 11, color: T.blue, fontWeight: 600 }}>{d.hydrationManual ? "Manual" : "Garmin"}</span> : null}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <WhRing C={C} size={90} sw={9} pct={waterPct} color={waterCol} text={`${Math.min(999, Math.round(waterPct * 100))}%`} />
            <div>
              <div style={{ fontSize: 30, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                {(waterMl / 1000).toFixed(2)}<span style={{ fontSize: 14, color: C.mu }}> L</span>
              </div>
              <div style={{ fontSize: 12, color: C.mu, fontVariantNumeric: "tabular-nums" }}>
                Meta: {(effectiveWaterGoal / 1000).toFixed(2)} L ({nf(effectiveWaterGoal)} ml)
              </div>
              <div style={{ fontSize: 12, color: waterMl >= effectiveWaterGoal ? C.ok : T.blue, marginTop: 4, fontWeight: 600 }}>
                {waterMl >= effectiveWaterGoal
                  ? "✓ Meta de hidratación cumplida"
                  : `Faltan ${nf(Math.max(0, effectiveWaterGoal - waterMl))} ml`}
              </div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 16 }}>
            {[
              ["+250 ml", 250],
              ["+500 ml", 500],
              ["+1 L", 1000],
              ["−250", -250],
            ].map(([lbl, delta]) => (
              <button
                key={lbl}
                type="button"
                disabled={delta < 0 && waterMl <= 0}
                onClick={() => onAdjustWater(activeDate, delta)}
                style={{
                  background: delta > 0 ? `${T.blue}1F` : T.card2,
                  color: delta > 0 ? T.blue : C.mu,
                  border: `1px solid ${delta > 0 ? `${T.blue}55` : C.bd}`,
                  borderRadius: 10, padding: "8px 6px", fontSize: 12, fontWeight: 700,
                  cursor: delta < 0 && waterMl <= 0 ? "not-allowed" : "pointer",
                  opacity: delta < 0 && waterMl <= 0 ? 0.45 : 1, fontFamily: C.font,
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
        </WhCard>
      </div>

      {/* 5. ETAPAS DE SUEÑO + ESFUERZO Y ESTRÉS */}
      <WhExtras C={C} d={d} isToday={isToday} />

      {/* 6. PESO Y COMPOSICIÓN + PASOS + CALORÍAS QUEMADAS */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
        <WeightDashboardCard
          C={C} bios={bios} activeDate={activeDate} userHeight={userHeight}
          onQuickLogWeight={onQuickLogWeight} onOpenBio={() => setTab("bio")} T={T}
        />

        <WhCard C={C} icon="steps" title={`Pasos${isToday ? " · parcial" : ""}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <WhRing C={C} size={84} sw={9} pct={steps ? steps / STEPS_GOAL : 0} color={zone(steps, STEPS_GOAL, 6000)} text="" />
            <div>
              <div style={{ fontSize: 28, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{steps ? nf(steps) : "—"}</div>
              <div style={{ fontSize: 12, color: C.mu }}>de {nf(STEPS_GOAL)}{d.distanceMeters ? ` · ${(d.distanceMeters / 1000).toFixed(1)} km` : ""}</div>
            </div>
          </div>
          {steps ? <div style={{ fontSize: 13, color: C.mu, marginTop: 14 }}>{steps >= STEPS_GOAL ? "✓ Meta cumplida." : `Faltan ${nf(STEPS_GOAL - steps)} para tu meta.`}</div> : null}
        </WhCard>

        <WhCard C={C} icon="flame" title="Calorías quemadas">
          <div style={{ fontSize: 34, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{calOut ? nf(calOut) : "—"}</div>
          <div style={{ fontSize: 12, color: C.mu, marginTop: 8 }}>{isToday ? "Parcial: el día aún no termina" : "Total del día"}</div>
          {d.calActive != null && d.calRest != null && <div style={{ fontSize: 12, color: C.mu, marginTop: 6 }}>Activas {nf(d.calActive)} · Reposo {nf(d.calRest)}</div>}
        </WhCard>
      </div>

      {/* 7. DETALLES GARMIN (HRV, FC, SPO2/VO2, ACTIVIDADES CON ZONAS FC) */}
      <WhGarminDetails C={C} d={d} dayActivities={dayActivities} latestVo2Max={latestVo2Max} T={T} />

      {/* 8. TENDENCIAS 7 DÍAS */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
        <WhCard C={C} icon="moon" title="Sueño · 7 días (meta 7.5 h)"><WhBars C={C} items={sleepItems} max={10} goal={7.5} /></WhCard>
        <WhCard C={C} icon="heart" title="Recuperación · 7 días"><WhBars C={C} items={recItems} max={100} /></WhCard>
        <WhCard C={C} icon="drop" title={`Hidratación · 7 días (meta ${waterGoalL.toFixed(1)} L)`}><WhBars C={C} items={waterItems} max={maxWaterL} goal={waterGoalL} /></WhCard>
      </div>

      <button onClick={() => setDetail((v) => !v)} style={{ alignSelf: "flex-start", background: "transparent", color: C.tx, border: `1px solid ${C.bd}`, borderRadius: 10, padding: "10px 16px", fontWeight: 600, cursor: "pointer", fontFamily: C.font }}>
        {detail ? "Ocultar detalle" : "Ver detalle completo"}
      </button>
      {detail && <Dashboard {...props} />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: DASHBOARD DETALLADO
// ─────────────────────────────────────────────────────────────────────────────
function Dashboard({ activeDayData, weekData = [], last7 = [], goals, program, plans, setPlans, activeDate, today, T }) {
  const st = mkS(T);
  const [editDay, setEditDay] = useState(null);
  const tip = (p) => <ChartTip {...p} T={T} />;

  const pCol = (v, g) => (v >= g ? T.green : v >= g * 0.8 ? T.accent : T.red);
  const bCol = (b) => (b < 0 ? T.green : b < 300 ? T.accent : T.red);
  const cCol = (v, g) => (v > g ? T.red : v > g * 0.85 ? T.accent : T.green);

  const actDayDow = PLAN_KEYS[new Date(activeDate + "T12:00:00").getDay() === 0 ? 6 : new Date(activeDate + "T12:00:00").getDay() - 1];

  const kpis = [
    { id: "Pwr", label: "Cal in", value: activeDayData.calIn ? fmtN(activeDayData.calIn) : "—", sub: `Tgt: ${fmtN(goals.cal)}`, color: T.accent },
    { id: "Sys", label: "Balance", value: activeDayData.calOut > 0 && activeDayData.calIn > 0 ? (activeDayData.balance > 0 ? `+${fmtN(activeDayData.balance)}` : fmtN(activeDayData.balance)) : "—", sub: activeDayData.balance < 0 ? "Déficit" : "Superávit", color: activeDayData.calOut > 0 && activeDayData.calIn > 0 ? bCol(activeDayData.balance) : T.muted },
    { id: "Mac", label: "Protein", value: activeDayData.p ? `${fmtN(Math.round(activeDayData.p))}g` : "—", sub: `Tgt: ${goals.p}g`, color: pCol(activeDayData.p, goals.p) },
    { id: "Mac", label: "Carbs", value: activeDayData.c ? `${fmtN(Math.round(activeDayData.c))}g` : "—", sub: `Max: ${goals.c}g`, color: cCol(activeDayData.c, goals.c) },
    { id: "Aer", label: "Cal out", value: activeDayData.calOut ? fmtN(activeDayData.calOut) : "—", sub: "Burned", color: T.blue },
    { id: "Aer", label: "Steps", value: activeDayData.steps ? fmtN(activeDayData.steps) : "—", sub: `Tgt: ${fmtN(activeDayData.stepGoal || 10000)}`, color: T.purple },
    { id: "Rec", label: "Recovery", value: activeDayData.recovery ? `${activeDayData.recovery}%` : "—", sub: `Zz: ${activeDayData.sleep ? fmtHM(activeDayData.sleep, true) : "—"} · Scr: ${activeDayData.score || "—"}%`, color: getRecoveryColor(activeDayData.recovery, T) || T.purple },
    { id: "Nrg", label: "Battery", value: activeDayData.bodyBattery ? `${activeDayData.bodyBattery}%` : "—", sub: "Energy", color: T.teal },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(140px,1fr))", gap: 10 }}>
        {kpis.map((k) => <KPICard key={k.label} {...k} T={T} />)}
      </div>

      <div style={{ ...st.card, padding: 0, overflowX: "auto" }}>
        <div style={{ padding: "16px 18px", borderBottom: `1px solid ${T.border}` }}>
          <SH title="📊 Championship progress (7 días)" right={<span style={{ fontSize: 12, color: T.muted, fontFamily: T.font }}>P:<span style={{ color: T.green }}>≥Tgt</span></span>} />
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 740, fontFamily: T.font }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${T.border}`, background: T.card2 }}>
              {[["Date", "l"], ["Out", "r"], ["In", "r"], ["Bal", "r"], ["Prot", "r"], ["Carb", "r"], ["Fat", "r"], ["Sleep", "r"], ["HRV", "r"], ["Rec", "r"], ["Batt", "r"], ["Steps", "r"]].map(([h, a]) => (
                <th key={h} style={{ padding: "10px 12px", color: T.muted, fontWeight: 600, textAlign: a === "r" ? "right" : "left" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weekData.slice(0, 7).map((d) => {
              const isT = d.date === activeDate, g = d.goals || DEFAULT_GOALS, bal = d.calIn - d.calOut, ho = d.calOut > 0;
              return (
                <tr key={d.date} style={{ borderBottom: `1px solid ${T.border}`, background: isT ? T.accentDim : "transparent", transition: "background 0.2s" }}>
                  <td style={{ padding: "12px 12px", fontWeight: isT ? 600 : 400, color: isT ? T.accent : T.text, whiteSpace: "nowrap" }}>
                    {isT && <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: T.accent, marginRight: 8, boxShadow: `0 0 8px ${T.accent}` }} />}
                    {d.date === today ? "Hoy" : d.date.slice(5)}
                  </td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: T.blue, fontVariantNumeric: "tabular-nums" }}>{ho ? fmtN(d.calOut) : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: T.accent, fontVariantNumeric: "tabular-nums" }}>{d.calIn ? fmtN(d.calIn) : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", fontWeight: 600, color: ho && d.calIn ? bCol(bal) : T.muted, fontVariantNumeric: "tabular-nums" }}>{ho && d.calIn ? (bal > 0 ? `+${fmtN(bal)}` : fmtN(bal)) : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: d.p ? pCol(d.p, g.p) : T.muted, fontVariantNumeric: "tabular-nums" }}>{d.p ? `${Math.round(d.p)}g` : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: d.c ? cCol(d.c, g.c) : T.muted, fontVariantNumeric: "tabular-nums" }}>{d.c ? `${Math.round(d.c)}g` : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: d.g ? T.purple : T.muted, fontVariantNumeric: "tabular-nums" }}>{d.g ? `${Math.round(d.g)}g` : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: T.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{d.sleep ? fmtHM(d.sleep, true) : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: T.text, fontVariantNumeric: "tabular-nums" }}>{d.hrv ? `${d.hrv}` : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: getRecoveryColor(d.recovery, T), fontVariantNumeric: "tabular-nums" }}>{d.recovery ? `${d.recovery}%` : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: T.teal, fontVariantNumeric: "tabular-nums" }}>{d.bodyBattery ? `${d.bodyBattery}%` : "—"}</td>
                  <td style={{ padding: "12px 12px", textAlign: "right", color: T.muted, fontVariantNumeric: "tabular-nums" }}>{d.steps ? fmtN(d.steps) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={st.g2}>
        <div style={st.card}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: T.green }}>🥩 Prot in vs target</div>
          {last7.filter((d) => d.calIn > 0).length >= 2 ? (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={last7} margin={{ top: 15, right: 4, bottom: 0, left: -22 }}>
                <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
                <YAxis tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} />
                <Tooltip content={tip} />
                <ReferenceLine y={goals.p} stroke={T.green} strokeDasharray="3 3" label={{ position: "top", value: `Tgt ${goals.p}g`, fill: T.green, fontSize: 12, fontFamily: T.font }} />
                <Bar dataKey="p" name="Proteína" radius={[4, 4, 0, 0]} barSize={16}>
                  {last7.map((d, i) => <Cell key={i} fill={d.p >= goals.p ? T.green : T.border} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <Placeholder msg="Insufficient telemetry" T={T} />}
        </div>

        <div style={st.card}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: T.accent }}>
            ⚖️ Caloric delta <span style={{ color: T.green, fontSize: 12, fontWeight: 400 }}>[↓ quemado {">"} consumido]</span>
          </div>
          {last7.filter((d) => d.calOut > 0 && d.calIn > 0).length >= 2 ? (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={last7.filter((d) => d.calOut > 0 && d.calIn > 0)} margin={{ top: 15, right: 4, bottom: 0, left: -22 }}>
                <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
                <YAxis tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} />
                <Tooltip content={tip} />
                <ReferenceLine y={0} stroke={T.text} strokeWidth={1} />
                <Bar dataKey="balance" name="Balance" radius={[4, 4, 0, 0]} barSize={16}>
                  {last7.filter((d) => d.calOut > 0 && d.calIn > 0).map((d, i) => (
                    <Cell key={i} fill={d.balance < 0 ? T.green : T.red} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <Placeholder msg="Insufficient telemetry" T={T} />}
        </div>
      </div>

      <div style={st.card}>
        <SH title={<>🗓️ Weekly setup · <span style={{ color: T.accent }}>{program}</span></>}
          right={<span style={{ fontSize: 12, color: T.muted, fontFamily: T.font }}>Click para editar</span>} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(100px,1fr))", gap: 8 }}>
          {PLAN_KEYS.map((day) => {
            const label = plans[program]?.[day] || "—", isT = day === actDayDow, isR = label.includes("Descanso");
            return (
              <div key={day} onClick={() => setEditDay(day)} style={{ background: isT ? T.accentDim : T.card2, border: `1px solid ${isT ? T.accent : T.border}`, borderRadius: 8, padding: "12px 10px", textAlign: "center", cursor: "pointer", transition: "all 0.2s" }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: isT ? T.accent : T.muted, marginBottom: 8, fontFamily: T.font }}>{DAY_FULL_ES[day]}</div>
                {editDay === day ? (
                  <input autoFocus value={plans[program]?.[day] || ""}
                    onChange={(e) => setPlans((p) => ({ ...p, [program]: { ...p[program], [day]: e.target.value } }))}
                    onBlur={() => setEditDay(null)}
                    onKeyDown={(e) => e.key === "Enter" && setEditDay(null)}
                    style={{ background: "transparent", border: "none", outline: "none", fontSize: 13, textAlign: "center", color: T.text, width: "100%", fontFamily: T.font }} />
                ) : (
                  <div style={{ fontSize: 13, fontWeight: 600, color: isR ? T.muted : T.text, lineHeight: 1.4 }}>{label}</div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: RECAP (CORREGIDO: EXCLUYE HOY DE INGESTA/GASTO/MACROS PARCIALES)
// ─────────────────────────────────────────────────────────────────────────────
function Recap({ allDayData = [], bios = [], setHL, setBios, today, userHeight, onOpenBriefing, planConfig, T }) {
  const st = mkS(T);
  const [expanded, setExpanded] = useState(new Set());
  const [selectedMonth, setSelectedMonth] = useState("all");
  const [viewMode, setViewMode] = useState("Todo");
  const [copyStatus, setCopyStatus] = useState("idle");
  const [editDate, setEditDate] = useState(null);
  const [editForm, setEditForm] = useState({});

  const toggle = (wk) =>
    setExpanded((prev) => {
      const s = new Set(prev);
      s.has(wk) ? s.delete(wk) : s.add(wk);
      return s;
    });

  const weeklyStats = useMemo(() => {
    const combined = {};
    allDayData.forEach((d) => { combined[d.date] = { ...d }; });
    bios.forEach((b) => {
      if (!combined[b.date]) combined[b.date] = { date: b.date };
      combined[b.date].weight = b.weight;
      combined[b.date].fat = b.fat;
      combined[b.date].muscle = b.muscle;
    });

    const groups = {};
    Object.values(combined).forEach((d) => {
      const wk = getWeekStart(d.date);
      if (!groups[wk]) {
        groups[wk] = {
          week: wk,
          days: [],
          closedDays: 0,
          calInSum: 0, calInDays: 0,
          calOutSum: 0, calOutDays: 0,
          pSum: 0, cSum: 0, gSum: 0, macroDays: 0,
          recSum: 0, recDays: 0,
          bbSum: 0, bbDays: 0,
          sleepSum: 0, sleepDays: 0,
          hrvSum: 0, hrvDays: 0,
          waterSum: 0, waterDays: 0,
          weightSum: 0, weightDays: 0,
          fatSum: 0, fatDays: 0,
          muscleSum: 0, muscleDays: 0,
        };
      }

      groups[wk].days.push(d);
      const isToday = d.date === today;

      // Exclude today from partial-day intake/burn/macros averages
      if (!isToday) {
        if (d.date < today) groups[wk].closedDays++;
        if (d.calIn > 0) {
          groups[wk].calInSum += d.calIn;
          groups[wk].calInDays++;
          groups[wk].pSum += d.p || 0;
          groups[wk].cSum += d.c || 0;
          groups[wk].gSum += d.g || 0;
          groups[wk].macroDays++;
        }
        if (d.calOut > 0) {
          groups[wk].calOutSum += d.calOut;
          groups[wk].calOutDays++;
        }
        if (d.hydrationMl > 0) {
          groups[wk].waterSum += d.hydrationMl;
          groups[wk].waterDays++;
        }
      }

      if (d.recovery > 0) { groups[wk].recSum += d.recovery; groups[wk].recDays++; }
      if (d.bodyBattery > 0) { groups[wk].bbSum += d.bodyBattery; groups[wk].bbDays++; }
      if (d.sleep > 0) { groups[wk].sleepSum += d.sleep; groups[wk].sleepDays++; }
      if (d.hrv > 0) { groups[wk].hrvSum += d.hrv; groups[wk].hrvDays++; }
      if (d.weight > 0) { groups[wk].weightSum += d.weight; groups[wk].weightDays++; }
      if (d.fat > 0) { groups[wk].fatSum += d.fat; groups[wk].fatDays++; }
      if (d.muscle > 0) { groups[wk].muscleSum += d.muscle; groups[wk].muscleDays++; }
    });

    return Object.values(groups)
      .sort((a, b) => b.week.localeCompare(a.week))
      .map((g) => {
        const avgCalIn = g.calInDays ? g.calInSum / g.calInDays : 0;
        const avgCalOut = g.calOutDays ? g.calOutSum / g.calOutDays : 0;
        return {
          week: g.week,
          days: g.days.sort((a, b) => b.date.localeCompare(a.date)),
          weight: g.weightDays ? g.weightSum / g.weightDays : null,
          fat: g.fatDays ? g.fatSum / g.fatDays : null,
          muscle: g.muscleDays ? g.muscleSum / g.muscleDays : null,
          sleep: g.sleepDays ? g.sleepSum / g.sleepDays : null,
          hrv: g.hrvDays ? g.hrvSum / g.hrvDays : null,
          recovery: g.recDays ? g.recSum / g.recDays : null,
          bodyBattery: g.bbDays ? g.bbSum / g.bbDays : null,
          hydrationMl: g.waterDays ? g.waterSum / g.waterDays : null,
          calIn: avgCalIn,
          calOut: avgCalOut,
          balance: avgCalIn > 0 && avgCalOut > 0 ? avgCalIn - avgCalOut : null,
          balanceReliable: g.closedDays === 0 ? true : g.calInDays >= g.closedDays,
          foodDays: g.calInDays,
          closedDays: g.closedDays,
          planInfo: getPlanWeekInfo(g.week, planConfig),
          p: g.macroDays ? g.pSum / g.macroDays : 0,
          c: g.macroDays ? g.cSum / g.macroDays : 0,
          g: g.macroDays ? g.gSum / g.macroDays : 0,
        };
      });
  }, [allDayData, bios, today, planConfig]);

  const availableMonths = useMemo(() => {
    const m = new Set(weeklyStats.map((w) => w.week.slice(0, 7)));
    return [...m].sort().reverse();
  }, [weeklyStats]);

  const filteredStats = useMemo(() => {
    if (selectedMonth === "all") return weeklyStats;
    if (selectedMonth === "plan12") return weeklyStats.filter((w) => w.planInfo?.inPlan);
    return weeklyStats.filter((w) => w.week.startsWith(selectedMonth));
  }, [weeklyStats, selectedMonth]);

  const activeCols = useMemo(() => {
    const balCol = (b) => (b < 0 ? T.green : b < 300 ? T.accent : T.red);
    const defs = [
      { id: "focus", label: "Focus", view: "all", isDaily: true, fmt: (v) => (v?.length ? v.join(", ") : "—"), color: T.accent },
      { id: "weight", label: "Weight", view: "Cuerpo", fmt: (v) => (v ? v.toFixed(1) + " kg" : "—"), color: T.accent },
      { id: "fat", label: "Fat %", view: "Cuerpo", fmt: (v) => (v ? v.toFixed(1) + "%" : "—"), color: T.red },
      { id: "muscle", label: "Musc", view: "Cuerpo", fmt: (v) => (v ? v.toFixed(1) + " kg" : "—"), color: T.green },
      { id: "sleep", label: "Sleep", view: "Salud", fmt: (v) => (v ? fmtHM(v, true) : "—"), color: T.purple },
      { id: "hrv", label: "HRV", view: "Salud", fmt: (v) => (v ? Math.round(v) + " ms" : "—"), color: T.text },
      { id: "recovery", label: "Rec %", view: "Salud", fmt: (v) => (v ? Math.round(v) + "%" : "—"), colorFn: (v) => getRecoveryColor(v, T) },
      { id: "bodyBattery", label: "Batt %", view: "Salud", fmt: (v) => (v ? Math.round(v) + "%" : "—"), color: T.teal },
      { id: "hydrationMl", label: "Agua", view: ["Salud", "Alimentación"], fmt: (v) => (v ? (v / 1000).toFixed(1) + " L" : "—"), color: "#7FA8D1" },
      { id: "calIn", label: "In", view: "Alimentación", fmt: (v) => (v ? fmtN(Math.round(v)) : "—"), color: T.accent },
      { id: "calOut", label: "Out", view: ["Salud", "Alimentación"], fmt: (v) => (v ? fmtN(Math.round(v)) : "—"), color: T.blue },
      { id: "balance", label: "Bal", view: "Alimentación", fmt: (v) => (v ? (v > 0 ? "+" : "") + fmtN(Math.round(v)) : "—"), colorFn: (v) => (v ? balCol(v) : T.muted) },
      { id: "p", label: "Prot", view: "Alimentación", fmt: (v) => (v ? Math.round(v) + "g" : "—"), color: T.green },
      { id: "c", label: "Carb", view: "Alimentación", fmt: (v) => (v ? Math.round(v) + "g" : "—"), color: T.blue },
      { id: "g", label: "Fat (g)", view: "Alimentación", fmt: (v) => (v ? Math.round(v) + "g" : "—"), color: T.purple },
    ];
    return defs.filter((c) => {
      const inView = viewMode === "Todo" || c.view === "all" || (Array.isArray(c.view) ? c.view.includes(viewMode) : c.view === viewMode);
      if (!inView) return false;
      return filteredStats.some((w) => w[c.id] != null || (w.days && w.days.some((d) => d[c.id] != null)));
    });
  }, [viewMode, filteredStats, T]);

  const handleCopy = async () => {
    const todayStr = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
    const filterStr = selectedMonth === "all" ? "Todos" : fmtMonth(selectedMonth);

    let md = `Resumen semanal · copiado el ${todayStr} · filtro: ${filterStr} · vista: ${viewMode}\n`;
    md += `Evolución y seguimiento de métricas semanales.\n`;
    md += `Nota: hoy (si está en la semana en curso) no se cuenta en ingesta, gasto ni macros porque el día no terminó.\n\n`;

    const headers = ["Semana/Día", ...activeCols.map((c) => c.label)];
    md += `| ${headers.join(" | ")} |\n`;
    md += `| ${headers.map(() => "---").join(" | ")} |\n`;

    filteredStats.forEach((w, i) => {
      const prev = filteredStats[i + 1];
      const row = [`▶ ${fmtWeek(w.week)}`];

      activeCols.forEach((c) => {
        if (c.isDaily) { row.push("—"); return; }
        let valStr = c.fmt(w[c.id]).replace(/&nbsp;/g, " ");
        if (prev && w[c.id] != null && prev[c.id] != null && typeof w[c.id] === "number") {
          const diff = w[c.id] - prev[c.id];
          if (Math.abs(diff) >= (c.id === "sleep" ? 0.01 : 0.1)) {
            let diffStr;
            if (c.id === "sleep") {
              const h = Math.abs(diff);
              const mm = Math.round((h * 60) % 60);
              const hh = Math.floor(h);
              diffStr = hh > 0 ? `${hh}h ${mm}m` : `${mm}m`;
            } else if (c.id === "weight" || c.id === "fat" || c.id === "muscle") {
              diffStr = Math.abs(diff).toFixed(1);
            } else {
              diffStr = Math.round(Math.abs(diff)).toString();
            }
            valStr += ` (${diff > 0 ? "↑" : "↓"} ${diffStr})`;
          }
        }
        row.push(valStr);
      });
      md += `| ${row.join(" | ")} |\n`;

      if (expanded.has(w.week)) {
        w.days.forEach((d) => {
          const dRow = [`  ${d.date}`];
          activeCols.forEach((c) => dRow.push(c.fmt(d[c.id]).replace(/&nbsp;/g, " ")));
          md += `| ${dRow.join(" | ")} |\n`;
        });
      }
    });

    try {
      await navigator.clipboard.writeText(md);
      setCopyStatus("copied");
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = md;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try { document.execCommand("copy"); setCopyStatus("copied"); } catch { setCopyStatus("error"); }
      textArea.remove();
    }
    setTimeout(() => setCopyStatus("idle"), 2000);
  };

  const handleSaveEdit = () => {
    setHL((prev) => {
      const i = prev.findIndex((x) => x.date === editDate);
      const existing = i >= 0 ? prev[i] : { date: editDate };
      const entry = {
        ...existing,
        sleep: +editForm.sleep || null,
        score: +editForm.score || null,
        hrv: +editForm.hrv || existing.hrv || null,
        rhr: +editForm.rhr || existing.rhr || null,
        recovery: +editForm.recovery || null,
        bodyBattery: +editForm.bodyBattery || null,
        calOut: +editForm.calOut || 0,
        calIn: +editForm.calIn || 0,
        steps: +editForm.steps || null,
        ...(editForm.hydrationMl !== "" ? { hydrationMl: +editForm.hydrationMl || 0, hydrationManual: true } : {}),
      };
      if (i >= 0) { const u = [...prev]; u[i] = entry; return u; }
      return [...prev, entry];
    });

    if (editForm.weight || editForm.fat || editForm.muscle) {
      setBios((prev) => {
        const i = prev.findIndex((x) => x.date === editDate);
        const existing = i >= 0 ? prev[i] : { date: editDate, id: uid(), height: userHeight };
        const entry = {
          ...existing,
          weight: +editForm.weight || null,
          fat: +editForm.fat || null,
          muscle: +editForm.muscle || null,
        };
        entry.imc = entry.weight ? calcIMC(entry.weight, entry.height || userHeight) : null;
        if (i >= 0) { const u = [...prev]; u[i] = entry; return u; }
        return [...prev, entry];
      });
    }
    setEditDate(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ ...st.card, padding: 0, overflow: "hidden", display: "flex", flexDirection: "column", maxHeight: "75vh" }}>
        <div style={{ padding: "16px 18px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 16, borderBottom: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", gap: 8, overflowX: "auto", flex: 1 }}>
            <button onClick={() => setSelectedMonth("all")} style={st.ghost(selectedMonth === "all")}>Todos</button>
            <button onClick={() => setSelectedMonth("plan12")} style={st.ghost(selectedMonth === "plan12")}>🎯 Plan 12 sem</button>
            {availableMonths.map((m) => (
              <button key={m} onClick={() => setSelectedMonth(m)} style={st.ghost(selectedMonth === m)}>
                {fmtMonth(m)}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ display: "flex", background: T.card2, borderRadius: 6, padding: 4, border: `1px solid ${T.border}` }}>
              {["Todo", "Salud", "Alimentación", "Cuerpo"].map((v) => (
                <button key={v} onClick={() => setViewMode(v)} style={{
                  background: viewMode === v ? T.card : "transparent",
                  color: viewMode === v ? T.accent : T.muted,
                  borderRadius: 4, padding: "6px 12px", fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer", transition: "all 0.2s"
                }}>
                  {v}
                </button>
              ))}
            </div>

            <button onClick={handleCopy} style={{ ...st.btnSm, display: "flex", alignItems: "center", gap: 6, background: copyStatus === "copied" ? T.green : T.card3, color: copyStatus === "copied" ? T.btnt : T.text, transition: "all 0.2s" }}>
              {copyStatus === "copied" ? <Check size={16} strokeWidth={2} /> : <Copy size={16} strokeWidth={1.5} />}
              {copyStatus === "copied" ? "Copiado" : copyStatus === "error" ? "Error" : "Copiar tabla"}
            </button>
            {onOpenBriefing && (
              <button type="button" onClick={onOpenBriefing} style={{ ...st.btnSm, display: "flex", alignItems: "center", gap: 6, background: T.accentDim, color: T.accent, border: `1px solid ${T.accent}` }}>
                <FileText size={15} />
                <span>Briefing completo IA</span>
              </button>
            )}
          </div>
        </div>

        <div style={{ flex: 1, overflowX: "auto", overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: "max-content", fontFamily: T.font }}>
            <thead>
              <tr>
                <th style={{ position: "sticky", top: 0, zIndex: 10, background: T.card2, padding: "10px 12px", color: T.muted, fontWeight: 600, textAlign: "left", borderBottom: `1px solid ${T.border}` }}>
                  Week / Day
                </th>
                {activeCols.map((c) => (
                  <th key={c.id} style={{ position: "sticky", top: 0, zIndex: 10, background: T.card2, padding: "10px 8px", color: T.muted, fontWeight: 600, textAlign: c.id === "focus" ? "left" : "right", borderBottom: `1px solid ${T.border}` }}>
                    {c.label}
                  </th>
                ))}
                <th style={{ position: "sticky", top: 0, zIndex: 10, background: T.card2, padding: "10px 8px", borderBottom: `1px solid ${T.border}` }}></th>
              </tr>
            </thead>
            <tbody>
              {filteredStats.map((w) => {
                const isOpen = expanded.has(w.week);
                return (
                  <React.Fragment key={w.week}>
                    <tr onClick={() => toggle(w.week)} style={{ borderBottom: `1px solid ${T.border}`, background: isOpen ? T.card3 : "transparent", cursor: "pointer", transition: "background 0.2s" }}>
                      <td style={{ padding: "12px 12px", textAlign: "left", fontWeight: 600, color: T.accent, whiteSpace: "nowrap" }}>
                        {isOpen ? "▼" : "▶"} {fmtWeek(w.week)}
                        {w.planInfo?.shortTag && (
                          <span style={{
                            marginLeft: 8, fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999,
                            background: w.planInfo.isDeload ? `${T.orange}22` : T.accentDim,
                            color: w.planInfo.isDeload ? T.orange : T.accent,
                          }}>
                            {w.planInfo.shortTag}
                          </span>
                        )}
                      </td>
                      {activeCols.map((c) => (
                        <td key={c.id} style={{ padding: "12px 8px", textAlign: c.id === "focus" ? "left" : "right", color: c.colorFn ? c.colorFn(w[c.id]) : c.color, fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: c.id === "sleep" ? "nowrap" : "normal" }}>
                          {c.isDaily ? "—" : c.fmt(w[c.id])}
                          {c.id === "balance" && w.balance != null && !w.balanceReliable && (
                            <span title={`Balance parcial: solo ${w.foodDays}/${w.closedDays} días cerrados con comidas`} style={{ color: T.orange, marginLeft: 4, fontSize: 11 }}>⚠</span>
                          )}
                        </td>
                      ))}
                      <td></td>
                    </tr>

                    {isOpen && w.days.map((d) => {
                      if (editDate === d.date) {
                        return (
                          <tr key={`${d.date}-edit`}>
                            <td colSpan={activeCols.length + 2} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                              <EditRow
                                fields={[
                                  { k: "weight", l: "Peso (kg)", t: "number", step: "0.1" },
                                  { k: "fat", l: "Grasa %", t: "number", step: "0.1" },
                                  { k: "muscle", l: "Musc (kg)", t: "number", step: "0.1" },
                                  { k: "sleep", l: "Sueño (h)", step: "0.01", t: "number" },
                                  { k: "score", l: "Score %", t: "number" },
                                  { k: "hrv", l: "HRV (ms)", t: "number" },
                                  { k: "rhr", l: "RHR (lpm)", t: "number" },
                                  { k: "recovery", l: "Rec %", t: "number" },
                                  { k: "bodyBattery", l: "Batt %", t: "number" },
                                  { k: "calIn", l: "Cal In", t: "number" },
                                  { k: "calOut", l: "Cal Out", t: "number" },
                                  { k: "steps", l: "Pasos", t: "number" },
                                  { k: "hydrationMl", l: "Agua (ml)", t: "number" },
                                ]}
                                vals={editForm}
                                onChange={(k, v) => setEditForm((p) => ({ ...p, [k]: v }))}
                                onSave={handleSaveEdit}
                                onCancel={() => setEditDate(null)}
                                T={T}
                              />
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={d.date} style={{ borderBottom: `1px solid ${T.border}`, background: T.card2, fontSize: 12 }}>
                          <td style={{ padding: "8px 12px 8px 24px", textAlign: "left", color: T.text, fontVariantNumeric: "tabular-nums" }}>{d.date}</td>
                          {activeCols.map((c) => (
                            <td key={c.id} style={{ padding: "8px 8px", textAlign: c.id === "focus" ? "left" : "right", color: c.id === "focus" ? T.accent : c.colorFn ? c.colorFn(d[c.id]) : T.text, fontVariantNumeric: "tabular-nums", whiteSpace: c.id === "sleep" ? "nowrap" : "normal", fontSize: c.id === "focus" ? 11 : 12 }}>
                              {c.fmt(d[c.id])}
                            </td>
                          ))}
                          <td style={{ padding: "8px 8px", textAlign: "center" }}>
                            <div style={{ display: "flex", gap: 4 }}>
                              <button style={st.icon()} onClick={(e) => {
                                e.stopPropagation();
                                setEditDate(d.date);
                                setEditForm({
                                  weight: d.weight || "", fat: d.fat || "", muscle: d.muscle || "",
                                  sleep: d.sleep || "", score: d.score || "", hrv: d.hrv || "", rhr: d.rhr || "",
                                  recovery: d.recovery || "", bodyBattery: d.bodyBattery || "", calIn: d.calIn || "", calOut: d.calOut || "", steps: d.steps || "", hydrationMl: d.hydrationMl || "",
                                });
                              }}>
                                <EditIcon color={T.accent} />
                              </button>
                              <button style={st.icon()} onClick={(e) => {
                                e.stopPropagation();
                                if (window.confirm("¿Eliminar registro de este día?")) {
                                  setHL((p) => p.filter((x) => x.date !== d.date));
                                  setBios((p) => p.filter((x) => x.date !== d.date));
                                }
                              }}>
                                <DeleteIcon color={T.red} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: CALENDARIO
// ─────────────────────────────────────────────────────────────────────────────
function Calendario({ allDayData = [], activeDate, setActiveDate, today, T }) {
  const st = mkS(T);
  const [view, setView] = useState("month");

  const [navDate, setNavDate] = useState(() => {
    const d = new Date(activeDate + "T12:00:00");
    d.setDate(1);
    return d;
  });
  const [prevActiveMonth, setPrevActiveMonth] = useState(() => activeDate.slice(0, 7));
  if (activeDate.slice(0, 7) !== prevActiveMonth) {
    setPrevActiveMonth(activeDate.slice(0, 7));
    const next = new Date(activeDate + "T12:00:00");
    next.setDate(1);
    setNavDate(next);
  }

  const year = navDate.getFullYear();
  const month = navDate.getMonth();

  const prevPeriod = () => {
    const d = new Date(navDate);
    if (view === "year") d.setFullYear(year - 1);
    else d.setMonth(month - 1);
    setNavDate(d);
  };
  const nextPeriod = () => {
    const d = new Date(navDate);
    if (view === "year") d.setFullYear(year + 1);
    else d.setMonth(month + 1);
    setNavDate(d);
  };

  const monthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
  const monthData = allDayData.filter((d) => d.date.startsWith(monthStr));

  const avgCalIn = monthData.filter((d) => d.calIn > 0).reduce((s, d) => s + d.calIn, 0) / (monthData.filter((d) => d.calIn > 0).length || 1);
  const avgCalOut = monthData.filter((d) => d.calOut > 0).reduce((s, d) => s + d.calOut, 0) / (monthData.filter((d) => d.calOut > 0).length || 1);
  const avgSleep = monthData.filter((d) => d.sleep > 0).reduce((s, d) => s + d.sleep, 0) / (monthData.filter((d) => d.sleep > 0).length || 1);
  const avgScore = monthData.filter((d) => d.score > 0).reduce((s, d) => s + d.score, 0) / (monthData.filter((d) => d.score > 0).length || 1);
  const selectedDayData = monthData.find((d) => d.date === activeDate) || { calIn: 0, calOut: 0, p: 0, c: 0, sleep: 0, score: 0, recovery: 0, hrv: 0, rhr: 0 };
  const isSelectedDayInMonth = activeDate.startsWith(monthStr);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const startPad = firstDay === 0 ? 6 : firstDay - 1;
  const daysGrid = Array.from({ length: startPad + daysInMonth }, (_, i) => {
    if (i < startPad) return null;
    const d = i - startPad + 1;
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const data = monthData.find((x) => x.date === dateStr);
    return { d, dateStr, data };
  });

  const weekDates = getCurrentWeekDates(activeDate);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", background: T.card2, borderRadius: 6, padding: 4, border: `1px solid ${T.border}` }}>
          {["semana", "mes", "año"].map((v) => {
            const val = v === "semana" ? "week" : v === "mes" ? "month" : "year";
            return (
              <button key={v} onClick={() => setView(val)}
                style={{
                  background: view === val ? T.card : "transparent",
                  color: view === val ? T.accent : T.muted,
                  borderRadius: 4, padding: "6px 16px", fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer",
                  fontFamily: T.font, transition: "all 0.2s"
                }}>
                {v.charAt(0).toUpperCase() + v.slice(1)}
              </button>
            );
          })}
        </div>

        {(view === "month" || view === "year") && (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button style={{ ...st.icon(T.text), background: T.card, padding: "8px 14px", border: `1px solid ${T.border}`, transition: "all 0.15s" }} onClick={prevPeriod}>◀</button>
            <div style={{ fontSize: 16, fontWeight: 600, color: T.text, minWidth: 120, textAlign: "center", fontFamily: T.font }}>
              {view === "year" ? year : new Date(year, month, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" })}
            </div>
            <button style={{ ...st.icon(T.text), background: T.card, padding: "8px 14px", border: `1px solid ${T.border}`, transition: "all 0.15s" }} onClick={nextPeriod}>▶</button>
          </div>
        )}
      </div>

      <div style={st.g2}>
        <div style={{ ...st.card, padding: "24px 20px" }}>
          {view === "year" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
              {Array.from({ length: 12 }, (_, i) => {
                const mDate = new Date(year, i, 1);
                const isCurrentMonth = mDate.getMonth() === new Date().getMonth() && mDate.getFullYear() === new Date().getFullYear();
                return (
                  <button key={i} onClick={() => { setNavDate(mDate); setView("month"); }}
                    style={{
                      background: isCurrentMonth ? T.accentDim : T.card2,
                      border: `1px solid ${isCurrentMonth ? T.accent : T.border}`,
                      borderRadius: 6, padding: "20px 10px",
                      color: isCurrentMonth ? T.accent : T.text,
                      fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: T.font, transition: "all 0.15s"
                    }}>
                    {mDate.toLocaleDateString("es-ES", { month: "short" })}
                  </button>
                );
              })}
            </div>
          )}

          {view === "month" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, textAlign: "center" }}>
              {["L", "M", "X", "J", "V", "S", "D"].map((d) => (
                <div key={d} style={{ fontSize: 12, fontWeight: 600, color: T.muted, marginBottom: 8, fontFamily: T.font }}>{d}</div>
              ))}
              {daysGrid.map((day, i) => {
                if (!day) return <div key={`pad-${i}`} />;
                const isToday = day.dateStr === today;
                const isSelected = day.dateStr === activeDate;
                const hasData = day.data && (day.data.calIn > 0 || day.data.calOut > 0 || day.data.sleep > 0);
                const recoveryColor = day.data?.recovery ? getRecoveryColor(day.data.recovery, T) : null;

                return (
                  <button key={day.dateStr} onClick={() => setActiveDate(day.dateStr)}
                    style={{
                      background: isSelected ? T.accent : recoveryColor ? `${recoveryColor}18` : hasData ? T.card2 : "transparent",
                      border: `1px solid ${isSelected ? T.accent : recoveryColor ? recoveryColor : isToday ? T.muted : "transparent"}`,
                      borderRadius: 6, aspectRatio: "1/1", display: "flex", flexDirection: "column",
                      alignItems: "center", justifyContent: "center", cursor: "pointer",
                      color: isSelected ? T.btnt : recoveryColor ? recoveryColor : T.text, fontFamily: T.font, transition: "all 0.15s", padding: 0
                    }}>
                    <span style={{ fontSize: 14, fontWeight: isToday || isSelected ? 600 : 400, fontVariantNumeric: "tabular-nums" }}>{day.d}</span>
                  </button>
                );
              })}
            </div>
          )}

          {view === "week" && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              {weekDates.map((dateStr) => {
                const mDate = new Date(dateStr + "T12:00:00");
                const isSelected = dateStr === activeDate;
                const isToday = dateStr === today;
                return (
                  <button key={dateStr} onClick={() => setActiveDate(dateStr)}
                    style={{
                      flex: 1, margin: "0 4px", padding: "16px 0",
                      background: isSelected ? T.accent : T.card2,
                      border: `1px solid ${isSelected ? T.accent : isToday ? T.muted : T.border}`,
                      borderRadius: 6, display: "flex", flexDirection: "column",
                      alignItems: "center", cursor: "pointer", color: isSelected ? T.btnt : T.text,
                      fontFamily: T.font, transition: "all 0.15s"
                    }}>
                    <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.8 }}>{mDate.toLocaleDateString("es-ES", { weekday: "short" })}</span>
                    <span style={{ fontSize: 22, fontWeight: 600, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{mDate.getDate()}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {(isSelectedDayInMonth || view === "week") && (
            <div style={{ ...st.card2, border: `1px solid ${T.accentDim}`, padding: 20 }}>
              <SH title={`📌 Telemetría: ${activeDate === today ? "Hoy" : activeDate}`} />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
                <div>
                  <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>Cal out</div>
                  <div style={{ fontSize: 22, fontWeight: 600, color: T.blue, fontVariantNumeric: "tabular-nums" }}>{selectedDayData.calOut ? fmtN(selectedDayData.calOut) : "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>Cal in</div>
                  <div style={{ fontSize: 22, fontWeight: 600, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{selectedDayData.calIn ? fmtN(selectedDayData.calIn) : "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>Recovery</div>
                  <div style={{ fontSize: 22, fontWeight: 600, color: getRecoveryColor(selectedDayData.recovery, T), fontVariantNumeric: "tabular-nums" }}>{selectedDayData.recovery ? `${selectedDayData.recovery}%` : "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>Sleep</div>
                  <div style={{ fontSize: 22, fontWeight: 600, color: T.purple, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{selectedDayData.sleep ? fmtHM(selectedDayData.sleep, true) : "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>HRV / RHR</div>
                  <div style={{ fontSize: 20, fontWeight: 600, color: T.text, fontVariantNumeric: "tabular-nums" }}>
                    {selectedDayData.hrv ? `${selectedDayData.hrv} ms` : "—"} · {selectedDayData.rhr ? `${selectedDayData.rhr} lpm` : "—"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>Score</div>
                  <div style={{ fontSize: 22, fontWeight: 600, color: T.teal, fontVariantNumeric: "tabular-nums" }}>{selectedDayData.score ? `${selectedDayData.score}%` : "—"}</div>
                </div>
              </div>
            </div>
          )}

          <div style={{ ...st.card, padding: 20, flex: 1 }}>
            <SH title={`📊 Recap: ${new Date(year, month, 1).toLocaleDateString("es-ES", { month: "short" })}`} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <span style={st.lbl}>Avg cal in</span>
                <div style={{ fontSize: 24, fontWeight: 600, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{fmtN(Math.round(avgCalIn))}</div>
              </div>
              <div>
                <span style={st.lbl}>Avg cal out</span>
                <div style={{ fontSize: 24, fontWeight: 600, color: T.blue, fontVariantNumeric: "tabular-nums" }}>{fmtN(Math.round(avgCalOut))}</div>
              </div>
              <div>
                <span style={st.lbl}>Avg sleep</span>
                <div style={{ fontSize: 24, fontWeight: 600, color: T.purple, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{avgSleep > 0 ? fmtHM(avgSleep, true) : "—"}</div>
              </div>
              <div>
                <span style={st.lbl}>Avg score</span>
                <div style={{ fontSize: 24, fontWeight: 600, color: T.teal, fontVariantNumeric: "tabular-nums" }}>{avgScore > 0 ? Math.round(avgScore) : "—"}<span style={{ fontSize: 14, color: T.muted }}>%</span></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: NUTRICIÓN
// ─────────────────────────────────────────────────────────────────────────────
function Nutricion({ activeDayData, activeFood = [], activeDate, today, setFL, db = [], setDb, goals, T }) {
  const st = mkS(T);
  const [mode, setMode] = useState("search");
  const [search, setSrch] = useState("");
  const [sel, setSel] = useState(null);
  const [qty, setQty] = useState(1);
  const [mf, setMF] = useState({ name: "", cal: "", p: "", c: "", g: "" });
  const [adb, setAdb] = useState({ name: "", unit: "", cal: "", p: "", c: "", g: "" });
  const [dbEId, setDbEId] = useState(null);
  const [dbER, setDbER] = useState({});
  const [lgEId, setLgEId] = useState(null);

  const pCol = (v, g) => (v >= g ? T.green : v >= g * 0.8 ? T.accent : T.red);
  const cCol = (v, g) => (v > g ? T.red : v > g * 0.85 ? T.accent : T.green);
  const gGoal = goals.g || 60;
  const filtered = db.filter((d) => d.name.toLowerCase().includes(search.toLowerCase()));
  const macros = [
    { name: "Proteína", v: Math.round(activeDayData.p * 4), c: T.green },
    { name: "Carbos", v: Math.round(activeDayData.c * 4), c: T.blue },
    { name: "Grasas", v: Math.round(activeDayData.g * 9), c: T.purple },
  ].filter((d) => d.v > 0);

  const addDB = () => {
    if (!sel) return;
    setFL((p) => [
      ...p,
      {
        date: activeDate, id: uid(), name: sel.name, qty, unit: sel.unit,
        cal: Math.round(sel.cal * qty), p: r1(sel.p * qty), c: r1(sel.c * qty), g: r1(sel.g * qty),
        unitCal: sel.cal, unitP: sel.p, unitC: sel.c, unitG: sel.g,
      },
    ]);
    setSel(null); setQty(1); setSrch("");
  };
  const addMan = () => {
    if (!mf.cal) return;
    setFL((p) => [...p, { date: activeDate, id: uid(), name: mf.name || "Log manual", qty: 1, cal: +mf.cal, p: +mf.p || 0, c: +mf.c || 0, g: +mf.g || 0 }]);
    setMF({ name: "", cal: "", p: "", c: "", g: "" });
  };
  const addToDb = () => {
    if (!adb.name || !adb.cal) return;
    setDb((p) => [...p, { id: uid(), name: adb.name, unit: adb.unit || "Porción", cal: +adb.cal, p: +adb.p || 0, c: +adb.c || 0, g: +adb.g || 0 }]);
    setAdb({ name: "", unit: "", cal: "", p: "", c: "", g: "" });
    setMode("search");
  };
  const saveDbEd = () => {
    setDb((p) => p.map((f) => (f.id === dbEId ? { ...f, ...dbER, cal: +dbER.cal, p: +dbER.p, c: +dbER.c, g: +dbER.g } : f)));
    setDbEId(null);
  };

  const isToday = activeDate === today;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[["search", "🔍 Buscar en DB"], ["manual", "✏️ Ingreso manual"], ["adddb", "➕ Añadir nuevo"], ["editdb", "🛠 Editar DB"]].map(([id, label]) => (
          <button key={id} style={st.ghost(mode === id)} onClick={() => { setMode(id); setDbEId(null); }}>{label}</button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 16, alignItems: "start" }}>
        <div style={{ ...st.card, display: "flex", flexDirection: "column", minHeight: 460 }}>
          {mode === "search" && (
            <>
              <SH title={`🔍 Búsqueda DB (${db.length})`} />
              <input style={{ ...st.inp, marginBottom: 12 }} placeholder="Buscar..." value={search} onChange={(e) => { setSrch(e.target.value); setSel(null); }} />
              {sel && (
                <div style={{ ...st.card2, marginBottom: 16, border: `1px solid ${T.accent}`, position: "sticky", top: 0, zIndex: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: T.accent, marginBottom: 10 }}>{sel.name}</div>
                    <button onClick={() => setSel(null)} style={{ background: "none", border: "none", color: T.muted, cursor: "pointer" }}>✕</button>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                    <div style={{ flex: 1 }}>
                      <span style={st.lbl}>Cantidad</span>
                      <input style={st.inp} type="number" value={qty} min="0.25" step="0.25" onChange={(e) => setQty(+e.target.value)} />
                    </div>
                    <div style={{ fontSize: 13, color: T.muted, paddingTop: 16 }}>× {sel.unit}</div>
                  </div>
                  <div style={{ fontSize: 12, color: T.muted, marginBottom: 10, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                    {fmtN(Math.round(sel.cal * qty))} kcal · {r1(sel.p * qty)}p · {r1(sel.c * qty)}c · {r1(sel.g * qty)}g
                  </div>
                  <button style={st.btn} onClick={addDB}>Inyectar al tanque</button>
                </div>
              )}

              <div style={{ flex: 1, overflowY: "auto", marginBottom: 10, minHeight: 0 }}>
                {filtered.map((f) => (
                  <div key={f.id} onClick={() => setSel(f)} style={{
                    padding: "10px 14px", borderRadius: 6, cursor: "pointer", marginBottom: 6,
                    border: `1px solid ${sel?.id === f.id ? T.accent + "60" : "transparent"}`,
                    background: sel?.id === f.id ? T.accentDim : "transparent", transition: "all 0.12s"
                  }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{f.name}</div>
                    <div style={{ fontSize: 12, color: T.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{fmtN(f.cal)} kcal · {f.p}p · {f.c}c · {f.g}g · /{f.unit}</div>
                  </div>
                ))}
              </div>
            </>
          )}
          {mode === "manual" && (
            <>
              <SH title="✏️ Inyección manual" />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                <div style={{ gridColumn: "span 2" }}>
                  <span style={st.lbl}>Desc</span>
                  <input style={st.inp} value={mf.name} onChange={(e) => setMF((p) => ({ ...p, name: e.target.value }))} />
                </div>
                {[["Kcal *", "cal"], ["Prot (g)", "p"], ["Carb (g)", "c"], ["Fat (g)", "g"]].map(([l, k]) => (
                  <div key={k}><span style={st.lbl}>{l}</span><input style={st.inp} type="number" value={mf[k]} onChange={(e) => setMF((p) => ({ ...p, [k]: e.target.value }))} /></div>
                ))}
              </div>
              {mf.cal && <div style={{ fontSize: 12, color: T.muted, marginBottom: 10, fontVariantNumeric: "tabular-nums" }}>Preview: {fmtN(mf.cal)} kcal · {mf.p || 0}p · {mf.c || 0}c · {mf.g || 0}g</div>}
              <button style={st.btn} onClick={addMan}>Inyectar al tanque</button>
            </>
          )}
          {mode === "adddb" && (
            <>
              <SH title="➕ Nueva entrada DB" />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                <div style={{ gridColumn: "span 2" }}><span style={st.lbl}>Item</span><input style={st.inp} value={adb.name} onChange={(e) => setAdb((p) => ({ ...p, name: e.target.value }))} /></div>
                <div><span style={st.lbl}>Unidad</span><input style={st.inp} value={adb.unit} onChange={(e) => setAdb((p) => ({ ...p, unit: e.target.value }))} /></div>
                {[["Kcal", "cal"], ["Prot", "p"], ["Carb", "c"], ["Fat", "g"]].map(([l, k]) => (
                  <div key={k}><span style={st.lbl}>{l}</span><input style={st.inp} type="number" value={adb[k]} onChange={(e) => setAdb((p) => ({ ...p, [k]: e.target.value }))} /></div>
                ))}
              </div>
              <button style={st.btn} onClick={addToDb}>💾 Guardar en DB</button>
            </>
          )}
          {mode === "editdb" && (
            <>
              <SH title={`🛠 Editar DB (${db.length})`} />
              <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
                {db.map((f) =>
                  dbEId === f.id ? (
                    <EditRow key={f.id}
                      fields={[{ k: "name", l: "Nombre" }, { k: "unit", l: "Unidad" }, { k: "cal", l: "Kcal", t: "number" }, { k: "p", l: "P", t: "number" }, { k: "c", l: "C", t: "number" }, { k: "g", l: "G", t: "number" }]}
                      vals={dbER} onChange={(k, v) => setDbER((p) => ({ ...p, [k]: v }))} onSave={saveDbEd} onCancel={() => setDbEId(null)} T={T} />
                  ) : (
                    <div key={f.id} style={{ ...st.card2, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{f.name}</div>
                        <div style={{ fontSize: 12, color: T.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{fmtN(f.cal)} kcal · {f.p}p · {f.c}c · {f.g}g · /{f.unit}</div>
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button style={st.icon()} onClick={() => { setDbEId(f.id); setDbER({ ...f }); }}><EditIcon color={T.accent} /></button>
                        <button style={st.icon()} onClick={() => setDb((p) => p.filter((x) => x.id !== f.id))}><DeleteIcon color={T.red} /></button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={st.card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <span style={st.lbl}>{isToday ? "Live injection" : "Injection rec."}</span>
                <div style={{ fontSize: 46, fontWeight: 600, color: T.accent, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{fmtN(activeDayData.calIn)}</div>
                <div style={{ fontSize: 12, color: T.muted, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>Tgt: {fmtN(goals.cal)} kcal</div>
                <ProgBar value={activeDayData.calIn} max={goals.cal} color={activeDayData.calIn > goals.cal ? T.red : T.accent} h={4} />
              </div>
              {macros.length > 0 && (
                <div style={{ width: 64, height: 64 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart><Pie data={macros} cx="50%" cy="50%" innerRadius={18} outerRadius={30} dataKey="v" strokeWidth={0} paddingAngle={2}>
                      {macros.map((e, i) => <Cell key={i} fill={e.c} />)}
                    </Pie></PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 16 }}>
              {[{ n: "Prot", v: activeDayData.p, g: goals.p, c: pCol(activeDayData.p, goals.p) }, { n: "Carb", v: activeDayData.c, g: goals.c, c: cCol(activeDayData.c, goals.c) }, { n: "Fat", v: activeDayData.g, g: gGoal, c: T.purple }].map((m) => (
                <div key={m.n} style={{ background: T.card2, borderRadius: 6, padding: 10, textAlign: "center", border: `1px solid ${T.border}` }}>
                  <div style={{ fontSize: 22, fontWeight: 600, color: m.c, fontVariantNumeric: "tabular-nums" }}>{Math.round(m.v)}</div>
                  <div style={{ fontSize: 11, color: T.muted, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{m.n} / {m.g}g</div>
                  <ProgBar value={m.v} max={m.g} color={m.c} h={4} />
                </div>
              ))}
            </div>
          </div>

          <div style={{ ...st.card, flex: 1 }}>
            <SH title={`📋 Log (${isToday ? "Hoy" : activeDate})`} right={<span style={{ fontSize: 12, color: T.muted }}>{activeFood.length} entradas</span>} />
            {activeFood.length === 0 ? (
              <div style={{ color: T.muted, fontSize: 13, textAlign: "center", padding: 16 }}>[Sin carga de combustible]</div>
            ) : (
              <div style={{ maxHeight: 300, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                {activeFood.map((f) =>
                  lgEId === f.id ? (
                    <FoodEditRow key={f.id} entry={f}
                      onSave={(saved) => { setFL((p) => p.map((x) => (x.id === f.id ? saved : x))); setLgEId(null); }}
                      onCancel={() => setLgEId(null)} T={T} />
                  ) : (
                    <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", background: T.card2, borderRadius: 4, border: `1px solid ${T.border}` }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {f.name}{f.unit ? ` (${f.qty} × ${f.unit})` : ""}
                        </div>
                        <div style={{ fontSize: 12, color: T.muted, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{f.p}p · {f.c}c · {f.g}g</div>
                      </div>
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <span style={{ fontSize: 18, fontWeight: 600, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{fmtN(f.cal)}</span>
                        <div style={{ display: "flex", gap: 2 }}>
                          <button style={st.icon()} onClick={() => setLgEId(f.id)}><EditIcon color={T.accent} /></button>
                          <button style={st.icon()} onClick={() => setFL((p) => p.filter((x) => x.id !== f.id))}><DeleteIcon color={T.red} /></button>
                        </div>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: DAILY DATA (CORREGIDO: INCLUYE HRV, RHR Y ALTURA CONFIGURABLE)
// ─────────────────────────────────────────────────────────────────────────────
const VISCERAL_OPTIONS = Array.from({ length: 15 }, (_, i) => String(i + 1));
const FOCUS_TAGS = ["🫁 Pecho", "🔙 Espalda", "🦵 Piernas", "💪 Brazos", "🏔 Hombros", "⚡ Core", "🏃 Cardio", "🥊 HIIT", "🧘‍♀️ Movilidad"];

function DailyData({ setBios, setHL, healthLog, goals, activeDate, userHeight, showToast, T }) {
  const st = mkS(T);

  const [bioForm, setBioForm] = useState({ date: activeDate, height: String(userHeight), weight: "", fat: "", muscle: "", visceral: "1", water: "", protein: "", dmr: "", imc: "" });
  const [dailyForm, setDailyForm] = useState({ date: activeDate, calOut: "", steps: "", sleep: "", score: "", hrv: "", rhr: "", recovery: "", bodyBattery: "", hydrationMl: "", focus: [] });
  const [syncedDate, setSyncedDate] = useState(activeDate);
  const [syncedHeight, setSyncedHeight] = useState(userHeight);

  if (syncedDate !== activeDate || syncedHeight !== userHeight) {
    setSyncedDate(activeDate);
    setSyncedHeight(userHeight);
    setBioForm((p) => ({ ...p, date: activeDate, height: String(userHeight) }));
    setDailyForm((p) => ({ ...p, date: activeDate }));
  }

  const upsertDaily = (entry) =>
    setHL((prev) => {
      const i = prev.findIndex((d) => d.date === entry.date);
      if (i >= 0) { const u = [...prev]; u[i] = { ...u[i], ...entry }; return u; }
      return [...prev, entry];
    });

  const toggleFocus = (tag) => {
    setDailyForm((p) => ({
      ...p,
      focus: (p.focus || []).includes(tag) ? p.focus.filter((t) => t !== tag) : [...(p.focus || []), tag],
    }));
  };

  const saveDaily = () => {
    if (!dailyForm.date) return;
    const hrvVals = (healthLog || []).map((d) => d.hrv).filter((v) => v > 0);
    const rhrVals = (healthLog || []).map((d) => d.rhr).filter((v) => v > 0);
    const avgHrv = hrvVals.length ? hrvVals.reduce((a, b) => a + b, 0) / hrvVals.length : 75;
    const avgRhr = rhrVals.length ? rhrVals.reduce((a, b) => a + b, 0) / rhrVals.length : 55;

    const calcRec = calcPersonalizedRecovery(
      { hrv: +dailyForm.hrv || null, rhr: +dailyForm.rhr || null, score: +dailyForm.score || null },
      avgHrv,
      avgRhr
    );
    const finalRecovery = dailyForm.recovery ? +dailyForm.recovery : calcRec;

    upsertDaily({
      date: dailyForm.date,
      ...(dailyForm.calOut && { calOut: +dailyForm.calOut }),
      ...(dailyForm.steps && { steps: +dailyForm.steps }),
      ...(dailyForm.sleep && { sleep: +dailyForm.sleep }),
      ...(dailyForm.score && { score: +dailyForm.score }),
      ...(dailyForm.hrv && { hrv: +dailyForm.hrv }),
      ...(dailyForm.rhr && { rhr: +dailyForm.rhr }),
      ...(finalRecovery && { recovery: finalRecovery }),
      ...(dailyForm.bodyBattery && { bodyBattery: +dailyForm.bodyBattery }),
      ...(dailyForm.hydrationMl && { hydrationMl: +dailyForm.hydrationMl, hydrationManual: true }),
      ...(dailyForm.focus && dailyForm.focus.length > 0 && { focus: dailyForm.focus }),
      goals: { ...goals },
    });
    setDailyForm({ date: activeDate, calOut: "", steps: "", sleep: "", score: "", hrv: "", rhr: "", recovery: "", bodyBattery: "", hydrationMl: "", focus: [] });
    showToast("✅ Datos diarios guardados");
  };

  const addBio = () => {
    if (!bioForm.weight) return;
    const cm = Number(bioForm.height) || userHeight || 181;
    const finalImc = bioForm.imc ? +bioForm.imc : calcIMC(+bioForm.weight, cm);
    setBios((p) => [
      ...p,
      {
        ...bioForm, id: uid(), height: cm, weight: +bioForm.weight,
        fat: +bioForm.fat || null, muscle: +bioForm.muscle || null,
        visceral: +bioForm.visceral || null, water: +bioForm.water || null,
        protein: +bioForm.protein || null, dmr: +bioForm.dmr || null,
        imc: finalImc,
      },
    ]);
    setBioForm({ date: activeDate, height: String(userHeight), weight: "", fat: "", muscle: "", visceral: "1", water: "", protein: "", dmr: "", imc: "" });
    showToast("✅ Biometría guardada");
  };

  const autoImc = bioForm.weight && !isNaN(bioForm.weight) ? calcIMC(+bioForm.weight, Number(bioForm.height) || userHeight) : "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={st.g2}>
        <div style={st.card}>
          <SH title="📋 Ingresar telemetría del día" />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
            <div style={{ gridColumn: "span 2" }}>
              <span style={st.lbl}>Fecha</span>
              <input style={st.inp} type="date" value={dailyForm.date} onChange={(e) => setDailyForm((p) => ({ ...p, date: e.target.value }))} />
            </div>

            <div style={{ gridColumn: "span 2", borderBottom: `1px dashed ${T.border}`, paddingBottom: 4, marginTop: 4 }}>
              <span style={{ ...st.lbl, color: T.purple }}>🏷️ Enfoque del día (Múltiple)</span>
            </div>

            <div style={{ gridColumn: "span 2", display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              {FOCUS_TAGS.map((tag) => {
                const isActive = (dailyForm.focus || []).includes(tag);
                return (
                  <button key={tag} type="button" onClick={() => toggleFocus(tag)}
                    style={{
                      background: isActive ? T.accentDim : T.card2,
                      border: `1px solid ${isActive ? T.accent : T.border}`,
                      color: isActive ? T.accent : T.muted,
                      borderRadius: 16, padding: "6px 12px", fontSize: 13, cursor: "pointer",
                      fontFamily: T.font, fontWeight: isActive ? 600 : 400, transition: "all 0.15s"
                    }}>
                    {tag}
                  </button>
                );
              })}
            </div>

            <div style={{ gridColumn: "span 2", borderBottom: `1px dashed ${T.border}`, paddingBottom: 4, marginTop: 4 }}>
              <span style={{ ...st.lbl, color: T.accent }}>⚡ Sueño, HRV y Recuperación</span>
            </div>

            {[["Sueño (hrs)", "sleep", "0.01"], ["Score de Sueño (%)", "score", "1"], ["HRV (ms)", "hrv", "1"], ["Pulso reposo (lpm)", "rhr", "1"]].map(([l, k, step]) => (
              <div key={k}>
                <span style={st.lbl}>{l}</span>
                <input style={st.inp} type="number" step={step} placeholder="—"
                  value={dailyForm[k] || ""} onChange={(e) => setDailyForm((p) => ({ ...p, [k]: e.target.value }))} />
              </div>
            ))}

            <div>
              <span style={st.lbl}>Body Battery (%)</span>
              <input style={st.inp} type="number" placeholder="Ej: 80"
                value={dailyForm.bodyBattery || ""} onChange={(e) => setDailyForm((p) => ({ ...p, bodyBattery: e.target.value }))} />
            </div>

            <div>
              <span style={st.lbl}>Manual Recovery (%)</span>
              <input style={{ ...st.inp, borderColor: T.green }} type="number" max="100" placeholder="Auto si vacío"
                value={dailyForm.recovery || ""} onChange={(e) => setDailyForm((p) => ({ ...p, recovery: e.target.value }))} />
            </div>

            <div style={{ gridColumn: "span 2", borderBottom: `1px dashed ${T.border}`, paddingBottom: 4, marginTop: 8 }}>
              <span style={{ ...st.lbl, color: T.blue }}>🏃 Actividad y Calorías</span>
            </div>

            {[["Calorías Quemadas", "calOut"], ["Pasos del Día", "steps"], ["Agua (ml)", "hydrationMl"]].map(([l, k]) => (
              <div key={k}>
                <span style={st.lbl}>{l}</span>
                <input style={st.inp} type="number" placeholder={k === "hydrationMl" ? "Ej: 3000" : ""} value={dailyForm[k] || ""} onChange={(e) => setDailyForm((p) => ({ ...p, [k]: e.target.value }))} />
              </div>
            ))}
          </div>
          <button style={st.btn} onClick={saveDaily}>💾 Guardar telemetría diaria</button>
        </div>

        <div style={st.card}>
          <SH title="⚖️ Ingresar peso y composición corporal" />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
            <div>
              <span style={st.lbl}>Fecha</span>
              <input style={st.inp} type="date" value={bioForm.date} onChange={(e) => setBioForm((p) => ({ ...p, date: e.target.value }))} />
            </div>
            <div>
              <span style={st.lbl}>Altura (cm)</span>
              <input style={st.inp} type="number" value={bioForm.height} onChange={(e) => setBioForm((p) => ({ ...p, height: e.target.value }))} />
            </div>
            {[["Peso (kg) *", "weight", T.accent], ["Grasa %", "fat", T.red], ["Músculo (kg)", "muscle", T.green], ["Agua %", "water", T.blue], ["Proteína %", "protein", T.purple], ["BMR kcal", "dmr", T.muted]].map(([l, k, c]) => (
              <div key={k}>
                <span style={st.lbl}>{l}</span>
                <input style={{ ...st.inp, borderColor: c || T.border }} type="number" step="0.1"
                  value={bioForm[k] || ""} onChange={(e) => setBioForm((p) => ({ ...p, [k]: e.target.value }))} />
              </div>
            ))}
            <div>
              <span style={st.lbl}>BMI (Auto / Manual)</span>
              <input style={{ ...st.inp, color: bioForm.imc ? T.text : T.accent, fontWeight: 600 }} type="number" step="0.1" placeholder={autoImc ? String(autoImc) : "Auto..."}
                value={bioForm.imc || ""} onChange={(e) => setBioForm((p) => ({ ...p, imc: e.target.value }))} />
            </div>
          </div>

          <div style={{ background: T.card2, border: `1px solid ${T.border}`, borderRadius: 6, padding: "16px 12px", marginBottom: 16, display: "flex", justifyContent: "center" }}>
            <NumberPicker value={bioForm.visceral || "1"} onChange={(v) => setBioForm((p) => ({ ...p, visceral: v }))} options={VISCERAL_OPTIONS} label="Nivel Grasa Visceral" T={T} />
          </div>

          <button style={st.btn} onClick={addBio}>Guardar composición corporal</button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: BIOMETRÍA (CORREGIDO: CONTADOR POR MÉTRICA EN PROMEDIOS SEMANALES)
// ─────────────────────────────────────────────────────────────────────────────
function Biometria({ bios = [], setBios, activeDate, userHeight, T }) {
  const st = mkS(T);
  const [bioEditId, setBioEId] = useState(null);
  const [bioEditRow, setBioER] = useState({});
  const tip = (p) => <ChartTip {...p} T={T} />;
  const [filterType, setFilterType] = useState("month");

  const { grouped, groupKeys } = useMemo(() => {
    const groups = {};
    (bios || []).forEach((b) => {
      if (!b || !b.date) return;
      let key;
      if (filterType === "week") key = getWeekStart(b.date);
      else if (filterType === "month") key = getMonthKey(b.date);
      else if (filterType === "year") key = b.date.substring(0, 4);
      else key = "all";
      if (!groups[key]) groups[key] = [];
      groups[key].push(b);
    });
    return { grouped: groups, groupKeys: Object.keys(groups).sort().reverse() };
  }, [bios, filterType]);

  const [selKey, setSelKey] = useState("");
  const activeSelKey = selKey && grouped[selKey] ? selKey : (groupKeys[0] || "");
  const currentData = activeSelKey && grouped[activeSelKey] ? grouped[activeSelKey] : bios || [];
  const chartData = [...currentData].sort((a, b) => a.date.localeCompare(b.date)).map((b) => ({ date: b.date, Peso: b.weight, Grasa: b.fat, Músculo: b.muscle, Agua: b.water }));

  const sortedBios = useMemo(() => [...(bios || [])].sort((a, b) => (a.date || "").localeCompare(b.date || "")), [bios]);
  const last = sortedBios.length ? sortedBios[sortedBios.length - 1] : null;
  const first = sortedBios.length ? sortedBios[0] : null;
  const delta = last && first && last.weight && first.weight ? (last.weight - first.weight).toFixed(1) : null;

  // FIXED: per-metric counters so missing fat/muscle/water readings never skew averages downward
  const weeklyBios = useMemo(() => {
    const groups = {};
    (bios || []).forEach((b) => {
      if (!b || !b.date) return;
      const wk = getWeekStart(b.date);
      if (!groups[wk]) {
        groups[wk] = {
          count: 0,
          weight: 0, weightN: 0,
          fat: 0, fatN: 0,
          muscle: 0, muscleN: 0,
          water: 0, waterN: 0,
          imc: 0, imcN: 0,
        };
      }
      groups[wk].count++;
      if (b.weight > 0) { groups[wk].weight += b.weight; groups[wk].weightN++; }
      if (b.fat > 0) { groups[wk].fat += b.fat; groups[wk].fatN++; }
      if (b.muscle > 0) { groups[wk].muscle += b.muscle; groups[wk].muscleN++; }
      if (b.water > 0) { groups[wk].water += b.water; groups[wk].waterN++; }
      if (b.imc > 0) { groups[wk].imc += b.imc; groups[wk].imcN++; }
    });
    return Object.keys(groups)
      .sort()
      .reverse()
      .map((wk) => {
        const g = groups[wk];
        return {
          week: wk,
          count: g.count,
          weight: g.weightN ? g.weight / g.weightN : null,
          fat: g.fatN ? g.fat / g.fatN : null,
          muscle: g.muscleN ? g.muscle / g.muscleN : null,
          water: g.waterN ? g.water / g.waterN : null,
          imc: g.imcN ? g.imc / g.imcN : null,
        };
      });
  }, [bios]);

  const saveBioEd = () => {
    setBios((p) =>
      p.map((b) =>
        b.id === bioEditId
          ? {
              ...b,
              ...bioEditRow,
              weight: +bioEditRow.weight,
              fat: +bioEditRow.fat || null,
              muscle: +bioEditRow.muscle || null,
              visceral: +bioEditRow.visceral || null,
              water: +bioEditRow.water || null,
              protein: +bioEditRow.protein || null,
              dmr: +bioEditRow.dmr || null,
              imc: +bioEditRow.imc || calcIMC(+bioEditRow.weight, b.height || userHeight),
            }
          : b
      )
    );
    setBioEId(null);
  };

  const formatPeriod = (k, type) => {
    if (type === "all") return "Todos los registros";
    if (type === "week") return fmtWeek(k);
    if (type === "month") return fmtMonth(k);
    return k;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {last && (
        <div style={{ ...st.card, padding: "12px 16px" }}>
          <SH title={`Última lectura · ${last.date.slice(5)}`} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between" }}>
            {[
              { l: "Peso", v: `${last.weight}kg`, c: T.accent },
              { l: "BMI", v: last.imc ?? "—", c: last.imc ? (last.imc < 25 ? T.green : last.imc < 30 ? T.accent : T.red) : T.muted },
              { l: "Grasa", v: last.fat ? `${last.fat}%` : "—", c: T.red },
              { l: "Músculo", v: last.muscle ? `${last.muscle}kg` : "—", c: T.green },
              { l: "Visceral", v: last.visceral ? `LV${last.visceral}` : "—", c: last.visceral ? (last.visceral <= 9 ? T.green : last.visceral <= 14 ? T.accent : T.red) : T.muted },
              { l: "Agua", v: last.water ? `${last.water}%` : "—", c: T.blue },
              { l: "Proteína", v: last.protein ? `${last.protein}%` : "—", c: T.purple },
              { l: "BMR", v: last.dmr ? fmtN(last.dmr) : "—", c: T.orange },
              { l: "Δ Peso", v: delta ? `${delta > 0 ? "+" : ""}${delta}kg` : "—", c: delta ? (parseFloat(delta) <= 0 ? T.green : T.red) : T.muted },
            ].map((m) => (
              <div key={m.l} style={{ flex: "1 1 50px", background: T.card2, border: `1px solid ${T.border}`, borderRadius: 4, padding: "6px 4px", textAlign: "center" }}>
                <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>{m.l}</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: m.c, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{m.v}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={st.card}>
        <SH title="📈 Evolución y Tendencias" />
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 6, background: T.card2, padding: 4, borderRadius: 6, border: `1px solid ${T.border}` }}>
            {["week", "month", "year", "all"].map((type) => (
              <button key={type} onClick={() => { setFilterType(type); setSelKey(""); }}
                style={{
                  background: filterType === type ? T.accent : "transparent",
                  color: filterType === type ? T.btnt : T.muted,
                  border: "none", borderRadius: 4, padding: "6px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", transition: "all 0.2s"
                }}>
                {type === "week" ? "Sem" : type === "month" ? "Mes" : type === "year" ? "Año" : "Todo"}
              </button>
            ))}
          </div>
          {filterType !== "all" && groupKeys.length > 0 && (
            <div style={{ minWidth: 200, flex: 1 }}>
              <select style={st.sel} value={activeSelKey} onChange={(e) => setSelKey(e.target.value)}>
                {groupKeys.map((k) => <option key={k} value={k}>{formatPeriod(k, filterType)}</option>)}
              </select>
            </div>
          )}
        </div>

        {chartData.length < 2 ? <Placeholder msg="Se necesitan al menos 2 registros" T={T} /> : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData} margin={{ top: 10, right: 10, bottom: 0, left: -22 }}>
              <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
              <YAxis tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} domain={["auto", "auto"]} />
              <Tooltip content={tip} />
              <Line type="linear" dataKey="Peso" stroke={T.accent} strokeWidth={2} dot={{ r: 3, fill: T.card, stroke: T.accent, strokeWidth: 2 }} activeDot={{ r: 6 }} />
              <Line type="linear" dataKey="Grasa" stroke={T.red} strokeWidth={2} dot={{ r: 3, fill: T.card, stroke: T.red, strokeWidth: 2 }} />
              <Line type="linear" dataKey="Músculo" stroke={T.green} strokeWidth={2} dot={{ r: 3, fill: T.card, stroke: T.green, strokeWidth: 2 }} />
              <Line type="linear" dataKey="Agua" stroke={T.blue} strokeWidth={2} dot={{ r: 3, fill: T.card, stroke: T.blue, strokeWidth: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {weeklyBios.length > 0 && (
        <div style={{ ...st.card, overflowX: "auto" }}>
          <SH title="🗓️ Promedios Semanales" right={<span style={{ fontSize: 12, color: T.muted }}>Histórico</span>} />
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 700 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${T.border}`, background: T.card2 }}>
                {["Semana", "Peso", "IMC", "Grasa", "Músculo", "Agua", "Días"].map((h) => (
                  <th key={h} style={{ padding: "10px 8px", color: T.muted, fontWeight: 600, textAlign: h === "Semana" ? "left" : "right" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeklyBios.map((w) => (
                <tr key={w.week} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <td style={{ padding: "12px 8px", textAlign: "left", fontWeight: 600 }}>{fmtWeek(w.week)}</td>
                  <td style={{ padding: "12px 8px", textAlign: "right", color: T.accent, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{w.weight ? `${w.weight.toFixed(1)} kg` : "—"}</td>
                  <td style={{ padding: "12px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{w.imc ? w.imc.toFixed(1) : "—"}</td>
                  <td style={{ padding: "12px 8px", textAlign: "right", color: T.red, fontVariantNumeric: "tabular-nums" }}>{w.fat ? w.fat.toFixed(1) + "%" : "—"}</td>
                  <td style={{ padding: "12px 8px", textAlign: "right", color: T.green, fontVariantNumeric: "tabular-nums" }}>{w.muscle ? w.muscle.toFixed(1) + " kg" : "—"}</td>
                  <td style={{ padding: "12px 8px", textAlign: "right", color: T.blue, fontVariantNumeric: "tabular-nums" }}>{w.water ? w.water.toFixed(1) + "%" : "—"}</td>
                  <td style={{ padding: "12px 8px", textAlign: "right", color: T.muted, fontVariantNumeric: "tabular-nums" }}>{w.count}/7</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sortedBios.length > 0 && (
        <div style={{ ...st.card, overflowX: "auto" }}>
          <SH title="📋 Historial de Pesajes" right={<span style={{ fontSize: 12, color: T.muted }}>{sortedBios.length} registros</span>} />
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 700 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${T.border}`, background: T.card2 }}>
                {["Fecha", "Peso", "BMI", "Grasa %", "Músculo", "Visceral", "Agua", "Proteína", "BMR", ""].map((h) => (
                  <th key={h} style={{ padding: "10px 8px", color: T.muted, fontWeight: 600, textAlign: h === "" ? "center" : "right" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...sortedBios].reverse().map((b) =>
                bioEditId === b.id ? (
                  <tr key={b.id}>
                    <td colSpan={10} style={{ padding: "8px 0" }}>
                      <EditRow
                        fields={[{ k: "date", l: "Date", t: "date" }, { k: "weight", l: "Kg", t: "number", step: "0.1" }, { k: "imc", l: "BMI", t: "number", step: "0.1" }, { k: "fat", l: "Fat%", t: "number", step: "0.1" }, { k: "muscle", l: "Musc", t: "number", step: "0.1" }, { k: "visceral", l: "Visc", t: "number" }, { k: "water", l: "H2o%", t: "number", step: "0.1" }, { k: "protein", l: "Prot%", t: "number", step: "0.1" }, { k: "dmr", l: "BMR", t: "number" }]}
                        vals={bioEditRow} onChange={(k, v) => setBioER((p) => ({ ...p, [k]: v }))} onSave={saveBioEd} onCancel={() => setBioEId(null)} T={T} />
                    </td>
                  </tr>
                ) : (
                  <tr key={b.id} style={{ borderBottom: `1px solid ${T.border}`, background: b.date === activeDate ? T.accentDim : "transparent" }}>
                    {[b.date.slice(5), `${b.weight}kg`, b.imc ?? "—", b.fat ? `${b.fat}%` : "—", b.muscle ? `${b.muscle}kg` : "—", b.visceral ? `LV${b.visceral}` : "—", b.water ? `${b.water}%` : "—", b.protein ? `${b.protein}%` : "—", b.dmr ? fmtN(b.dmr) : "—"].map((v, i) => (
                      <td key={i} style={{ padding: "12px 8px", textAlign: i === 0 ? "left" : "right", color: i === 0 ? T.text : T.muted, fontWeight: i === 0 ? 600 : 400, fontVariantNumeric: "tabular-nums" }}>{v}</td>
                    ))}
                    <td style={{ padding: "12px 8px", textAlign: "center" }}>
                      <button style={st.icon()} onClick={() => { setBioEId(b.id); setBioER({ date: b.date, weight: b.weight, imc: b.imc || "", fat: b.fat || "", muscle: b.muscle || "", visceral: b.visceral || "", water: b.water || "", protein: b.protein || "", dmr: b.dmr || "" }); }}>
                        <EditIcon color={T.accent} />
                      </button>
                      <button style={st.icon()} onClick={() => setBios((p) => p.filter((x) => x.id !== b.id))}>
                        <DeleteIcon color={T.red} />
                      </button>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: SUEÑO / RECOVERY (ENRIQUECIDO CON HRV, RHR, SpO2, RESPIRACIÓN)
// ─────────────────────────────────────────────────────────────────────────────
function Sueno({ healthLog = [], T }) {
  const st = mkS(T);
  const tip = (p) => <ChartTip {...p} T={T} />;
  const [filterType, setFilterType] = useState("week");

  const sleepData = useMemo(() => {
    return (healthLog || [])
      .filter((d) => d && (d.sleep > 0 || d.score > 0 || d.recovery > 0 || d.hrv > 0 || d.rhr > 0))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [healthLog]);

  const { grouped, groupKeys } = useMemo(() => {
    const groups = {};
    sleepData.forEach((d) => {
      if (!d || !d.date) return;
      let key;
      if (filterType === "week") key = getWeekStart(d.date);
      else if (filterType === "month") key = getMonthKey(d.date);
      else key = d.date.substring(0, 4);
      if (!groups[key]) groups[key] = [];
      groups[key].push(d);
    });
    return { grouped: groups, groupKeys: Object.keys(groups).sort().reverse() };
  }, [sleepData, filterType]);

  const [selKey, setSelKey] = useState("");
  const activeSelKey = selKey && grouped[selKey] ? selKey : (groupKeys[0] || "");
  const currentData = activeSelKey && grouped[activeSelKey] ? grouped[activeSelKey] : sleepData;
  const lastNight = sleepData.length ? sleepData[sleepData.length - 1] : null;
  const latestBaseline = useMemo(() => {
    for (let i = currentData.length - 1; i >= 0; i--) {
      if (currentData[i]?.hrvBaseline?.balancedLow) return currentData[i].hrvBaseline;
    }
    return null;
  }, [currentData]);

  const calcAvg = (arr, key) => {
    if (!arr || !arr.length) return 0;
    const valid = arr.filter((x) => x && x[key] > 0);
    return valid.length ? valid.reduce((s, x) => s + x[key], 0) / valid.length : 0;
  };

  const avgSleep = calcAvg(currentData, "sleep");
  const avgScore = calcAvg(currentData, "score");
  const avgRec = calcAvg(currentData, "recovery");
  const avgHrv = calcAvg(currentData, "hrv");
  const avgRhr = calcAvg(currentData, "rhr");
  const avgSpo2 = calcAvg(currentData, "spo2Avg");

  const scCol = (s) => (!s || isNaN(s) ? T.muted : s >= 85 ? T.green : s >= 70 ? T.accent : T.red);

  const formatPeriod = (k, type) => {
    if (type === "week") return fmtWeek(k);
    if (type === "month") return fmtMonth(k);
    return k;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {lastNight && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16, background: T.card2, borderRadius: 8, padding: "18px 24px", border: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <MiniRing pct={(lastNight.score || 0) / 100} color={scCol(lastNight.score)} size={52} sw={5} />
            <div>
              <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>Último registro de sueño · {lastNight.date}</div>
              <div style={{ fontSize: 20, fontWeight: 600, color: T.text, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                Score: <span style={{ color: scCol(lastNight.score) }}>{lastNight.score ? `${lastNight.score}%` : "—"}</span> • {lastNight.sleep ? fmtHM(lastNight.sleep) : "—"}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 20, fontSize: 13, color: T.muted, fontVariantNumeric: "tabular-nums" }}>
            {lastNight.hrv != null && <span>HRV: <b style={{ color: T.text }}>{lastNight.hrv} ms</b></span>}
            {lastNight.rhr != null && <span>RHR: <b style={{ color: T.text }}>{lastNight.rhr} lpm</b></span>}
            {lastNight.spo2Avg != null && <span>SpO2: <b style={{ color: T.text }}>{lastNight.spo2Avg}%</b></span>}
            {lastNight.respirationAvg != null && <span>Resp: <b style={{ color: T.text }}>{lastNight.respirationAvg} rpm</b></span>}
          </div>
        </div>
      )}

      {sleepData.length === 0 ? (
        <div style={st.card}><Placeholder msg="No hay telemetría de sueño registrada" T={T} /></div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 6, background: T.card2, padding: 4, borderRadius: 6, border: `1px solid ${T.border}` }}>
              {["week", "month", "year"].map((type) => (
                <button key={type} onClick={() => { setFilterType(type); setSelKey(""); }}
                  style={{
                    background: filterType === type ? T.accent : "transparent",
                    color: filterType === type ? T.btnt : T.muted,
                    border: "none", borderRadius: 4, padding: "6px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", transition: "all 0.2s"
                  }}>
                  {type === "week" ? "Sem" : type === "month" ? "Mes" : "Año"}
                </button>
              ))}
            </div>

            {groupKeys.length > 0 && (
              <div style={{ minWidth: 260, flex: 1 }}>
                <select style={st.sel} value={activeSelKey} onChange={(e) => setSelKey(e.target.value)}>
                  {groupKeys.map((k) => <option key={k} value={k}>{formatPeriod(k, filterType)}</option>)}
                </select>
              </div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            {[
              { l: "Promedio Horas", v: avgSleep ? fmtHM(avgSleep, true) : "—", c: avgSleep >= 7 ? T.green : avgSleep >= 6 ? T.accent : T.red },
              { l: "Promedio Score", v: avgScore ? `${Math.round(avgScore)}%` : "—", c: avgScore >= 85 ? T.green : avgScore >= 70 ? T.accent : T.red },
              { l: "Promedio Recovery", v: avgRec ? `${Math.round(avgRec)}%` : "—", c: getRecoveryColor(avgRec, T) },
              { l: "Promedio HRV", v: avgHrv ? `${Math.round(avgHrv)} ms` : "—", c: T.accent },
              { l: "Promedio RHR", v: avgRhr ? `${Math.round(avgRhr)} lpm` : "—", c: T.blue },
              ...(avgSpo2 ? [{ l: "Promedio SpO2", v: `${Math.round(avgSpo2)}%`, c: T.purple }] : []),
            ].map((m) => (
              <div key={m.l} style={{ ...st.card2, textAlign: "center", padding: "16px 12px" }}>
                <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>{m.l}</div>
                <div style={{ fontSize: 28, fontWeight: 600, color: m.c, lineHeight: 1.1, marginTop: 8, fontVariantNumeric: "tabular-nums" }}>{m.v}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={st.card}>
              <SH title="⏱️ Duración de sueño (Horas vs 8h Tgt)" />
              {currentData.filter((d) => d.sleep > 0).length < 2 ? <Placeholder msg="Datos insuficientes para gráfica" T={T} /> : (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={currentData.filter((d) => d.sleep > 0)} margin={{ top: 20, right: 20, bottom: 10, left: -20 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
                    <YAxis tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} domain={[3, 10]} />
                    <Tooltip content={tip} />
                    <ReferenceLine y={8} stroke={T.green} strokeDasharray="3 3" label={{ value: "Tgt 8h", fill: T.green, fontSize: 12 }} />
                    <Line type="monotone" dataKey="sleep" stroke={T.blue} strokeWidth={2} dot={{ fill: T.card, stroke: T.blue, strokeWidth: 2, r: 4 }} activeDot={{ r: 6, fill: T.blue }} name="Horas" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            <div style={st.card}>
              <SH title="💓 Variabilidad Cardíaca — HRV nocturna (ms)"
                right={latestBaseline ? <span style={{ fontSize: 12, color: T.muted }}>Base equilibrada: {latestBaseline.balancedLow}–{latestBaseline.balancedUpper} ms</span> : null} />
              {currentData.filter((d) => d.hrv > 0).length < 2 ? <Placeholder msg="Datos insuficientes para gráfica de HRV" T={T} /> : (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={currentData.filter((d) => d.hrv > 0)} margin={{ top: 20, right: 20, bottom: 10, left: -20 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
                    <YAxis tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} domain={["auto", "auto"]} />
                    <Tooltip content={tip} />
                    {latestBaseline?.balancedLow && <ReferenceLine y={latestBaseline.balancedLow} stroke={T.green} strokeDasharray="3 3" />}
                    {latestBaseline?.balancedUpper && <ReferenceLine y={latestBaseline.balancedUpper} stroke={T.green} strokeDasharray="3 3" />}
                    <Line type="monotone" dataKey="hrv" stroke={T.accent} strokeWidth={2} dot={{ fill: T.card, stroke: T.accent, strokeWidth: 2, r: 4 }} name="HRV (ms)" />
                    <Line type="monotone" dataKey="hrvWeeklyAvg" stroke={T.purple} strokeWidth={1.5} strokeDasharray="4 4" dot={false} name="Media 7d (ms)" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            <div style={st.g2}>
              <div style={st.card}>
                <SH title="🔋 Calidad de Sueño (Score vs 85%)" />
                {currentData.filter((d) => d.score > 0).length < 2 ? <Placeholder msg="Datos insuficientes para gráfica" T={T} /> : (
                  <ResponsiveContainer width="100%" height={220}>
                    <AreaChart data={currentData.filter((d) => d.score > 0)} margin={{ top: 20, right: 20, bottom: 10, left: -20 }}>
                      <defs>
                        <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={T.purple} stopOpacity={0.3} />
                          <stop offset="95%" stopColor={T.purple} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
                      <YAxis tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} domain={[30, 100]} />
                      <Tooltip content={tip} />
                      <ReferenceLine y={85} stroke={T.green} strokeDasharray="3 3" />
                      <Area type="monotone" dataKey="score" stroke={T.purple} fill="url(#scoreGrad)" strokeWidth={2} dot={{ fill: T.card, stroke: T.purple, strokeWidth: 2, r: 4 }} name="Score %" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>

              <div style={st.card}>
                <SH title="❤️ Pulso en reposo (lpm)" />
                {currentData.filter((d) => d.rhr > 0).length < 2 ? <Placeholder msg="Datos insuficientes para gráfica de RHR" T={T} /> : (
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={currentData.filter((d) => d.rhr > 0)} margin={{ top: 20, right: 20, bottom: 10, left: -20 }}>
                      <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
                      <YAxis tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} domain={["auto", "auto"]} />
                      <Tooltip content={tip} />
                      <Line type="monotone" dataKey="rhr" stroke={T.red} strokeWidth={2} dot={{ fill: T.card, stroke: T.red, strokeWidth: 2, r: 4 }} name="RHR (lpm)" />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div style={st.card}>
              <SH title="🔥 Tendencia de Recuperación" />
              {currentData.filter((d) => d.recovery > 0).length < 2 ? <Placeholder msg="Datos insuficientes para gráfica" T={T} /> : (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={currentData.filter((d) => d.recovery > 0)} margin={{ top: 20, right: 20, bottom: 10, left: -20 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
                    <YAxis tick={{ fill: T.muted, fontSize: 12, fontWeight: 600, fontFamily: T.font }} domain={[0, 100]} />
                    <Tooltip content={tip} />
                    <Line type="monotone" dataKey="recovery" stroke={T.green} strokeWidth={2} dot={{ fill: T.card, stroke: T.green, strokeWidth: 2, r: 4 }} name="Recovery %" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: FUERZA HEVY (CORREGIDO: RECIBE T, SETS Y TODAY COMO PROPS)
// ─────────────────────────────────────────────────────────────────────────────
const HEVY_MONTHS_ES = {
  ene: "01", enero: "01", jan: "01",
  feb: "02", febrero: "02",
  mar: "03", marzo: "03",
  abr: "04", abril: "04", apr: "04",
  may: "05", mayo: "05",
  jun: "06", junio: "06",
  jul: "07", julio: "07",
  ago: "08", agosto: "08", aug: "08",
  sep: "09", sept: "09", septiembre: "09", set: "09",
  oct: "10", octubre: "10",
  nov: "11", noviembre: "11",
  dic: "12", diciembre: "12", dec: "12",
};

function parseHevyDate(raw, fallbackDate) {
  if (!raw) return fallbackDate;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\.?\s+(?:de\s+)?(\d{4})/i);
  if (m) {
    const day = String(m[1]).padStart(2, "0");
    const monRaw = m[2].toLowerCase().replace(".", "");
    const mon = HEVY_MONTHS_ES[monRaw] || HEVY_MONTHS_ES[monRaw.slice(0, 3)] || "01";
    return `${m[3]}-${mon}-${day}`;
  }
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split("T")[0];
  }
  return fallbackDate;
}

function parseHevyCSV(text) {
  const rows = [];
  let row = [], cur = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; } else inQuotes = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") { row.push(cur.trim()); cur = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cur.trim());
        if (row.some((cell) => cell !== "")) rows.push(row);
        row = []; cur = "";
      } else cur += ch;
    }
  }
  if (cur !== "" || row.length > 0) {
    row.push(cur.trim());
    if (row.some((cell) => cell !== "")) rows.push(row);
  }
  return rows;
}

function formatHevySet(s) {
  const w = Number(s.weight_lbs), r = Number(s.reps), dur = Number(s.duration_seconds);
  if (w > 0 && r > 0) return `${r1(w)} lb × ${r}`;
  if (w > 0 && dur > 0) return `${r1(w)} lb × ${Math.round(dur)} s`;
  if (dur > 0 && (!r || r <= 0)) return `${Math.round(dur)} s`;
  if (r > 0) return `${r} reps`;
  if (w > 0) return `${r1(w)} lb`;
  if (dur > 0) return `${Math.round(dur)} s`;
  return "0 reps";
}

function FuerzaHevy({ sets = [], setSets, today, showToast, T }) {
  const st = mkS(T);
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ date: today, exercise: "", weight: "", reps: "" });
  const [editingSet, setEditingSet] = useState(null);
  const fileRef = useRef(null);

  const handleCSVUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = String(evt.target?.result || "");
      const rows = parseHevyCSV(content);
      if (rows.length < 2) return;

      const headers = rows[0].map((h) => h.toLowerCase().trim());
      const idx = (col) => headers.indexOf(col);
      const iTitle = idx("title"), iStart = idx("start_time"), iEnd = idx("end_time"),
        iEx = idx("exercise_title"), iSetIdx = idx("set_index"), iSetType = idx("set_type"),
        iWeight = idx("weight_lbs"), iReps = idx("reps"), iDur = idx("duration_seconds");

      let addedCount = 0;
      setSets((prev) => {
        const existingKeys = new Set(prev.map((item) => item.dedupKey).filter(Boolean));
        const fileOccurrence = {};
        const added = [];

        for (let r = 1; r < rows.length; r++) {
          const cols = rows[r];
          const exercise_title = iEx >= 0 ? (cols[iEx] || "").trim() : "";
          if (!exercise_title) continue;

          const title = iTitle >= 0 ? (cols[iTitle] || "").trim() : "";
          const start_time = iStart >= 0 ? (cols[iStart] || "").trim() : "";
          const end_time = iEnd >= 0 ? (cols[iEnd] || "").trim() : "";
          const set_index = iSetIdx >= 0 && cols[iSetIdx] !== "" ? Number(cols[iSetIdx]) : r;
          const set_type = iSetType >= 0 ? (cols[iSetType] || "normal").trim() : "normal";
          const weight_lbs = iWeight >= 0 && cols[iWeight] !== "" ? Number(cols[iWeight]) : 0;
          const reps = iReps >= 0 && cols[iReps] !== "" ? Number(cols[iReps]) : 0;
          const duration_seconds = iDur >= 0 && cols[iDur] !== "" ? Number(cols[iDur]) : 0;
          const date = parseHevyDate(start_time, today);

          const baseKey = `${start_time}|${title}|${exercise_title}|${set_index}`;
          const occ = (fileOccurrence[baseKey] || 0) + 1;
          fileOccurrence[baseKey] = occ;
          const dedupKey = `${baseKey}|${occ}`;
          if (existingKeys.has(dedupKey)) continue;
          existingKeys.add(dedupKey);

          added.push({
            id: uid() + r, dedupKey, date, title, start_time, end_time,
            exercise_title, set_index, set_type,
            weight_lbs: isNaN(weight_lbs) ? 0 : weight_lbs,
            reps: isNaN(reps) ? 0 : reps,
            duration_seconds: isNaN(duration_seconds) ? 0 : duration_seconds,
          });
        }
        addedCount = added.length;
        return [...prev, ...added];
      });
      if (showToast) showToast(`✅ Hevy CSV importado (${addedCount} series nuevas)`);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleAddSet = () => {
    const exName = addForm.exercise.trim();
    if (!addForm.date || !exName) return;
    const w = addForm.weight !== "" ? Number(addForm.weight) : 0;
    const r = addForm.reps !== "" ? Number(addForm.reps) : 0;
    setSets((prev) => [
      ...prev,
      {
        id: uid(),
        dedupKey: `manual|${Date.now()}|${Math.random()}`,
        date: addForm.date, title: "Entrenamiento", start_time: addForm.date, end_time: "",
        exercise_title: exName,
        set_index: prev.filter((s) => s.date === addForm.date && s.exercise_title === exName).length,
        set_type: "normal",
        weight_lbs: isNaN(w) ? 0 : w,
        reps: isNaN(r) ? 0 : r,
        duration_seconds: 0,
      },
    ]);
    setAddForm((p) => ({ ...p, weight: "", reps: "" }));
    setShowAdd(false);
  };

  const handleSaveEdit = () => {
    if (!editingSet) return;
    const w = editingSet.weight_lbs !== "" ? Number(editingSet.weight_lbs) : 0;
    const r = editingSet.reps !== "" ? Number(editingSet.reps) : 0;
    setSets((prev) => prev.map((s) => (s.id === editingSet.id ? { ...s, weight_lbs: isNaN(w) ? 0 : w, reps: isNaN(r) ? 0 : r } : s)));
    setEditingSet(null);
  };

  const workoutsByDay = useMemo(() => {
    const map = {};
    (sets || []).forEach((s) => {
      const d = s.date || today;
      if (!map[d]) map[d] = { date: d, titles: new Set(), exercises: {}, exOrder: [] };
      if (s.title) map[d].titles.add(s.title);
      const ex = s.exercise_title || "Ejercicio";
      if (!map[d].exercises[ex]) { map[d].exercises[ex] = []; map[d].exOrder.push(ex); }
      map[d].exercises[ex].push(s);
    });
    return Object.values(map)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((day) => ({
        date: day.date,
        title: [...day.titles].join(" · "),
        exercises: day.exOrder.map((exName) => ({ name: exName, series: day.exercises[exName] })),
      }));
  }, [sets, today]);

  const knownExercises = useMemo(() => [...new Set((sets || []).map((x) => x.exercise_title).filter(Boolean))].sort(), [sets]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleCSVUpload} style={{ display: "none" }} />

      <div style={{ ...st.card, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Control de fuerza (Hevy)</div>
          <div style={{ fontSize: 12, color: T.muted, marginTop: 2 }}>{workoutsByDay.length} días registrados · {sets.length} series totales</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={st.btnSm} onClick={() => fileRef.current?.click()}>Importar CSV de Hevy</button>
          <button type="button" style={{ ...st.btnSm, background: T.btn, color: T.btnt, border: "none" }} onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? "Cerrar formulario" : "Agregar serie"}
          </button>
        </div>
      </div>

      {showAdd && (
        <div style={{ ...st.card, border: `1px solid ${T.accent}` }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Agregar serie</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 12 }}>
            <div><span style={st.lbl}>Fecha</span><input style={st.inp} type="date" value={addForm.date} onChange={(e) => setAddForm((p) => ({ ...p, date: e.target.value }))} /></div>
            <div>
              <span style={st.lbl}>Ejercicio</span>
              <input style={st.inp} type="text" list="hevy-exercises-list" placeholder="Nombre del ejercicio" value={addForm.exercise} onChange={(e) => setAddForm((p) => ({ ...p, exercise: e.target.value }))} />
              <datalist id="hevy-exercises-list">{knownExercises.map((ex) => <option key={ex} value={ex} />)}</datalist>
            </div>
            <div><span style={st.lbl}>Peso (lb)</span><input style={st.inp} type="number" step="0.5" placeholder="0" value={addForm.weight} onChange={(e) => setAddForm((p) => ({ ...p, weight: e.target.value }))} /></div>
            <div><span style={st.lbl}>Reps</span><input style={st.inp} type="number" placeholder="0" value={addForm.reps} onChange={(e) => setAddForm((p) => ({ ...p, reps: e.target.value }))} /></div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={{ ...st.btn, width: "auto" }} onClick={handleAddSet}>Guardar serie</button>
            <button type="button" style={st.btnSm} onClick={() => setShowAdd(false)}>Cancelar</button>
          </div>
        </div>
      )}

      {editingSet && (
        <div style={{ ...st.card, border: `1px solid ${T.accent}` }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Editar serie · {editingSet.exercise_title} ({editingSet.date})</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 12 }}>
            <div><span style={st.lbl}>Peso (lb)</span><input style={st.inp} type="number" step="0.5" value={editingSet.weight_lbs} onChange={(e) => setEditingSet((p) => ({ ...p, weight_lbs: e.target.value }))} /></div>
            <div><span style={st.lbl}>Reps</span><input style={st.inp} type="number" value={editingSet.reps} onChange={(e) => setEditingSet((p) => ({ ...p, reps: e.target.value }))} /></div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={{ ...st.btnSm, background: T.green, color: T.btnt, border: "none" }} onClick={handleSaveEdit}>Guardar cambios</button>
            <button type="button" style={{ ...st.btnSm, background: T.red, color: "#FFFFFF", border: "none" }} onClick={() => { setSets((p) => p.filter((s) => s.id !== editingSet.id)); setEditingSet(null); }}>Eliminar serie</button>
            <button type="button" style={st.btnSm} onClick={() => setEditingSet(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {workoutsByDay.length === 0 ? (
        <div style={st.card}><Placeholder msg="Sin entrenamientos registrados. Importá tu archivo CSV de Hevy o agregá una serie." T={T} /></div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {workoutsByDay.map((day) => {
            const fmtDay = new Date(day.date + "T12:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short", year: "numeric" });
            return (
              <div key={day.date} style={st.card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14, borderBottom: `1px solid ${T.border}`, paddingBottom: 10, flexWrap: "wrap", gap: 8 }}>
                  <div style={{ fontSize: 16, fontWeight: 600, color: T.accent }}>{fmtDay.charAt(0).toUpperCase() + fmtDay.slice(1)}</div>
                  <div style={{ fontSize: 12, color: T.muted, fontVariantNumeric: "tabular-nums" }}>{day.title ? `${day.title} · ` : ""}{day.date}</div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {day.exercises.map((ex) => (
                    <div key={ex.name} style={{ ...st.card2, padding: "12px 14px" }}>
                      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>{ex.name}</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {ex.series.map((s, idx) => {
                          const isSelected = editingSet?.id === s.id;
                          return (
                            <button key={s.id || idx} type="button" onClick={() => setEditingSet({ ...s })}
                              style={{
                                background: isSelected ? T.accentDim : T.card, color: isSelected ? T.accent : T.text,
                                border: `1px solid ${isSelected ? T.accent : T.border}`, borderRadius: 6,
                                padding: "6px 12px", fontSize: 13, fontWeight: 500, fontFamily: T.font, fontVariantNumeric: "tabular-nums", cursor: "pointer"
                              }}>
                              {formatHevySet(s)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: RUNNING & ACTIVIDADES GARMIN (CORREGIDO + HISTORIAL + TODOS LOS DEPORTES)
// ─────────────────────────────────────────────────────────────────────────────
function Running({ runs = [], setRuns, garminActivities = [], runGoal, setRunGoal, targetTime, setTargetTime, shoes = [], setShoes, activeDate, T }) {
  const st = mkS(T);
  const [form, setForm] = useState({ date: activeDate, km: "", time: "", lpm: "", ppm: "", shoe: "" });
  const [editId, setEId] = useState(null);
  const [editRow, setER] = useState({});
  const [sportFilter, setSportFilter] = useState("all");

  const requiredPace = calcPace(runGoal, targetTime);
  const reqSecs = paceToSecs(requiredPace);

  const [syncedDate, setSyncedDate] = useState(activeDate);
  if (syncedDate !== activeDate) {
    setSyncedDate(activeDate);
    setForm((p) => ({ ...p, date: activeDate }));
  }

  const tip = (p) => <ChartTip {...p} T={T} />;

  // FIXED: sort runs chronologically for chart and reverse-chronologically for history
  const sortedRuns = useMemo(() => [...runs].sort((a, b) => (a.date || "").localeCompare(b.date || "")), [runs]);
  const validPaces = sortedRuns.map((r) => paceToSecs(r.pace)).filter((s) => s > 0);
  const bestPaceSecs = validPaces.length ? Math.min(...validPaces) : 0;
  const avgPaceSecs = validPaces.length ? validPaces.reduce((a, b) => a + b, 0) / validPaces.length : 0;

  const handleShoeChange = (e) => {
    const val = e.target.value;
    if (val === "__new__") {
      const newS = window.prompt("Nombre de los nuevos tenis:");
      if (newS && newS.trim()) {
        setShoes((p) => [...p, newS.trim()]);
        setForm((p) => ({ ...p, shoe: newS.trim() }));
      }
    } else {
      setForm((p) => ({ ...p, shoe: val }));
    }
  };

  const add = () => {
    if (!form.km || !form.time) return;
    setRuns((p) => [...p, { ...form, km: +form.km, pace: calcPace(+form.km, form.time), id: uid() }]);
    setForm({ date: activeDate, km: "", time: "", lpm: "", ppm: "", shoe: "" });
  };

  const saveEd = () => {
    setRuns((p) => p.map((r) => (r.id === editId ? { ...r, ...editRow, km: +editRow.km, pace: calcPace(+editRow.km, editRow.time) } : r)));
    setEId(null);
  };

  const sportTypes = useMemo(() => {
    const set = new Set((garminActivities || []).map((a) => a.typeKey).filter(Boolean));
    return ["all", ...set];
  }, [garminActivities]);

  const filteredActivities = useMemo(() => {
    if (sportFilter === "all") return garminActivities;
    return garminActivities.filter((a) => a.typeKey === sportFilter);
  }, [garminActivities, sportFilter]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Actividades sincronizadas de Garmin (Todos los deportes) */}
      <div style={st.card}>
        <SH
          title={`⌚ Actividades de Garmin (${filteredActivities.length})`}
          right={
            sportTypes.length > 1 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {sportTypes.map((t) => (
                  <button key={t} type="button" style={{ ...st.ghost(sportFilter === t), padding: "5px 12px", fontSize: 12 }} onClick={() => setSportFilter(t)}>
                    {t === "all" ? "Todas" : ACTIVITY_LABELS[t] || t}
                  </button>
                ))}
              </div>
            )
          }
        />
        {filteredActivities.length === 0 ? (
          <Placeholder msg="Presioná 'Sync Garmin' arriba para traer tus actividades de Garmin Connect" T={T} />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 420, overflowY: "auto" }}>
            {filteredActivities.map((a) => (
              <div key={a.garminActivityId} style={{ ...st.card2, padding: 14, borderLeft: a.date === activeDate ? `3px solid ${T.accent}` : `1px solid ${T.border}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    {a.name}{" "}
                    <span style={{ fontSize: 12, color: T.accent, fontWeight: 500 }}>· {ACTIVITY_LABELS[a.typeKey] || a.typeKey}</span>
                  </div>
                  <div style={{ fontSize: 12, color: T.muted, fontVariantNumeric: "tabular-nums" }}>
                    {a.date} · {fmtSecDur(a.durationSec)}
                    {a.km > 0 ? ` · ${a.km} km` : ""}
                    {a.pace && a.pace !== "--:--" ? ` · ${a.pace}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: T.muted, fontVariantNumeric: "tabular-nums" }}>
                  {a.calories != null && <span>Kcal: <b style={{ color: T.text }}>{fmtN(a.calories)}</b></span>}
                  {a.avgHR != null && <span>FC: <b style={{ color: T.text }}>{a.avgHR}</b>{a.maxHR ? ` / ${a.maxHR}` : ""} lpm</span>}
                  {a.cadence != null && <span>Cadencia: <b style={{ color: T.text }}>{a.cadence} ppm</b></span>}
                  {a.trainingLoad != null && <span>Carga: <b style={{ color: T.green }}>{a.trainingLoad}</b></span>}
                  {a.aerobicTE != null && <span>TE Aer: <b style={{ color: T.text }}>{a.aerobicTE}</b></span>}
                  {a.anaerobicTE != null && a.anaerobicTE > 0 && <span>Anaer: <b style={{ color: T.orange }}>{a.anaerobicTE}</b></span>}
                  {a.elevationGain != null && a.elevationGain > 0 && <span>Desnivel: <b style={{ color: T.text }}>+{a.elevationGain} m</b></span>}
                  {a.diffBodyBattery != null && <span>Body Battery: <b style={{ color: T.red }}>{a.diffBodyBattery}</b></span>}
                </div>
                <HRZonesBar zones={a.hrZones} T={T} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Meta de Running */}
      <div style={{ ...st.card2, background: T.accentDim, border: `1px solid ${T.accent}`, display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: T.accent, marginBottom: 4 }}>🏁 Meta Running: {runGoal} km</div>
          <div style={{ fontSize: 12, color: T.muted }}>Ritmo actual evaluado vs objetivo de {targetTime}</div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 600, color: T.accent, display: "block", marginBottom: 4 }}>Tiempo Obj. (hh:mm:ss)</span>
            <input style={{ ...st.inp, width: 120, padding: "6px 10px" }} type="text" value={targetTime} onChange={(e) => setTargetTime(e.target.value)} />
          </div>
          <div style={{ background: T.card, border: `1px solid ${T.border}`, padding: "6px 14px", borderRadius: 6, textAlign: "center" }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: T.muted, display: "block" }}>Ritmo Req.</span>
            <span style={{ fontSize: 20, fontWeight: 600, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{requiredPace}</span>
          </div>
        </div>
      </div>

      <div style={st.g2}>
        <div style={{ ...st.card, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
          <SH title="🏃 Telemetría de ritmo"
            right={
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={st.lbl}>Distancia:</span>
                <input style={{ ...st.inp, width: 70, padding: "4px 8px", fontSize: 13 }} type="number" step="0.1"
                  value={runGoal} onChange={(e) => setRunGoal(+e.target.value || 21.1)} />
              </div>
            } />
          <PaceRing currentPaceSecs={avgPaceSecs} targetPaceSecs={reqSecs} T={T} />
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", justifyContent: "center", marginTop: 12 }}>
            {[{ l: "Req", v: requiredPace, c: T.muted }, { l: "Avg", v: avgPaceSecs ? secsToPace(avgPaceSecs) : "—", c: T.blue }, { l: "Best", v: bestPaceSecs ? secsToPace(bestPaceSecs) : "—", c: T.green }].map((m) => (
              <div key={m.l} style={{ textAlign: "center", background: T.card2, border: `1px solid ${T.border}`, padding: "6px 14px", borderRadius: 4 }}>
                <div style={{ fontSize: 11, color: T.muted, fontWeight: 600 }}>{m.l}</div>
                <div style={{ fontSize: 20, fontWeight: 600, color: m.c, fontVariantNumeric: "tabular-nums" }}>{m.v}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={st.card}>
          <SH title="➕ Registrar carrera manual" />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
            {[["Fecha", "date", "date"], ["Dist (km)", "km", "number"], ["Tiempo (hh:mm:ss)", "time", "text"], ["HR avg", "lpm", "number"], ["Cadencia", "ppm", "number"]].map(([l, k, t]) => (
              <div key={k}><span style={st.lbl}>{l}</span>
                <input style={st.inp} type={t} step={k === "km" ? "0.1" : undefined} value={form[k]} onChange={(e) => setForm((p) => ({ ...p, [k]: e.target.value }))} /></div>
            ))}
            <div>
              <span style={st.lbl}>Tenis</span>
              <select style={st.sel} value={form.shoe} onChange={handleShoeChange}>
                <option value="" disabled>-- Seleccionar --</option>
                {shoes.map((s) => <option key={s} value={s}>{s}</option>)}
                <option value="__new__">+ Añadir nuevo</option>
              </select>
            </div>
            <div style={{ gridColumn: "span 2", marginTop: 8, background: T.card2, border: `1px solid ${T.border}`, padding: "10px", borderRadius: 6 }}>
              <span style={st.lbl}>Ritmo calculado</span>
              <div style={{ fontSize: 24, fontWeight: 600, color: T.accent, fontVariantNumeric: "tabular-nums" }}>{calcPace(+form.km, form.time)}</div>
            </div>
          </div>
          <button style={st.btn} onClick={add}>Guardar datos de carrera</button>
        </div>
      </div>

      <div style={st.card}>
        <SH title="📈 Evolución de distancia (Running)" right={<span style={{ fontSize: 12, color: T.muted }}>{sortedRuns.length} registros</span>} />
        {sortedRuns.length < 2 ? <Placeholder msg="Se necesitan al menos 2 carreras para ver la gráfica" T={T} /> : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={sortedRuns} margin={{ top: 10, right: 10, bottom: 0, left: -22 }}>
              <CartesianGrid strokeDasharray="2 2" stroke={T.border} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} tickFormatter={(d) => d.slice(5)} />
              <YAxis tick={{ fill: T.muted, fontSize: 12, fontFamily: T.font }} />
              <Tooltip content={tip} />
              <Line type="linear" dataKey="km" stroke={T.accent} strokeWidth={2} dot={{ fill: T.card, stroke: T.accent, strokeWidth: 2, r: 4 }} activeDot={{ r: 6, fill: T.accent }} name="Km" />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* RESTORED: Editable/deletable Running log history */}
      {sortedRuns.length > 0 && (
        <div style={{ ...st.card, overflowX: "auto" }}>
          <SH title="📋 Historial de carreras" right={<span style={{ fontSize: 12, color: T.muted }}>{sortedRuns.length} registros</span>} />
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 340, overflowY: "auto" }}>
            {[...sortedRuns].reverse().map((r) =>
              editId === r.id ? (
                <EditRow key={r.id}
                  fields={[
                    { k: "date", l: "Fecha", t: "date" },
                    { k: "km", l: "Km", t: "number", step: "0.1" },
                    { k: "time", l: "Tiempo" },
                    { k: "shoe", l: "Tenis" },
                    { k: "lpm", l: "HR", t: "number" },
                    { k: "ppm", l: "Cadencia", t: "number" },
                  ]}
                  vals={editRow} onChange={(k, v) => setER((p) => ({ ...p, [k]: v }))} onSave={saveEd} onCancel={() => setEId(null)} T={T} />
              ) : (
                <div key={r.id} style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10,
                  padding: "10px 14px", background: r.date === activeDate ? T.accentDim : T.card2,
                  borderRadius: 6, border: `1px solid ${T.border}`, fontSize: 13, fontVariantNumeric: "tabular-nums"
                }}>
                  <span style={{ fontWeight: 600 }}>{r.date}</span>
                  <span style={{ color: T.accent, fontWeight: 600 }}>{r.km} km</span>
                  <span style={{ color: T.muted }}>{r.time}</span>
                  <span style={{ color: T.teal, fontWeight: 600 }}>{r.pace}</span>
                  {r.shoe && <span style={{ color: T.purple }}>{r.shoe}</span>}
                  {r.lpm && <span style={{ color: T.muted }}>{r.lpm} lpm</span>}
                  {r.ppm && <span style={{ color: T.muted }}>{r.ppm} ppm</span>}
                  {r.source === "garmin" && <span style={{ fontSize: 11, color: T.accent, background: T.accentDim, padding: "2px 6px", borderRadius: 4 }}>Garmin</span>}
                  <div style={{ display: "flex", gap: 4 }}>
                    <button style={st.icon()} onClick={() => { setEId(r.id); setER({ date: r.date, km: r.km, time: r.time, shoe: r.shoe || "", lpm: r.lpm || "", ppm: r.ppm || "" }); }}>
                      <EditIcon color={T.accent} />
                    </button>
                    <button style={st.icon()} onClick={() => setRuns((p) => p.filter((x) => x.id !== r.id))}>
                      <DeleteIcon color={T.red} />
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: AJUSTES (SISTEMA, GARMIN CONNECT API, PERFIL Y METAS)
// ─────────────────────────────────────────────────────────────────────────────
function Ajustes({ theme, toggleTheme, exportJSON, importRef, onCloudSave, onCloudLoad, cloudBusy, goals, setGoals, userHeight, setUserHeight, waterGoalMl, setWaterGoalMl, garminMeta, setGarminMeta, garminSyncing, onSyncGarmin, apiHealth, T }) {
  const st = mkS(T);
  const [editG, setEG] = useState(false);

  const lastSyncText = garminMeta?.lastSyncAt
    ? new Date(garminMeta.lastSyncAt).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "Nunca sincronizado";
  const lastCronText = apiHealth?.lastCronSyncAt
    ? new Date(apiHealth.lastCronSyncAt).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Garmin Connect Official API Panel */}
      <div style={st.card}>
        <SH
          title="⌚ Garmin Connect (Personal API oficial)"
          right={
            <span style={{
              fontSize: 12, fontWeight: 600, padding: "4px 10px", borderRadius: 12,
              background: apiHealth?.garminConfigured ? `${T.green}22` : `${T.orange}22`,
              color: apiHealth?.garminConfigured ? T.green : T.orange,
            }}>
              {apiHealth == null ? "Verificando..." : apiHealth.garminConfigured ? "● Auto-sync cada 2h en Cloudflare" : "● Falta secreto GARMIN_API_KEY"}
            </span>
          }
        />
        <div style={{ fontSize: 13, color: T.muted, marginBottom: 14, lineHeight: 1.5 }}>
          Sincronización automática cada <b>2 horas</b> en Cloudflare (sin terminal ni navegador abierto): sueño y etapas, HRV con baseline personal, pulso en reposo/mín/máx, Body Battery, estrés, pasos, calorías, intensidad, SpO2, respiración, hidratación, VO2 Max y actividades.
          <br />
          Último sync en este navegador: <b style={{ color: T.text }}>{lastSyncText}</b>
          {lastCronText && <> · Último sync en Cloudflare: <b style={{ color: T.text }}>{lastCronText}</b></>}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          {[7, 14, 30, 90].map((d) => (
            <button key={d} type="button" disabled={garminSyncing} onClick={() => onSyncGarmin(d)}
              style={{ ...st.btnSm, background: d === 14 ? T.btn : T.card3, color: d === 14 ? T.btnt : T.text, border: d === 14 ? "none" : `1px solid ${T.border}`, opacity: garminSyncing ? 0.6 : 1 }}>
              {garminSyncing ? "Sincronizando..." : `Sincronizar últimos ${d} días`}
            </button>
          ))}
        </div>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: T.text, cursor: "pointer" }}>
          <input type="checkbox" checked={garminMeta?.autoSync !== false}
            onChange={(e) => setGarminMeta((p) => ({ ...p, autoSync: e.target.checked }))} />
          Actualizar automáticamente al abrir y cada 2 horas
        </label>
      </div>

      {/* Sistema y Respaldo */}
      <div style={st.card}>
        <SH title="⚙️ Sistema, Perfil y Respaldo en la nube" />
        <div style={{ fontSize: 12, color: T.muted, marginBottom: 12, lineHeight: 1.5 }}>
          ¿Tenías datos guardados en otro navegador o en <code>localhost:5173</code>? Presioná <b>Subir a la nube</b> allá y luego <b>Traer de la nube</b> acá para tener todo tu historial sincronizado en cualquier dispositivo.
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <button onClick={toggleTheme} style={st.btnSm}>
            {theme === "dark" ? "☀️ Cambiar a Modo Claro" : "🌙 Cambiar a Modo Oscuro"}
          </button>
          <button type="button" disabled={cloudBusy} onClick={onCloudSave} style={{ ...st.btnSm, background: T.accentDim, color: T.accent, border: `1px solid ${T.accent}`, opacity: cloudBusy ? 0.6 : 1 }}>
            ☁️ Subir datos a la nube
          </button>
          <button type="button" disabled={cloudBusy} onClick={onCloudLoad} style={{ ...st.btnSm, opacity: cloudBusy ? 0.6 : 1 }}>
            ☁️ Traer datos de la nube
          </button>
          <button onClick={() => importRef.current?.click()} style={st.btnSm}>↑ Importar JSON</button>
          <button onClick={exportJSON} style={st.btnSm}>↓ Exportar JSON</button>
          <div style={{ minWidth: 110 }}>
            <span style={st.lbl}>Altura (cm)</span>
            <input style={{ ...st.inp, padding: "7px 10px" }} type="number" value={userHeight}
              onChange={(e) => setUserHeight(Number(e.target.value) || 181)} />
          </div>
          <div style={{ minWidth: 130 }}>
            <span style={st.lbl}>Meta agua (ml)</span>
            <input style={{ ...st.inp, padding: "7px 10px" }} type="number" step="100" value={waterGoalMl}
              onChange={(e) => setWaterGoalMl(Number(e.target.value) || 3000)} />
          </div>
        </div>
      </div>

      {/* Metas Nutricionales */}
      <div style={st.card}>
        <SH title="🎯 Metas Nutricionales" right={<button style={st.btnSm} onClick={() => setEG((o) => !o)}>{editG ? "✓ Guardar Metas" : "✏️ Editar Metas"}</button>} />
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          {[["Calorías", "cal", goals.cal, T.accent], ["Proteína", "p", goals.p, T.green], ["Carbohidratos", "c", goals.c, T.blue], ["Grasas", "g", goals.g, T.purple]].map(([l, k, v, c]) =>
            editG ? (
              <div key={k} style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 100 }}>
                <span style={st.lbl}>{l}</span>
                <input style={{ ...st.inp, padding: "6px 10px", fontSize: 13 }} type="number" value={v}
                  onChange={(e) => setGoals((p) => ({ ...p, [k]: +e.target.value }))} />
              </div>
            ) : (
              <div key={k} style={{ textAlign: "left", minWidth: 100 }}>
                <div style={{ fontSize: 12, color: T.muted, fontWeight: 600 }}>{l}</div>
                <div style={{ fontSize: 26, fontWeight: 600, color: c, fontVariantNumeric: "tabular-nums" }}>{fmtN(v)}</div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  useEffect(() => {
    const l = document.createElement("link");
    l.href = "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap";
    l.rel = "stylesheet";
    document.head.appendChild(l);

    const style = document.createElement("style");
    style.innerHTML = `
      * { font-family: 'DM Sans', sans-serif; box-sizing: border-box; }
      body { margin: 0; padding: 0; }
      @keyframes aristeia-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      .aristeia-spin { animation: aristeia-spin 1s linear infinite; }
      @media (prefers-reduced-motion: reduce) {
        * { transition: none !important; animation: none !important; }
      }
    `;
    document.head.appendChild(style);

    return () => {
      try { document.head.removeChild(l); document.head.removeChild(style); } catch { /* ignore */ }
    };
  }, []);

  // FIXED: dynamic today so tab open past midnight always updates
  const [today, setToday] = useState(getLocalYYYYMMDD);
  useEffect(() => {
    const checkDate = () => {
      const now = getLocalYYYYMMDD();
      setToday((prev) => (prev !== now ? now : prev));
    };
    const iv = setInterval(checkDate, 60000);
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, []);

  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem(LS + "theme");
    if (savedTheme) {
      try { return JSON.parse(savedTheme); } catch { /* fallback */ }
    }
    const isDark = lsGet("dark", true);
    return isDark ? "dark" : "light";
  });

  const T = theme === "dark" ? DARK : LIGHT;
  const [activeDate, setActiveDate] = useState(getLocalYYYYMMDD);
  const [tab, setTab] = useState("dashboard");

  // EXACT SAME LOCALSTORAGE KEYS — 100% BACKWARD COMPATIBLE WITH EXISTING DATA
  const [healthLog, setHL] = useState(() => lsGet("hl", SEED_HEALTH));
  const [foodLog, setFL] = useState(() => lsGet("fl", []));
  const [db, setDb] = useState(() => lsGet("db", SEED_DB));
  const [strLog, setStr] = useState(() => lsGet("str", []));
  const [hevySets, setHevySets] = useState(() => lsGet("hevy", []));
  const [runs, setRuns] = useState(() => lsGet("runs", []));
  const [bios, setBios] = useState(() => lsGet("bios", []));
  const [shoes, setShoes] = useState(() => lsGet("shoes", []));
  const [goals, setGoals] = useState(() => lsGet("goals", { ...DEFAULT_GOALS }));
  const [program, setProg] = useState(() => lsGet("prog", "Hipertrofia"));
  const [plans, setPlans] = useState(() => lsGet("plans", Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, { ...v }]))));
  const [projects, setProjs] = useState(() => lsGet("projs", {}));
  const [runGoal, setRunGoal] = useState(() => lsGet("runGoal", 21.1));
  const [targetTime, setTargetTime] = useState(() => lsGet("targetTime", "02:00:00"));
  const [sidebarOpen, setSidebarOpen] = useState(() => lsGet("sidebar", true));

  // Additive keys (never touch existing data)
  const [userHeight, setUserHeight] = useState(() => lsGet("height", 181));
  const [waterGoalMl, setWaterGoalMl] = useState(() => lsGet("waterGoalMl", 3000));
  const [garminActivities, setGarminActivities] = useState(() => lsGet("garminActivities", []));
  const [garminMeta, setGarminMeta] = useState(() => lsGet("garminMeta", { lastSyncAt: null, latestVo2Max: null, autoSync: true }));
  const [planConfig, setPlanConfig] = useState(() => lsGet("planConfig", DEFAULT_RECOMP_PLAN));
  const [planLogs, setPlanLogs] = useState(() => lsGet("planLogs", {}));
  const [planMeasurements, setPlanMeasurements] = useState(() => lsGet("planMeasurements", []));
  const [planWeekNotes, setPlanWeekNotes] = useState(() => lsGet("planWeekNotes", {}));

  const [regMenuOpen, setRegMenuOpen] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [garminSyncing, setGarminSyncing] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [apiHealth, setApiHealth] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((text, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const onStorageErr = useCallback(() => {
    showToast("⚠️ Almacenamiento del navegador casi lleno. Exportá un backup JSON.", true);
  }, [showToast]);

  useEffect(() => { lsSet("theme", theme, onStorageErr); }, [theme, onStorageErr]);
  useEffect(() => { lsSet("hl", healthLog, onStorageErr); }, [healthLog, onStorageErr]);
  useEffect(() => { lsSet("fl", foodLog, onStorageErr); }, [foodLog, onStorageErr]);
  useEffect(() => { lsSet("db", db, onStorageErr); }, [db, onStorageErr]);
  useEffect(() => { lsSet("str", strLog, onStorageErr); }, [strLog, onStorageErr]);
  useEffect(() => { lsSet("hevy", hevySets, onStorageErr); }, [hevySets, onStorageErr]);
  useEffect(() => { lsSet("runs", runs, onStorageErr); }, [runs, onStorageErr]);
  useEffect(() => { lsSet("bios", bios, onStorageErr); }, [bios, onStorageErr]);
  useEffect(() => { lsSet("shoes", shoes, onStorageErr); }, [shoes, onStorageErr]);
  useEffect(() => { lsSet("goals", goals, onStorageErr); }, [goals, onStorageErr]);
  useEffect(() => { lsSet("prog", program, onStorageErr); }, [program, onStorageErr]);
  useEffect(() => { lsSet("plans", plans, onStorageErr); }, [plans, onStorageErr]);
  useEffect(() => { lsSet("projs", projects, onStorageErr); }, [projects, onStorageErr]);
  useEffect(() => { lsSet("runGoal", runGoal, onStorageErr); }, [runGoal, onStorageErr]);
  useEffect(() => { lsSet("targetTime", targetTime, onStorageErr); }, [targetTime, onStorageErr]);
  useEffect(() => { lsSet("sidebar", sidebarOpen, onStorageErr); }, [sidebarOpen, onStorageErr]);
  useEffect(() => { lsSet("height", userHeight, onStorageErr); }, [userHeight, onStorageErr]);
  useEffect(() => { lsSet("waterGoalMl", waterGoalMl, onStorageErr); }, [waterGoalMl, onStorageErr]);
  useEffect(() => { lsSet("garminActivities", garminActivities, onStorageErr); }, [garminActivities, onStorageErr]);
  useEffect(() => { lsSet("planConfig", planConfig, onStorageErr); }, [planConfig, onStorageErr]);
  useEffect(() => { lsSet("planLogs", planLogs, onStorageErr); }, [planLogs, onStorageErr]);
  useEffect(() => { lsSet("planMeasurements", planMeasurements, onStorageErr); }, [planMeasurements, onStorageErr]);
  useEffect(() => { lsSet("planWeekNotes", planWeekNotes, onStorageErr); }, [planWeekNotes, onStorageErr]);

  const handleApplyRecompSplit = useCallback(() => {
    setPlans((prev) => ({ ...prev, Recomposición: { ...RECOMP_WEEKLY_SPLIT } }));
    setProg("Recomposición");
    showToast("✅ Rutina fija de Recomposición (Lun–Vie) aplicada");
  }, [showToast]);

  const handleQuickAddFood = useCallback((date, item) => {
    if (!item) return;
    setFL((prev) => [
      ...prev,
      {
        date,
        id: uid(),
        name: item.name,
        qty: 1,
        unit: item.unit,
        cal: Math.round(item.cal),
        p: r1(item.p),
        c: r1(item.c),
        g: r1(item.g),
        unitCal: item.cal,
        unitP: item.p,
        unitC: item.c,
        unitG: item.g,
      },
    ]);
    showToast(`✅ +${item.name} (${item.cal} kcal)`);
  }, [showToast]);

  const handleAdjustWater = useCallback((date, deltaMl, exactMl = null) => {
    setHL((prev) => {
      const idx = prev.findIndex((d) => d.date === date);
      const existing = idx >= 0 ? prev[idx] : { date, goals: { ...DEFAULT_GOALS } };
      const nextMl = exactMl != null
        ? Math.max(0, Math.round(exactMl))
        : Math.max(0, Math.round((existing.hydrationMl || 0) + deltaMl));
      const updated = { ...existing, hydrationMl: nextMl, hydrationManual: true };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      }
      return [...prev, updated].sort((a, b) => a.date.localeCompare(b.date));
    });
  }, []);
  useEffect(() => { lsSet("garminMeta", garminMeta, onStorageErr); }, [garminMeta, onStorageErr]);

  const applyGarminPayload = useCallback((data) => {
    setHL((prev) => mergeGarminDays(prev, data.days, DEFAULT_GOALS));
    if (Array.isArray(data.activities)) {
      setGarminActivities((prev) => mergeGarminActivities(prev, data.activities));
    }
    if (Array.isArray(data.runs) && data.runs.length > 0) {
      setRuns((prev) => mergeGarminRuns(prev, data.runs, uid));
    }
    if (Array.isArray(data.biometrics) && data.biometrics.length > 0) {
      setBios((prev) => mergeGarminBiometrics(prev, data.biometrics, userHeight, uid));
    }
    setGarminMeta((prev) => ({
      ...prev,
      lastSyncAt: data.syncedAt,
      latestVo2Max: data.summary?.latestVo2Max || prev.latestVo2Max || null,
    }));
  }, [userHeight]);

  // Garmin sync handler (live when user clicks, cached when automatic)
  const handleSyncGarmin = useCallback(async (days = 14, silent = false, preferCache = false) => {
    if (garminSyncing) return;
    setGarminSyncing(true);
    try {
      const activitiesLimit = days >= 60 ? 80 : days >= 30 ? 50 : 35;
      const data = preferCache
        ? await fetchGarminCached()
        : await fetchGarminSync({ days, to: getLocalYYYYMMDD(), activitiesLimit });

      applyGarminPayload(data);

      if (!silent) {
        showToast(
          `✅ Garmin sincronizado: ${data.summary?.daysCount || 0} días y ${data.summary?.activitiesCount || 0} actividades`
        );
      }
    } catch (err) {
      if (!silent) {
        showToast(`❌ ${err.message}`, true);
      }
    } finally {
      setGarminSyncing(false);
    }
  }, [garminSyncing, applyGarminPayload, showToast]);

  // Check API health + pull latest 2-hour Cloudflare Cron sync on open + repeat every 2 hours
  const autoSyncedRef = useRef(false);
  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (!active || !info) return;
        setApiHealth(info);
        if (info.garminConfigured && !autoSyncedRef.current && garminMeta?.autoSync !== false) {
          autoSyncedRef.current = true;
          handleSyncGarmin(14, true, true);
        }
      })
      .catch(() => {
        if (active) setApiHealth({ ok: false, garminConfigured: false });
      });

    const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
    const iv = setInterval(() => {
      if (garminMeta?.autoSync !== false) {
        handleSyncGarmin(14, true, true);
      }
    }, TWO_HOURS_MS);

    return () => {
      active = false;
      clearInterval(iv);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const applyBackupObject = useCallback((d) => {
    if (Array.isArray(d.healthLog)) setHL(d.healthLog);
    if (Array.isArray(d.garminLog)) setHL((prev) => mergeGarminDays(prev, d.garminLog, DEFAULT_GOALS));
    if (Array.isArray(d.foodLog)) setFL(d.foodLog);
    if (Array.isArray(d.nutritionDB)) setDb(d.nutritionDB);
    if (Array.isArray(d.strengthLog)) setStr(d.strengthLog);
    if (Array.isArray(d.hevySets)) setHevySets(d.hevySets);
    if (Array.isArray(d.runs)) setRuns(d.runs);
    if (Array.isArray(d.biometrics)) setBios(d.biometrics);
    if (Array.isArray(d.shoes)) setShoes(d.shoes);
    if (Array.isArray(d.garminActivities)) setGarminActivities(d.garminActivities);
    if (d.goals && typeof d.goals === "object") setGoals(d.goals);
    if (typeof d.program === "string") setProg(d.program);
    if (d.weeklyPlans && typeof d.weeklyPlans === "object") setPlans(d.weeklyPlans);
    if (d.projects && typeof d.projects === "object") setProjs(d.projects);
    if (typeof d.runGoal === "number") setRunGoal(d.runGoal);
    if (typeof d.targetTime === "string") setTargetTime(d.targetTime);
    if (typeof d.userHeight === "number") setUserHeight(d.userHeight);
    if (typeof d.waterGoalMl === "number") setWaterGoalMl(d.waterGoalMl);
    if (d.planConfig && typeof d.planConfig === "object") setPlanConfig(d.planConfig);
    if (d.planLogs && typeof d.planLogs === "object") setPlanLogs(d.planLogs);
    if (Array.isArray(d.planMeasurements)) setPlanMeasurements(d.planMeasurements);
    if (d.planWeekNotes && typeof d.planWeekNotes === "object") setPlanWeekNotes(d.planWeekNotes);
  }, []);

  const buildBackupPayload = useCallback(() => ({
    healthLog, foodLog, nutritionDB: db, strengthLog: strLog, hevySets,
    runs, biometrics: bios, shoes, garminActivities, garminMeta,
    goals, program, weeklyPlans: plans, projects, runGoal, targetTime, userHeight, waterGoalMl,
    planConfig, planLogs, planMeasurements, planWeekNotes,
    exportedAt: new Date().toISOString(),
  }), [healthLog, foodLog, db, strLog, hevySets, runs, bios, shoes, garminActivities, garminMeta, goals, program, plans, projects, runGoal, targetTime, userHeight, waterGoalMl, planConfig, planLogs, planMeasurements, planWeekNotes]);

  const handleCloudSave = useCallback(async () => {
    setCloudBusy(true);
    try {
      const res = await fetch("/api/backup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBackupPayload()),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      showToast("☁️ Respaldo guardado en la nube correctamente");
    } catch (err) {
      showToast(`❌ ${err.message}`, true);
    } finally {
      setCloudBusy(false);
    }
  }, [buildBackupPayload, showToast]);

  const handleCloudLoad = useCallback(async () => {
    setCloudBusy(true);
    try {
      const res = await fetch("/api/backup", { method: "GET" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.backup) throw new Error(data?.error || `HTTP ${res.status}`);
      applyBackupObject(data.backup);
      showToast("☁️ Datos restaurados desde la nube");
    } catch (err) {
      showToast(`❌ ${err.message}`, true);
    } finally {
      setCloudBusy(false);
    }
  }, [applyBackupObject, showToast]);

  const importRef = useRef(null);
  const handleImport = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const d = JSON.parse(evt.target.result);
        applyBackupObject(d);
        showToast("✅ Importación exitosa");
      } catch (err) {
        showToast("❌ JSON inválido: " + err.message, true);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }, [applyBackupObject, showToast]);

  const exportJSON = useCallback(() => {
    const data = buildBackupPayload();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `aristeia_v7_${today}.json`;
    a.click();
  }, [buildBackupPayload, today]);

  const getDayData = useCallback((date) => {
    const h = healthLog.find((d) => d.date === date) || {};
    const fs = foodLog.filter((f) => f.date === date), hasF = fs.length > 0;
    const calIn = hasF ? fs.reduce((s, f) => s + f.cal, 0) : (h.calIn || 0);
    const p = hasF ? r1(fs.reduce((s, f) => s + f.p, 0)) : (h.p || 0);
    const c = hasF ? r1(fs.reduce((s, f) => s + f.c, 0)) : (h.c || 0);
    const g = hasF ? r1(fs.reduce((s, f) => s + f.g, 0)) : (h.g || 0);
    return {
      date,
      calOut: h.calOut || 0, calIn, p, c, g,
      sleep: h.sleep || null, score: h.score || null,
      hrv: h.hrv || null, hrvWeeklyAvg: h.hrvWeeklyAvg ?? null, hrv5MinHigh: h.hrv5MinHigh ?? null,
      hrvStatus: h.hrvStatus ?? null, hrvBaseline: h.hrvBaseline ?? null,
      rhr: h.rhr || null, rhr7dAvg: h.rhr7dAvg ?? null, minHR: h.minHR ?? null, maxHR: h.maxHR ?? null,
      recovery: h.recovery || null,
      bodyBattery: h.bodyBattery || null, bodyBatteryWake: h.bodyBatteryWake ?? null,
      bodyBatteryMin: h.bodyBatteryMin ?? null, bodyBatteryCharged: h.bodyBatteryCharged ?? null,
      bodyBatteryDrained: h.bodyBatteryDrained ?? null, bodyBatteryLatest: h.bodyBatteryLatest ?? null,
      bodyBatterySleepImpact: h.bodyBatterySleepImpact ?? null,
      bodyBatteryTimeline: Array.isArray(h.bodyBatteryTimeline) ? h.bodyBatteryTimeline : [],
      bodyBatteryEvents: Array.isArray(h.bodyBatteryEvents) ? h.bodyBatteryEvents : [],
      steps: h.steps || null, stepGoal: h.stepGoal ?? null, distanceMeters: h.distanceMeters ?? null, floorsAscended: h.floorsAscended ?? null,
      balance: calIn - (h.calOut || 0),
      goals: h.goals || { ...DEFAULT_GOALS },
      focus: h.focus || [],
      sleepDeep: h.sleepDeep ?? null, sleepRem: h.sleepRem ?? null, sleepLight: h.sleepLight ?? null, sleepAwake: h.sleepAwake ?? null,
      sleepNeedMin: h.sleepNeedMin ?? null, nextSleepNeedMin: h.nextSleepNeedMin ?? null, napMin: h.napMin ?? null, sleepAvgHR: h.sleepAvgHR ?? null, sleepStress: h.sleepStress ?? null, awakeCount: h.awakeCount ?? null,
      stress: h.stress ?? null, stressMax: h.stressMax ?? null, stressQualifier: h.stressQualifier ?? null,
      stressRestPct: h.stressRestPct ?? null, stressLowPct: h.stressLowPct ?? null, stressMedPct: h.stressMedPct ?? null, stressHighPct: h.stressHighPct ?? null,
      intensityMod: h.intensityMod ?? null, intensityVig: h.intensityVig ?? null, intensityGoal: h.intensityGoal ?? null,
      calActive: h.calActive ?? null, calRest: h.calRest ?? null,
      spo2Avg: h.spo2Avg ?? null, spo2Min: h.spo2Min ?? null,
      respirationAvg: h.respirationAvg ?? null,
      hydrationMl: h.hydrationMl ?? null, hydrationGoalMl: h.hydrationGoalMl ?? null, hydrationManual: Boolean(h.hydrationManual),
      vo2Max: h.vo2Max ?? null,
    };
  }, [healthLog, foodLog]);

  const allDates = useMemo(() => {
    const s = new Set([...healthLog.map((h) => h.date), ...foodLog.map((f) => f.date), today, activeDate]);
    return [...s].sort().reverse();
  }, [healthLog, foodLog, today, activeDate]);

  const activeDayData = useMemo(() => getDayData(activeDate), [getDayData, activeDate]);
  const effectiveGoals = useMemo(() => getEffectiveDayGoals(activeDate, goals, planConfig), [activeDate, goals, planConfig]);
  const weekData = useMemo(() => allDates.filter((d) => d <= activeDate).slice(0, 14).map((d) => getDayData(d)), [allDates, activeDate, getDayData]);
  const last7 = useMemo(() => weekData.slice(0, 7).reverse(), [weekData]);
  const activeFood = useMemo(() => foodLog.filter((f) => f.date === activeDate), [foodLog, activeDate]);
  const allDayData = useMemo(() => allDates.map((d) => getDayData(d)), [allDates, getDayData]);

  const formattedRawDate = new Date(activeDate + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "2-digit", month: "long", year: "numeric" });
  const rawDate = formattedRawDate.charAt(0).toUpperCase() + formattedRawDate.slice(1);

  const handleQuickLogWeight = useCallback((date, weightKg, fatPct, muscleKg) => {
    const w = r1(Number(weightKg));
    if (!w || isNaN(w)) return;
    setBios((prev) => {
      const i = prev.findIndex((b) => b.date === date);
      const base = i >= 0 ? prev[i] : { id: uid(), date, height: userHeight };
      const next = {
        ...base,
        weight: w,
        imc: calcIMC(w, base.height || userHeight),
        ...(fatPct != null ? { fat: r1(fatPct) } : {}),
        ...(muscleKg != null ? { muscle: r1(muscleKg) } : {}),
        source: "manual",
      };
      if (i >= 0) {
        const u = [...prev];
        u[i] = next;
        return u;
      }
      return [...prev, next].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    });
    showToast(`⚖️ Peso guardado: ${w} kg (${date})`);
  }, [userHeight, showToast]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));
  const changeDate = (days) => {
    const d = new Date(activeDate + "T12:00:00");
    d.setDate(d.getDate() + days);
    setActiveDate(d.toISOString().split("T")[0]);
  };

  const st = mkS(T);

  return (
    <div style={{ display: "flex", background: T.bg, minHeight: "100vh", fontFamily: T.font, color: T.text, transition: "background 0.3s, color 0.3s" }}>
      <input ref={importRef} type="file" accept=".json" onChange={handleImport} style={{ display: "none" }} />

      {/* ── BARRA LATERAL FIJA ── */}
      <div style={{
        width: sidebarOpen ? 220 : 64, flexShrink: 0, background: T.card2, borderRight: `1px solid ${T.border}`,
        padding: sidebarOpen ? "32px 16px" : "32px 8px", display: "flex", flexDirection: "column", height: "100vh",
        position: "fixed", top: 0, left: 0, overflowY: "auto", scrollbarWidth: "none", zIndex: 20,
        transition: "width 200ms ease, padding 200ms ease"
      }}>
        <div style={{ display: "flex", justifyContent: sidebarOpen ? "flex-end" : "center", marginBottom: 36 }}>
          <button type="button" onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label={sidebarOpen ? "Contraer menú" : "Expandir menú"}
            style={{ background: "transparent", border: "none", color: T.accent, cursor: "pointer", padding: 4, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {sidebarOpen ? <ChevronLeft size={24} strokeWidth={1.75} /> : <ChevronRight size={24} strokeWidth={1.75} />}
          </button>
        </div>

        {NAV_GROUPS.map((g) => (
          <div key={g.label} style={{ marginBottom: 24 }}>
            {sidebarOpen && (
              <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8, paddingLeft: 12 }}>
                {g.label}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {g.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button key={item.id} type="button" onClick={() => setTab(item.id)} title={!sidebarOpen ? item.label : undefined} style={{
                    background: tab === item.id ? T.accentDim : "transparent",
                    color: tab === item.id ? T.accent : T.text,
                    border: "none", borderRadius: 8, padding: sidebarOpen ? "9px 12px" : "12px",
                    textAlign: "left", fontSize: 13, fontWeight: tab === item.id ? 700 : 500,
                    cursor: "pointer", transition: "all 0.15s", display: "flex", gap: sidebarOpen ? 10 : 0,
                    alignItems: "center", justifyContent: sidebarOpen ? "flex-start" : "center"
                  }}>
                    <span style={{ display: "flex", alignItems: "center" }}><Icon size={18} strokeWidth={1.75} color="currentColor" /></span>
                    {sidebarOpen && <span>{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* ── CONTENIDO PRINCIPAL FLUIDO ── */}
      <div style={{ marginLeft: sidebarOpen ? 220 : 64, flex: 1, padding: "28px 24px", display: "flex", transition: "margin-left 200ms ease", minWidth: 0 }}>
        <div style={{ width: "100%", maxWidth: 1500, margin: "0 auto" }}>
          {/* Header Superior */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 28 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, overflow: "hidden" }}>
                <button type="button" onClick={() => changeDate(-1)} style={{ background: "transparent", border: "none", color: T.text, padding: "8px 12px", cursor: "pointer", fontSize: 18 }}>‹</button>
                <div style={{ padding: "0 12px", fontSize: 14, fontWeight: 600, color: T.text, fontVariantNumeric: "tabular-nums", minWidth: 160, textAlign: "center" }}>
                  {rawDate}
                </div>
                <button type="button" onClick={() => changeDate(1)} disabled={activeDate >= today} style={{ background: "transparent", border: "none", color: activeDate >= today ? T.muted : T.text, padding: "8px 12px", cursor: activeDate >= today ? "not-allowed" : "pointer", fontSize: 18 }}>›</button>
              </div>
              {activeDate !== today && (
                <button type="button" onClick={() => setActiveDate(today)} style={{ ...st.btnSm, background: T.accentDim, color: T.accent, border: `1px solid ${T.accent}` }}>
                  Hoy
                </button>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, position: "relative", flexWrap: "wrap" }}>
              {/* Botón de Briefing completo para Coach IA */}
              <button
                type="button"
                onClick={() => setBriefingOpen(true)}
                title="Copiar o descargar todos tus datos completos para tu Coach IA"
                style={{
                  ...st.btnSm,
                  display: "inline-flex", alignItems: "center", gap: 7,
                  padding: "9px 14px",
                  background: T.accentDim,
                  border: `1px solid ${T.accent}66`,
                  color: T.accent,
                }}
              >
                <FileText size={15} />
                <span>Briefing IA</span>
              </button>

              {/* Botón de Sync directo con Garmin Personal API */}
              <button
                type="button"
                disabled={garminSyncing}
                onClick={() => handleSyncGarmin(14, false)}
                title={garminMeta?.lastSyncAt ? `Último sync: ${new Date(garminMeta.lastSyncAt).toLocaleString("es-ES")}` : "Sincronizar con Garmin Connect"}
                style={{
                  ...st.btnSm,
                  display: "inline-flex", alignItems: "center", gap: 8,
                  padding: "9px 14px",
                  background: T.card,
                  border: `1px solid ${garminSyncing ? T.accent : T.border}`,
                  color: garminSyncing ? T.accent : T.text,
                  opacity: garminSyncing ? 0.85 : 1,
                }}
              >
                <RefreshCw size={15} className={garminSyncing ? "aristeia-spin" : undefined} />
                <span>{garminSyncing ? "Sincronizando..." : "Sync Garmin"}</span>
              </button>

              <button type="button" onClick={() => setRegMenuOpen(!regMenuOpen)} style={{ ...st.btn, padding: "10px 20px", fontSize: 14, width: "auto" }}>
                + Registrar
              </button>

              {regMenuOpen && (
                <div style={{
                  position: "absolute", top: "100%", right: 0, marginTop: 8,
                  background: T.card, border: `1px solid ${T.border}`, borderRadius: 8,
                  padding: 8, display: "flex", flexDirection: "column", gap: 4,
                  minWidth: 180, zIndex: 100, boxShadow: T.shadow
                }}>
                  <button type="button" onClick={() => { setTab("nutricion"); setRegMenuOpen(false); }} style={{ ...st.ghost(false), border: "none", textAlign: "left", display: "flex", justifyContent: "flex-start", gap: 8, fontSize: 13 }}>
                    🍎 Comida
                  </button>
                  <button type="button" onClick={() => { setTab("daily"); setRegMenuOpen(false); }} style={{ ...st.ghost(false), border: "none", textAlign: "left", display: "flex", justifyContent: "flex-start", gap: 8, fontSize: 13 }}>
                    ⚖️ Peso / Diario
                  </button>
                  <button type="button" onClick={() => { setTab("fuerza"); setRegMenuOpen(false); }} style={{ ...st.ghost(false), border: "none", textAlign: "left", display: "flex", justifyContent: "flex-start", gap: 8, fontSize: 13 }}>
                    🏋️ Entrenamiento
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Renderizado de Vistas */}
          <div style={{ position: "relative", zIndex: 1 }}>
            <TabBoundary resetKey={tab}>
              {tab === "dashboard" && (
                <DashboardWhoop
                  activeDayData={activeDayData} weekData={weekData} last7={last7} allDayData={allDayData}
                  goals={effectiveGoals} program={program} plans={plans} setPlans={setPlans}
                  setTab={setTab} activeDate={activeDate} today={today}
                  garminActivities={garminActivities} latestVo2Max={garminMeta?.latestVo2Max}
                  waterGoalMl={waterGoalMl} onAdjustWater={handleAdjustWater}
                  db={db} onQuickAddFood={handleQuickAddFood}
                  bios={bios} userHeight={userHeight} onQuickLogWeight={handleQuickLogWeight}
                  onOpenBriefing={() => setBriefingOpen(true)}
                  planConfig={planConfig} planLogs={planLogs} hevySets={hevySets} strLog={strLog}
                  T={T}
                />
              )}
              {tab === "plan" && (
                <PlanRecompTab
                  planConfig={planConfig} setPlanConfig={setPlanConfig}
                  planLogs={planLogs} setPlanLogs={setPlanLogs}
                  planMeasurements={planMeasurements} setPlanMeasurements={setPlanMeasurements}
                  planWeekNotes={planWeekNotes} setPlanWeekNotes={setPlanWeekNotes}
                  activeDate={activeDate} today={today}
                  activeDayData={activeDayData} allDayData={allDayData}
                  bios={bios} hevySets={hevySets} strLog={strLog}
                  fallbackGoals={goals} onApplyRecompSplit={handleApplyRecompSplit}
                  onOpenBriefing={() => setBriefingOpen(true)} showToast={showToast}
                  T={T}
                />
              )}
              {tab === "daily" && (
                <DailyData setBios={setBios} setHL={setHL} healthLog={healthLog} goals={effectiveGoals} activeDate={activeDate} userHeight={userHeight} showToast={showToast} T={T} />
              )}
              {tab === "recap" && (
                <Recap allDayData={allDayData} bios={bios} setHL={setHL} setBios={setBios} today={today} userHeight={userHeight} onOpenBriefing={() => setBriefingOpen(true)} planConfig={planConfig} T={T} />
              )}
              {tab === "calendario" && (
                <Calendario allDayData={allDayData} activeDate={activeDate} setActiveDate={setActiveDate} today={today} T={T} />
              )}
              {tab === "nutricion" && (
                <Nutricion activeDayData={activeDayData} activeFood={activeFood} activeDate={activeDate} today={today} setFL={setFL} db={db} setDb={setDb} goals={effectiveGoals} T={T} />
              )}
              {tab === "fuerza" && (
                <FuerzaHevy sets={hevySets} setSets={setHevySets} today={today} showToast={showToast} T={T} />
              )}
              {tab === "running" && (
                <Running runs={runs} setRuns={setRuns} garminActivities={garminActivities} runGoal={runGoal} setRunGoal={setRunGoal} targetTime={targetTime} setTargetTime={setTargetTime} shoes={shoes} setShoes={setShoes} activeDate={activeDate} T={T} />
              )}
              {tab === "bio" && (
                <Biometria bios={bios} setBios={setBios} activeDate={activeDate} userHeight={userHeight} T={T} />
              )}
              {tab === "sleep" && (
                <Sueno healthLog={healthLog} T={T} />
              )}
              {tab === "ajustes" && (
                <Ajustes
                  theme={theme} toggleTheme={toggleTheme} exportJSON={exportJSON} importRef={importRef}
                  onCloudSave={handleCloudSave} onCloudLoad={handleCloudLoad} cloudBusy={cloudBusy}
                  goals={goals} setGoals={setGoals} userHeight={userHeight} setUserHeight={setUserHeight}
                  waterGoalMl={waterGoalMl} setWaterGoalMl={setWaterGoalMl}
                  garminMeta={garminMeta} setGarminMeta={setGarminMeta} garminSyncing={garminSyncing}
                  onSyncGarmin={(days) => handleSyncGarmin(days, false)} apiHealth={apiHealth} T={T}
                />
              )}
            </TabBoundary>
          </div>
        </div>
      </div>

      {/* Modal de Briefing completo para Coach IA */}
      <BriefingModal
        open={briefingOpen}
        onClose={() => setBriefingOpen(false)}
        payloadProps={{
          today, activeDate, allDayData, foodLog, bios, garminActivities,
          hevySets, strLog, runs, shoes, goals, waterGoalMl, userHeight,
          program, plans, runGoal, targetTime, garminMeta,
          planConfig, planLogs, planMeasurements, planWeekNotes,
        }}
        showToast={showToast}
        T={T}
      />

      {/* Toast Notification */}
      {toast && (
        <div style={{
          position: "fixed", bottom: 24, right: 24, zIndex: 200,
          background: toast.isError ? T.red : T.card,
          color: toast.isError ? "#FFFFFF" : T.text,
          border: `1px solid ${toast.isError ? T.red : T.accent}`,
          borderRadius: 10, padding: "12px 18px", fontSize: 13, fontWeight: 600,
          boxShadow: T.shadow, maxWidth: 380,
        }}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
