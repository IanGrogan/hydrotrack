import { useState, useEffect, useRef, useCallback } from "react";

// ── helpers ──────────────────────────────────────────────────────────────────
const ML_PER_OZ = 29.5735;
const toDisplay = (ml, unit) => unit === "ml" ? Math.round(ml) : Math.round(ml / ML_PER_OZ);
const toML = (v, unit) => unit === "ml" ? v : v * ML_PER_OZ;
const unitLabel = (unit) => unit === "ml" ? "ml" : "oz";
const today = () => new Date().toDateString();

const DRINK_TYPES = [
  { id: "water",    label: "Water",     emoji: "💧", color: "#4fc3f7", hydration: 1.0,  defaultMl: 750 },
  { id: "coffee",   label: "Coffee",    emoji: "☕", color: "#8d6e63", hydration: 0.8,  defaultMl: 230 },
  { id: "dietcoke", label: "Diet Coke", emoji: "🥤", color: "#e53935", hydration: 0.85, defaultMl: 330 },
];

const ACHIEVEMENTS = [
  { id: "first",    label: "First Drop",   threshold: 1,    emoji: "🌱" },
  { id: "half",     label: "Halfway",      threshold: 0.5,  emoji: "🌊" },
  { id: "goal",     label: "Goal Reached", threshold: 1.0,  emoji: "🏆" },
  { id: "over",     label: "Over-hydrated",threshold: 1.25, emoji: "⭐" },
];

const loadState = () => {
  try {
    const raw = localStorage.getItem("wm_state");
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
};

const saveState = (s) => {
  try { localStorage.setItem("wm_state", JSON.stringify(s)); } catch (_) {}
};

const defaultState = () => ({
  goal: 2000,
  unit: "ml",
  weight: 70,
  logs: [],
  streak: 0,
  lastGoalDate: "",
  date: today(),
  drinkType: "water",
  customAmount: "",
  selectedPreset: null,
  newlyUnlocked: null,
  prevAchievements: [],
});

// ── WaterDrop SVG ─────────────────────────────────────────────────────────────
function WaterDrop({ pct, drinkColor }) {
  const fill = Math.min(Math.max(pct, 0), 1);
  const dropPath = "M50 5 C50 5, 85 45, 85 65 A35 35 0 1 1 15 65 C15 45, 50 5, 50 5Z";
  const clipId = "dropClip";
  const fillY = 100 - fill * 78;
  return (
    <svg viewBox="0 0 100 110" style={{ width: "100%", maxWidth: 180, filter: "drop-shadow(0 8px 24px rgba(79,195,247,0.35))" }}>
      <defs>
        <clipPath id={clipId}>
          <path d={dropPath} />
        </clipPath>
        <linearGradient id="dropGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b3e5fc" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#0277bd" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id="waterGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={drinkColor} stopOpacity="0.9" />
          <stop offset="100%" stopColor={drinkColor} stopOpacity="0.7" />
        </linearGradient>
      </defs>
      <path d={dropPath} fill="url(#dropGrad)" stroke="rgba(79,195,247,0.45)" strokeWidth="1.5" />
      <g clipPath={`url(#${clipId})`}>
        {fill > 0 && (
          <>
            <rect x="0" y={fillY} width="100" height="110" fill={`url(#waterGrad)`} />
            <WavePath y={fillY} color={drinkColor} />
          </>
        )}
      </g>
      <ellipse cx="36" cy="30" rx="7" ry="10" fill="white" opacity="0.22" transform="rotate(-20 36 30)" />
      <text x="50" y="72" textAnchor="middle" fontSize="16" fontWeight="800"
        fill={fill > 0.4 ? "white" : "#1e3a5f"} fontFamily="'DM Sans', sans-serif">
        {Math.round(fill * 100)}%
      </text>
    </svg>
  );
}

function WavePath({ y, color }) {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    let raf;
    let t = 0;
    const animate = () => {
      t += 0.4;
      setOffset(t % 40);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <path
      d={`M${-40 + offset} ${y} q10 -5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V110 H${-40 + offset}Z`}
      fill={color}
      opacity="0.5"
    />
  );
}

// ── main app ──────────────────────────────────────────────────────────────────
export default function App() {
  const [state, setState] = useState(() => {
    const loaded = loadState() || defaultState();
    if (loaded.date !== today()) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const wasYesterday = loaded.date === yesterday.toDateString();
      const goalMet = loaded.logs.reduce((s, l) => s + l.ml, 0) >= loaded.goal;
      return {
        ...loaded,
        date: today(),
        logs: [],
        streak: wasYesterday && goalMet ? loaded.streak + 1 : 0,
        newlyUnlocked: null,
        prevAchievements: [],
      };
    }
    return loaded;
  });

  const [tab, setTab] = useState("home");
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => { saveState(state); }, [state]);

  const totalML = state.logs.reduce((s, l) => s + l.rawMl, 0);
  const pct = Math.min(totalML / state.goal, 1.25);
  const drinkObj = DRINK_TYPES.find(d => d.id === state.drinkType) || DRINK_TYPES[0];
  const remaining = Math.max(state.goal - totalML, 0);

  useEffect(() => {
    const ratio = totalML / state.goal;
    const earned = ACHIEVEMENTS.filter(a => {
      if (a.id === "first") return state.logs.length > 0;
      return ratio >= a.threshold;
    }).map(a => a.id);
    const prev = state.prevAchievements || [];
    const newOnes = earned.filter(id => !prev.includes(id));
    if (newOnes.length > 0) {
      const ach = ACHIEVEMENTS.find(a => a.id === newOnes[0]);
      showToast(`${ach.emoji} Achievement unlocked: ${ach.label}!`);
      setState(s => ({ ...s, prevAchievements: earned }));
    }
  // eslint-disable-next-line
  }, [totalML]);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  const logDrink = useCallback(() => {
    const amountML = state.selectedPreset !== null
      ? state.selectedPreset
      : state.customAmount
      ? toML(parseFloat(state.customAmount), state.unit)
      : drinkObj.defaultMl;
    if (!amountML || amountML <= 0) return;
    const entry = {
      id: Date.now(),
      drinkType: state.drinkType,
      ml: amountML * drinkObj.hydration,
      rawMl: amountML,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      emoji: drinkObj.emoji,
      label: drinkObj.label,
      color: drinkObj.color,
    };
    setState(s => ({
      ...s,
      logs: [entry, ...s.logs],
      customAmount: "",
      selectedPreset: null,
    }));
    showToast(`${drinkObj.emoji} ${toDisplay(amountML, state.unit)}${unitLabel(state.unit)} logged!`);
  }, [state, drinkObj]);

  const deleteLog = (id) => {
    setState(s => ({ ...s, logs: s.logs.filter(l => l.id !== id) }));
  };

  return (
    <div style={styles.root}>
      <style>{fontImport + cssAnim}</style>

      <header style={styles.header}>
        <div style={styles.headerInner}>
          <div style={styles.logo}>💧 <span style={styles.logoText}>HydroTrack</span></div>
          <div style={styles.headerRight}>
            <span style={styles.streak}>🔥 {state.streak} day streak</span>
            <button style={styles.iconBtn} onClick={() => setShowSettings(true)}>⚙️</button>
          </div>
        </div>
      </header>

      {toast && <div style={styles.toast}>{toast}</div>}

      <nav style={styles.nav}>
        {["home","history","stats"].map(t => (
          <button key={t} style={{...styles.navBtn, ...(tab === t ? styles.navBtnActive : {})}}
            onClick={() => setTab(t)}>
            {t === "home" ? "🏠 Home" : t === "history" ? "📋 Log" : "📊 Stats"}
          </button>
        ))}
      </nav>

      <main style={styles.main}>
        {tab === "home" && <HomeTab state={state} setState={setState} pct={pct}
          totalML={totalML} remaining={remaining} drinkObj={drinkObj}
          logDrink={logDrink} />}
        {tab === "history" && <HistoryTab logs={state.logs} unit={state.unit} deleteLog={deleteLog} />}
        {tab === "stats" && <StatsTab logs={state.logs} goal={state.goal} unit={state.unit} totalML={totalML} streak={state.streak} />}
      </main>

      {showSettings && <SettingsModal state={state} setState={setState} onClose={() => setShowSettings(false)} />}
    </div>
  );
}

// ── Home Tab ──────────────────────────────────────────────────────────────────
function HomeTab({ state, setState, pct, totalML, remaining, drinkObj, logDrink }) {
  const { unit, goal, drinkType, customAmount } = state;

  return (
    <div style={styles.homeWrap}>
      <div style={styles.dropSection}>
        <div style={styles.dropWrap}>
          <WaterDrop pct={pct} drinkColor={drinkObj.color} />
        </div>
        <div style={styles.statsPill}>
          <div style={styles.statItem}>
            <span style={styles.statVal}>{toDisplay(totalML, unit)}<span style={styles.statUnit}>{unitLabel(unit)}</span></span>
            <span style={styles.statLab}>consumed</span>
          </div>
          <div style={styles.statDiv} />
          <div style={styles.statItem}>
            <span style={styles.statVal}>{toDisplay(goal, unit)}<span style={styles.statUnit}>{unitLabel(unit)}</span></span>
            <span style={styles.statLab}>goal</span>
          </div>
          <div style={styles.statDiv} />
          <div style={styles.statItem}>
            <span style={styles.statVal}>{toDisplay(remaining, unit)}<span style={styles.statUnit}>{unitLabel(unit)}</span></span>
            <span style={styles.statLab}>remaining</span>
          </div>
        </div>
        {totalML >= goal && (
          <div style={styles.goalBadge}>🎉 Daily goal reached!</div>
        )}
      </div>

      <section style={styles.section}>
        <h3 style={styles.sectionTitle}>Select Drink</h3>
        <div style={styles.drinkRow}>
          {DRINK_TYPES.map(d => (
            <button key={d.id}
              style={{...styles.drinkBtn, ...(drinkType === d.id ? { ...styles.drinkBtnActive, borderColor: d.color, backgroundColor: d.color + "22" } : {})}}
              onClick={() => setState(s => ({ ...s, drinkType: d.id, customAmount: "", selectedPreset: null }))}>
              <span style={styles.drinkEmoji}>{d.emoji}</span>
              <span style={styles.drinkLabel}>{d.label}</span>
              <span style={styles.drinkDefault}>{toDisplay(d.defaultMl, unit)}{unitLabel(unit)}</span>
            </button>
          ))}
        </div>
      </section>

      <section style={styles.section}>
        <h3 style={styles.sectionTitle}>
          Amount <span style={{ color: "#3a5a7a", fontWeight: 400, textTransform: "none", fontSize: 11 }}>(leave blank to use default)</span>
        </h3>
        <div style={styles.customRow}>
          <input
            type="number"
            placeholder={`Default: ${toDisplay(drinkObj.defaultMl, unit)} ${unitLabel(unit)}`}
            value={customAmount}
            onChange={e => setState(s => ({ ...s, customAmount: e.target.value, selectedPreset: null }))}
            style={styles.customInput}
          />
          <span style={styles.customUnitLabel}>{unitLabel(unit)}</span>
        </div>
      </section>

      <button style={{...styles.logBtn, ...styles.logBtnActive}} onClick={logDrink}>
        {drinkObj.emoji} Log {drinkObj.label}
        <span style={styles.logBtnAmount}> — {customAmount && parseFloat(customAmount) > 0
          ? `${customAmount} ${unitLabel(unit)}`
          : `${toDisplay(drinkObj.defaultMl, unit)} ${unitLabel(unit)}`}
        </span>
      </button>
    </div>
  );
}

// ── History Tab ───────────────────────────────────────────────────────────────
function HistoryTab({ logs, unit, deleteLog }) {
  if (logs.length === 0) return (
    <div style={styles.empty}>
      <div style={{ fontSize: 48 }}>💧</div>
      <p style={{ color: "#8ab", marginTop: 8 }}>No drinks logged today yet.</p>
    </div>
  );
  return (
    <div style={styles.historyList}>
      {logs.map(l => (
        <div key={l.id} style={styles.logItem}>
          <div style={{ ...styles.logDot, background: l.color }} />
          <div style={styles.logInfo}>
            <span style={styles.logDrink}>{l.emoji} {l.label}</span>
            <span style={styles.logTime}>{l.time}</span>
          </div>
          <span style={styles.logAmt}>{toDisplay(l.rawMl, unit)}{unitLabel(unit)}</span>
          <button style={styles.deleteBtn} onClick={() => deleteLog(l.id)}>✕</button>
        </div>
      ))}
    </div>
  );
}

// ── Stats Tab ─────────────────────────────────────────────────────────────────
function StatsTab({ logs, goal, unit, totalML, streak }) {
  const pct = Math.min(Math.round((totalML / goal) * 100), 100);
  const byType = DRINK_TYPES.map(d => ({
    ...d,
    total: logs.filter(l => l.drinkType === d.id).reduce((s, l) => s + l.rawMl, 0),
  })).filter(d => d.total > 0);

  const achieved = ACHIEVEMENTS.filter(a => {
    const ratio = totalML / goal;
    if (a.id === "first") return logs.length > 0;
    return ratio >= a.threshold;
  });

  return (
    <div style={styles.statsWrap}>
      <div style={styles.statsCard}>
        <h3 style={styles.cardTitle}>Today's Progress</h3>
        <div style={styles.bigPct}>{pct}%</div>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressBar, width: pct + "%" }} />
        </div>
        <p style={styles.progressSub}>{toDisplay(totalML, unit)}{unitLabel(unit)} of {toDisplay(goal, unit)}{unitLabel(unit)}</p>
      </div>

      {byType.length > 0 && (
        <div style={styles.statsCard}>
          <h3 style={styles.cardTitle}>Drink Breakdown</h3>
          {byType.map(d => (
            <div key={d.id} style={styles.breakdownRow}>
              <span style={styles.breakdownEmoji}>{d.emoji}</span>
              <span style={styles.breakdownLabel}>{d.label}</span>
              <div style={styles.breakdownTrack}>
                <div style={{ ...styles.breakdownBar, width: Math.round((d.total / (totalML || 1)) * 100) + "%", background: d.color }} />
              </div>
              <span style={styles.breakdownAmt}>{toDisplay(d.total, unit)}{unitLabel(unit)}</span>
            </div>
          ))}
        </div>
      )}

      <div style={styles.statsCard}>
        <h3 style={styles.cardTitle}>Streak</h3>
        <div style={{ textAlign: "center", fontSize: 40 }}>🔥</div>
        <div style={{ textAlign: "center", fontSize: 28, fontWeight: 800, color: "#ff7043" }}>{streak} days</div>
        <p style={{ textAlign: "center", color: "#8ab", fontSize: 13, marginTop: 4 }}>Keep it up!</p>
      </div>

      <div style={styles.statsCard}>
        <h3 style={styles.cardTitle}>Achievements</h3>
        <div style={styles.achieveGrid}>
          {ACHIEVEMENTS.map(a => {
            const unlocked = achieved.find(u => u.id === a.id);
            return (
              <div key={a.id} style={{ ...styles.achieveItem, opacity: unlocked ? 1 : 0.35 }}>
                <span style={{ fontSize: 28 }}>{a.emoji}</span>
                <span style={styles.achieveLabel}>{a.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Settings Modal ────────────────────────────────────────────────────────────
function SettingsModal({ state, setState, onClose }) {
  const [wt, setWt] = useState(state.weight);
  const [customGoal, setCustomGoal] = useState(toDisplay(state.goal, state.unit));
  const [unit, setUnit] = useState(state.unit);

  const calcGoal = (w) => Math.round(w * 35);

  const save = () => {
    const goalML = toML(parseFloat(customGoal) || calcGoal(wt), unit);
    setState(s => ({ ...s, weight: wt, goal: goalML, unit }));
    onClose();
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={e => e.stopPropagation()}>
        <h2 style={styles.modalTitle}>⚙️ Settings</h2>

        <label style={styles.label}>Units</label>
        <div style={styles.unitToggle}>
          {["ml","oz"].map(u => (
            <button key={u} style={{...styles.unitBtn, ...(unit === u ? styles.unitBtnActive : {})}}
              onClick={() => setUnit(u)}>{u.toUpperCase()}</button>
          ))}
        </div>

        <label style={styles.label}>Body Weight (kg)</label>
        <input type="number" value={wt} onChange={e => { setWt(+e.target.value); setCustomGoal(toDisplay(calcGoal(+e.target.value), unit)); }}
          style={styles.modalInput} />
        <p style={styles.helpText}>Suggested goal: {toDisplay(calcGoal(wt), unit)}{unitLabel(unit)}/day</p>

        <label style={styles.label}>Daily Goal ({unitLabel(unit)})</label>
        <input type="number" value={customGoal} onChange={e => setCustomGoal(e.target.value)} style={styles.modalInput} />

        <div style={styles.modalBtns}>
          <button style={styles.cancelBtn} onClick={onClose}>Cancel</button>
          <button style={styles.saveBtn} onClick={save}>Save</button>
        </div>
      </div>
    </div>
  );
}

// ── styles ────────────────────────────────────────────────────────────────────
const fontImport = `@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Outfit:wght@400;700;900&display=swap');`;

const cssAnim = `
  @keyframes fadeIn { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
  @keyframes slideUp { from { opacity:0; transform:translateY(40px); } to { opacity:1; transform:translateY(0); } }
  @keyframes toastIn { from { opacity:0; transform:translateX(-50%) translateY(-10px); } to { opacity:1; transform:translateX(-50%) translateY(0); } }
`;

const styles = {
  root: {
    fontFamily: "'DM Sans', sans-serif",
    background: "linear-gradient(160deg, #0a1628 0%, #0d2240 50%, #0a2a3c 100%)",
    minHeight: "100dvh",
    paddingTop: "env(safe-area-inset-top)",
    paddingBottom: "env(safe-area-inset-bottom)",
    color: "#e8f4ff",
    display: "flex",
    flexDirection: "column",
    maxWidth: 480,
    margin: "0 auto",
    position: "relative",
  },
  header: {
    padding: "16px 20px 12px",
    paddingTop: "calc(16px + env(safe-area-inset-top))",
    borderBottom: "1px solid rgba(255,255,255,0.07)",
    backdropFilter: "blur(10px)",
    position: "sticky", top: 0, zIndex: 10,
    background: "rgba(10,22,40,0.85)",
  },
  headerInner: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  logo: { display: "flex", alignItems: "center", gap: 8, fontSize: 22 },
  logoText: { fontFamily: "'Outfit', sans-serif", fontWeight: 900, fontSize: 20, letterSpacing: "-0.5px", color: "#4fc3f7" },
  headerRight: { display: "flex", alignItems: "center", gap: 10 },
  streak: { fontSize: 13, color: "#ff9800", fontWeight: 600, background: "rgba(255,152,0,0.12)", padding: "3px 10px", borderRadius: 20 },
  iconBtn: { background: "none", border: "none", cursor: "pointer", fontSize: 20, padding: 4, color: "#8ab" },
  toast: {
    position: "fixed", top: 70, left: "50%", transform: "translateX(-50%)",
    background: "linear-gradient(135deg, #1565c0, #0277bd)",
    color: "white", padding: "10px 20px", borderRadius: 24, zIndex: 100,
    boxShadow: "0 4px 20px rgba(79,195,247,0.4)",
    fontSize: 14, fontWeight: 600, whiteSpace: "nowrap",
    animation: "toastIn 0.3s ease-out",
  },
  nav: { display: "flex", borderBottom: "1px solid rgba(255,255,255,0.07)", background: "rgba(10,22,40,0.7)" },
  navBtn: { flex: 1, padding: "12px 0", background: "none", border: "none", color: "#5a7a9a", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", transition: "all 0.2s" },
  navBtnActive: { color: "#4fc3f7", borderBottom: "2px solid #4fc3f7" },
  main: { flex: 1, overflowY: "auto" },

  homeWrap: { padding: "20px 16px 32px", display: "flex", flexDirection: "column", gap: 20, animation: "fadeIn 0.4s ease" },
  dropSection: { display: "flex", flexDirection: "column", alignItems: "center", gap: 16 },
  dropWrap: { width: 160, animation: "fadeIn 0.6s ease" },
  statsPill: {
    display: "flex", gap: 0, background: "rgba(255,255,255,0.06)",
    borderRadius: 18, padding: "12px 0", width: "100%", maxWidth: 340,
    border: "1px solid rgba(255,255,255,0.08)",
  },
  statItem: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 },
  statVal: { fontSize: 20, fontWeight: 800, color: "#e8f4ff" },
  statUnit: { fontSize: 11, fontWeight: 500, color: "#5a9acc", marginLeft: 2 },
  statLab: { fontSize: 11, color: "#5a7a9a", textTransform: "uppercase", letterSpacing: "0.05em" },
  statDiv: { width: 1, background: "rgba(255,255,255,0.1)", margin: "4px 0" },
  goalBadge: { background: "linear-gradient(135deg, #1b5e20, #2e7d32)", color: "#a5d6a7", padding: "6px 18px", borderRadius: 20, fontSize: 13, fontWeight: 600 },

  section: {},
  sectionTitle: { fontSize: 12, color: "#5a9acc", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, margin: "0 0 10px" },
  drinkRow: { display: "flex", gap: 8, flexWrap: "wrap" },
  drinkBtn: {
    display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
    padding: "8px 12px", borderRadius: 14, border: "1.5px solid rgba(255,255,255,0.1)",
    background: "rgba(255,255,255,0.04)", cursor: "pointer", transition: "all 0.18s",
    minWidth: 58,
  },
  drinkBtnActive: { border: "1.5px solid", background: "rgba(79,195,247,0.1)" },
  drinkEmoji: { fontSize: 22 },
  drinkLabel: { fontSize: 11, color: "#8ab", fontFamily: "inherit" },
  drinkDefault: { fontSize: 11, color: "#4fc3f7", fontWeight: 700, fontFamily: "inherit" },
  customRow: { display: "flex", alignItems: "center", gap: 8, marginTop: 10 },
  customInput: {
    flex: 1, background: "rgba(255,255,255,0.05)", border: "1.5px solid rgba(255,255,255,0.1)",
    borderRadius: 12, padding: "10px 14px", color: "#e8f4ff", fontSize: 15, fontFamily: "inherit",
    outline: "none",
  },
  customUnitLabel: { color: "#5a9acc", fontSize: 13, fontWeight: 600 },
  logBtn: {
    width: "100%", padding: "16px", borderRadius: 18, border: "none",
    background: "rgba(79,195,247,0.2)", color: "rgba(79,195,247,0.5)",
    fontSize: 17, fontWeight: 700, cursor: "not-allowed", transition: "all 0.2s",
    fontFamily: "inherit",
  },
  logBtnActive: {
    background: "linear-gradient(135deg, #0288d1, #0097a7)",
    color: "white", cursor: "pointer",
    boxShadow: "0 6px 24px rgba(2,136,209,0.45)",
  },
  logBtnAmount: { fontSize: 14, fontWeight: 500, opacity: 0.85 },

  historyList: { padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8, animation: "fadeIn 0.3s ease" },
  logItem: { display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,0.05)", borderRadius: 14, padding: "10px 14px" },
  logDot: { width: 10, height: 10, borderRadius: "50%", flexShrink: 0 },
  logInfo: { flex: 1, display: "flex", flexDirection: "column", gap: 2 },
  logDrink: { fontSize: 14, fontWeight: 600, color: "#c8e6ff" },
  logTime: { fontSize: 11, color: "#5a7a9a" },
  logAmt: { fontSize: 15, fontWeight: 700, color: "#4fc3f7" },
  deleteBtn: { background: "none", border: "none", color: "#3a5a7a", cursor: "pointer", fontSize: 14, padding: "2px 4px", fontFamily: "inherit" },
  empty: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 60 },

  statsWrap: { padding: "16px", display: "flex", flexDirection: "column", gap: 14, animation: "fadeIn 0.3s ease" },
  statsCard: { background: "rgba(255,255,255,0.05)", borderRadius: 18, padding: "18px 16px", border: "1px solid rgba(255,255,255,0.07)" },
  cardTitle: { fontSize: 12, color: "#5a9acc", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, margin: "0 0 12px" },
  bigPct: { fontSize: 48, fontWeight: 900, fontFamily: "'Outfit', sans-serif", textAlign: "center", color: "#4fc3f7", lineHeight: 1.1 },
  progressTrack: { height: 8, background: "rgba(255,255,255,0.1)", borderRadius: 4, margin: "12px 0 6px", overflow: "hidden" },
  progressBar: { height: "100%", background: "linear-gradient(90deg, #0288d1, #26c6da)", borderRadius: 4, transition: "width 0.6s ease" },
  progressSub: { textAlign: "center", color: "#5a7a9a", fontSize: 13, margin: 0 },
  breakdownRow: { display: "flex", alignItems: "center", gap: 8, marginBottom: 10 },
  breakdownEmoji: { fontSize: 18, width: 24, textAlign: "center" },
  breakdownLabel: { width: 52, fontSize: 12, color: "#8ab" },
  breakdownTrack: { flex: 1, height: 6, background: "rgba(255,255,255,0.1)", borderRadius: 3, overflow: "hidden" },
  breakdownBar: { height: "100%", borderRadius: 3, transition: "width 0.5s ease" },
  breakdownAmt: { width: 50, textAlign: "right", fontSize: 12, color: "#4fc3f7", fontWeight: 600 },
  achieveGrid: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 },
  achieveItem: { display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "12px 8px", background: "rgba(255,255,255,0.04)", borderRadius: 12 },
  achieveLabel: { fontSize: 11, color: "#8ab", textAlign: "center", fontWeight: 500 },

  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" },
  modal: {
    background: "linear-gradient(180deg, #0d2240, #0a1e35)", borderRadius: "24px 24px 0 0",
    padding: "28px 24px 36px", width: "100%", maxWidth: 480,
    animation: "slideUp 0.3s ease",
  },
  modalTitle: { margin: "0 0 20px", fontSize: 20, fontWeight: 800, color: "#e8f4ff" },
  label: { display: "block", fontSize: 12, color: "#5a9acc", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6, marginTop: 14 },
  unitToggle: { display: "flex", gap: 8 },
  unitBtn: { flex: 1, padding: "10px", borderRadius: 10, border: "1.5px solid rgba(255,255,255,0.12)", background: "rgba(255,255,255,0.04)", color: "#8ab", cursor: "pointer", fontFamily: "inherit", fontWeight: 700, fontSize: 14 },
  unitBtnActive: { border: "1.5px solid #4fc3f7", background: "rgba(79,195,247,0.15)", color: "#4fc3f7" },
  modalInput: { width: "100%", boxSizing: "border-box", background: "rgba(255,255,255,0.06)", border: "1.5px solid rgba(255,255,255,0.12)", borderRadius: 12, padding: "11px 14px", color: "#e8f4ff", fontSize: 15, fontFamily: "inherit", outline: "none" },
  helpText: { color: "#5a7a9a", fontSize: 12, marginTop: 4 },
  modalBtns: { display: "flex", gap: 10, marginTop: 24 },
  cancelBtn: { flex: 1, padding: "13px", borderRadius: 14, border: "1.5px solid rgba(255,255,255,0.12)", background: "none", color: "#8ab", cursor: "pointer", fontFamily: "inherit", fontWeight: 700, fontSize: 15 },
  saveBtn: { flex: 2, padding: "13px", borderRadius: 14, border: "none", background: "linear-gradient(135deg, #0288d1, #0097a7)", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 700, fontSize: 15 },
};
