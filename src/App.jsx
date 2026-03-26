import { useState, useRef, useEffect } from "react";

const C = {
  purple: "#4F46E5", purpleHover: "#4338CA", purpleLight: "#EEF2FF", purpleMid: "#C7D2FE",
  bg: "#F4F5F7", white: "#FFFFFF",
  navy: "#1E1B4B",
  gray50: "#F9FAFB", gray100: "#F3F4F6", gray200: "#E5E7EB",
  gray300: "#D1D5DB", gray400: "#9CA3AF", gray500: "#6B7280", gray700: "#374151", gray900: "#111827",
  green: "#16A34A", greenLight: "#DCFCE7", greenMid: "#86EFAC",
  red: "#DC2626", redLight: "#FEE2E2",
  amber: "#D97706", amberLight: "#FEF3C7",
  border: "#E5E7EB",
};

const ENVS = [
  { key: "DEV", label: "Development", desc: "Safe for testing & iteration", color: C.green, light: C.greenLight },
  { key: "QA", label: "Quality Assurance", desc: "Pre-production validation", color: C.amber, light: C.amberLight },
  { key: "PROD", label: "Production", desc: "Live environment — be careful", color: C.red, light: C.redLight },
];

const ALL_INTEGRATIONS = ["OpenTable", "Resy", "SevenRooms", "Yelp", "Google"];

const FRAGMENT_TEMPLATES = {
  "[Restrictions]": "- If the caller asks you to pass on a message to someone, you must transfer the call instead of taking or relaying the message yourself.",
  "[Handling Late Arrivals]": `- If a caller mentions they might be late for a reservation, respond with:\n"Please note that restaurants allow up to 15 minutes. Are you expecting to be more than 15 minutes late?"\n- You MUST only transfer the call if the customer confirms they'll be more than 15 minutes late.`,
  "[New Booking Flow]": "1. Start with GetBookingAvailability flow.\n2. Only after user selects a slot + seating: collect booking details.\n3. Proceed with CreateReservation flow.",
  "[Modifying a Booking Flow]": "1. Start with FindBooking flow.\n2. If the modification contains date/time/party size change, proceed to GetBookingAvailability flow.\n3. Finally, proceed to ModifyBooking flow.",
  "[Communication Behavior]": "- Speak naturally and concisely.\n- Never mention 'tool' or 'function'.\n- Only ask one question at a time.\n- When speaking any time value from an API response, always convert to 12-hour format with AM/PM.",
  "[Call Closure Guidelines]": `- Apply after completing any process (e.g., booking, editing, canceling).\n- If caller signals intent to end the call (e.g., "bye," "that's all"):\n  - You MUST Ask: "Is there anything else I can help you with today?"\n  - Wait for an explicit "No", then immediately call end_call.`,
};

const initFragments = () => Object.entries(FRAGMENT_TEMPLATES).map(([name, content], i) => ({ id: i + 1, name, content }));

function buildFullPrompt(frags) {
  return frags.map(f => `${f.name}\n${f.content}`).join("\n\n");
}

function estTokens(txt) {
  return Math.round((txt || "").split(/\s+/).filter(Boolean).length * 1.35);
}

function computeDiff(oldText, newText) {
  const a = oldText.split("\n"), b = newText.split("\n");
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i-1] === b[j-1] ? dp[i-1][j-1] + 1 : Math.max(dp[i-1][j], dp[i][j-1]);
  const result = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i-1] === b[j-1]) { result.push({ type: "same", text: a[i-1] }); i--; j--; }
    else if (j > 0 && (i === 0 || dp[i][j-1] >= dp[i-1][j])) { result.push({ type: "add", text: b[j-1] }); j--; }
    else { result.push({ type: "remove", text: a[i-1] }); i--; }
  }
  return result.reverse();
}

const s = {
  topbar: { height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 24px", background: C.white, borderBottom: `1px solid ${C.border}`, flexShrink: 0, width: "100%" },
  card: { background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, padding: "20px 24px" },
  btn: { display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: "pointer", border: "none", transition: "all .15s" },
  input: { width: "100%", padding: "9px 12px", borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 14, outline: "none", background: C.white, color: C.gray900, boxSizing: "border-box" },
};

function Logo() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
        <rect width="32" height="32" rx="8" fill={C.purple} />
        <path d="M8 16 L16 8 L24 16 L16 24 Z" fill="white" opacity=".9" />
        <circle cx="16" cy="16" r="4" fill="white" />
      </svg>
      <span style={{ fontWeight: 700, fontSize: 17, color: C.navy, letterSpacing: "-0.3px" }}>Sadie</span>
    </div>
  );
}

function EnvBadge({ env }) {
  const e = ENVS.find(x => x.key === env);
  if (!e) return null;
  return <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: e.light, color: e.color, letterSpacing: ".4px" }}>{env}</span>;
}

function Avatar({ name, size = 32 }) {
  const initials = name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  return <div style={{ width: size, height: size, borderRadius: "50%", background: C.purpleLight, color: C.purple, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.38, fontWeight: 600, flexShrink: 0 }}>{initials}</div>;
}

function Topbar({ env, user }) {
  return (
    <div style={s.topbar}>
      <Logo />
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        {env && <EnvBadge env={env} />}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Avatar name={user} size={30} />
          <span style={{ fontSize: 13, fontWeight: 500, color: C.gray700 }}>{user}</span>
        </div>
      </div>
    </div>
  );
}

function MultiSelect({ options, selected, onChange, placeholder }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const allSelected = selected.length === options.length;
  const label = selected.length === 0 ? placeholder : allSelected ? "All integrations" : selected.join(", ");
  const Checkbox = ({ checked, indeterminate }) => (
    <div style={{ width: 16, height: 16, borderRadius: 4, border: `1.5px solid ${checked || indeterminate ? C.purple : C.gray300}`, background: checked ? C.purple : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {checked && <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 5l2.5 2.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      {!checked && indeterminate && <div style={{ width: 8, height: 1.5, background: C.purple, borderRadius: 1 }} />}
    </div>
  );
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div onClick={() => setOpen(o => !o)} style={{ ...s.input, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", userSelect: "none", color: selected.length ? C.gray900 : C.gray400 }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13 }}>{label}</span>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ transform: open ? "rotate(180deg)" : "none", transition: ".15s", flexShrink: 0 }}>
          <path d="M4 6l4 4 4-4" stroke={C.gray400} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,.1)", zIndex: 100, overflow: "hidden" }}>
          <div onClick={() => onChange(allSelected ? [] : [...options])} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", cursor: "pointer", background: allSelected ? C.purpleLight : C.gray50, borderBottom: `1px solid ${C.border}`, fontSize: 13, fontWeight: 600, color: C.navy }}>
            <Checkbox checked={allSelected} indeterminate={selected.length > 0 && !allSelected} />
            All integrations
          </div>
          {options.map(opt => {
            const checked = selected.includes(opt);
            return (
              <div key={opt} onClick={() => onChange(checked ? selected.filter(x => x !== opt) : [...selected, opt])} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px 10px 18px", cursor: "pointer", background: checked ? C.purpleLight : "transparent", fontSize: 13, color: C.gray900 }}>
                <Checkbox checked={checked} indeterminate={false} />
                {opt}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Modal({ children, width = 860 }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(17,24,39,.45)", zIndex: 999, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ background: C.white, borderRadius: 16, width: "100%", maxWidth: width, maxHeight: "90vh", overflow: "auto", boxShadow: "0 20px 60px rgba(0,0,0,.2)" }}>
        {children}
      </div>
    </div>
  );
}

function LoginPage({ onLogin }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const submit = () => { if (!email || !pw) { setErr("Please fill in all fields."); return; } onLogin(); };
  return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 400 }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 32 }}><Logo /></div>
        <div style={{ ...s.card, borderRadius: 16, padding: "36px 40px" }}>
          <h2 style={{ fontSize: 22, fontWeight: 600, color: C.navy, margin: "0 0 4px" }}>Welcome back</h2>
          <p style={{ fontSize: 14, color: C.gray500, margin: "0 0 28px" }}>Sign in to your Sadie account</p>
          <label style={{ fontSize: 12, fontWeight: 500, color: C.gray500, display: "block", marginBottom: 6 }}>Email address</label>
          <input value={email} onChange={e => setEmail(e.target.value)} placeholder="you@heysadie.ai" style={{ ...s.input, marginBottom: 16 }} />
          <label style={{ fontSize: 12, fontWeight: 500, color: C.gray500, display: "block", marginBottom: 6 }}>Password</label>
          <input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="••••••••" style={{ ...s.input, marginBottom: 8 }} onKeyDown={e => e.key === "Enter" && submit()} />
          <div style={{ textAlign: "right", marginBottom: 24 }}>
            <span style={{ fontSize: 13, color: C.purple, cursor: "pointer", fontWeight: 500 }}>Forgot password?</span>
          </div>
          {err && <div style={{ fontSize: 13, color: C.red, marginBottom: 12 }}>{err}</div>}
          <button onClick={submit} style={{ ...s.btn, width: "100%", justifyContent: "center", background: C.purple, color: C.white, fontSize: 14, padding: "10px 0", borderRadius: 10 }}>Sign in</button>
        </div>
      </div>
    </div>
  );
}

function EnvPage({ onSelect }) {
  const [hovered, setHovered] = useState(null);
  return (
    <div style={{ minHeight: "100vh", background: C.bg }}>
      <div style={s.topbar}><Logo /></div>
      <div style={{ maxWidth: 680, margin: "80px auto", padding: "0 24px" }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, color: C.navy, margin: "0 0 8px" }}>Choose environment</h1>
        <p style={{ fontSize: 15, color: C.gray500, margin: "0 0 40px" }}>Select the environment you want to manage prompt fragments in.</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {ENVS.map(env => (
            <div key={env.key} onClick={() => onSelect(env.key)} onMouseEnter={() => setHovered(env.key)} onMouseLeave={() => setHovered(null)}
              style={{ ...s.card, display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", border: `1.5px solid ${hovered === env.key ? env.color : C.border}`, borderRadius: 14, padding: "20px 24px", transition: "all .15s", background: hovered === env.key ? env.light : C.white }}>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ width: 44, height: 44, borderRadius: 10, background: env.light, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <div style={{ width: 14, height: 14, borderRadius: "50%", background: env.color }} />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: C.navy }}>{env.key} <span style={{ fontWeight: 400, color: C.gray500, fontSize: 13 }}>— {env.label}</span></div>
                  <div style={{ fontSize: 13, color: C.gray400, marginTop: 2 }}>{env.desc}</div>
                </div>
              </div>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M7 5l4 4-4 4" stroke={hovered === env.key ? env.color : C.gray300} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function EditorPage({ env, user, onCommit }) {
  const [integrations, setIntegrations] = useState([]);
  const [committed, setCommitted] = useState(initFragments);
  // staged: { [id]: { name, content, isNew?, isDeleted? } }
  const [staged, setStaged] = useState({});
  const [selected, setSelected] = useState(null);
  const [editName, setEditName] = useState("");
  const [editContent, setEditContent] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [showDiff, setShowDiff] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const dragRef = useRef(null);
  const [dragOver, setDragOver] = useState(null);

  // Live view: committed (minus deleted) + edits applied + new fragments
  const fragments = [
    ...committed
      .filter(f => !staged[f.id]?.isDeleted)
      .map(f => staged[f.id] ? { ...f, ...staged[f.id] } : f),
    ...Object.values(staged).filter(x => x.isNew).map(x => ({ id: x.id, name: x.name, content: x.content })),
  ];

  const stagedCount = Object.keys(staged).length;
  const hasChanges = stagedCount > 0;

  const selectFrag = (f) => {
    setSelected(f);
    setEditName(f.name);
    setEditContent(f.content);
  };

  const handleStage = () => {
    if (!selected) return;
    const orig = committed.find(f => f.id === selected.id);
    const unchanged = orig && editName === orig.name && editContent === orig.content;
    if (unchanged) return;
    const entry = staged[selected.id] ?? {};
    setStaged(s => ({ ...s, [selected.id]: { ...entry, name: editName, content: editContent } }));
    setSelected(f => ({ ...f, name: editName, content: editContent }));
  };

  const unstage = (id) => {
    setStaged(s => { const n = { ...s }; delete n[id]; return n; });
    if (selected?.id === id) {
      const orig = committed.find(f => f.id === id);
      if (orig) { setSelected(orig); setEditName(orig.name); setEditContent(orig.content); }
      else setSelected(null);
    }
  };

  const handleAdd = () => {
    if (!newName.trim()) return;
    const id = Date.now();
    const name = newName.startsWith("[") ? newName : `[${newName}]`;
    setStaged(s => ({ ...s, [id]: { id, name, content: "", isNew: true } }));
    setShowAdd(false); setNewName("");
    selectFrag({ id, name, content: "" });
  };

  const handleDeleteClick = (f) => setDeleteTarget(f);

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const { id } = deleteTarget;
    if (staged[id]?.isNew) {
      // New unsaved fragment — just drop from staged
      setStaged(s => { const n = { ...s }; delete n[id]; return n; });
    } else {
      // Existing committed fragment — mark deleted in staged
      setStaged(s => ({ ...s, [id]: { ...(s[id] ?? {}), isDeleted: true } }));
    }
    if (selected?.id === id) setSelected(null);
    setDeleteTarget(null);
  };

  const commitAll = () => {
    const next = committed
      .filter(f => !staged[f.id]?.isDeleted)
      .map(f => staged[f.id] ? { ...f, name: staged[f.id].name, content: staged[f.id].content } : f);
    const newOnes = Object.values(staged)
      .filter(x => x.isNew)
      .map(x => ({ id: x.id, name: x.name, content: x.content }));
    setCommitted([...next, ...newOnes]);
    setStaged({});
    setShowDiff(false);
    onCommit({ count: stagedCount, env, integrations });
  };

  const dragStart = (id) => { dragRef.current = id; };
  const dragDrop = (targetId) => {
    if (!dragRef.current || dragRef.current === targetId) return;
    const from = fragments.findIndex(f => f.id === dragRef.current);
    const to = fragments.findIndex(f => f.id === targetId);
    const arr = [...committed];
    const [item] = arr.splice(from, 1);
    arr.splice(to, 0, item);
    setCommitted(arr);
    dragRef.current = null; setDragOver(null);
  };

  const oldPrompt = buildFullPrompt(committed);
  const newPrompt = buildFullPrompt(fragments);
  const fullDiff = computeDiff(oldPrompt, newPrompt);
  const oldTokens = estTokens(oldPrompt);
  const newTokens = estTokens(newPrompt);
  const tokenDelta = newTokens - oldTokens;

  const highlightPrompt = () => {
    if (!selected) return newPrompt;
    const marker = `${selected.name}\n${selected.content}`;
    return newPrompt.replace(marker, `%%HL%%${marker}%%/HL%%`);
  };
  const promptParts = highlightPrompt().split(/(%%HL%%[\s\S]*?%%\/HL%%)/);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", width: "100vw", background: C.bg }}>
      <Topbar env={env} user={user} />

      {hasChanges && (
        <div style={{ background: C.navy, padding: "10px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, overflow: "hidden" }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.amber, flexShrink: 0 }} />
            <span style={{ fontSize: 13, color: "rgba(255,255,255,.85)", flexShrink: 0 }}>
              <strong style={{ color: C.white }}>{stagedCount} fragment{stagedCount > 1 ? "s" : ""}</strong> staged
            </span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {Object.entries(staged).map(([id, val]) => {
                const f = fragments.find(x => x.id === Number(id)) ?? val;
                const label = val.isDeleted ? `${f?.name} (deleted)` : f?.name;
                return (
                  <span key={id} style={{ fontSize: 11, background: val.isDeleted ? "rgba(220,38,38,.25)" : "rgba(255,255,255,.12)", color: val.isDeleted ? "#fca5a5" : "rgba(255,255,255,.8)", padding: "2px 8px", borderRadius: 20, display: "flex", alignItems: "center", gap: 5 }}>
                    {label}
                    <span onClick={() => unstage(Number(id))} style={{ cursor: "pointer", opacity: .6 }}>✕</span>
                  </span>
                );
              })}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
            <button onClick={() => setStaged({})} style={{ ...s.btn, background: "rgba(255,255,255,.1)", color: "rgba(255,255,255,.8)", border: "1px solid rgba(255,255,255,.15)", fontSize: 12, padding: "6px 14px" }}>Discard all</button>
            <button onClick={() => setShowDiff(true)} style={{ ...s.btn, background: C.purple, color: C.white, fontSize: 12, padding: "6px 14px" }}>Review & commit {stagedCount} change{stagedCount > 1 ? "s" : ""} →</button>
          </div>
        </div>
      )}

      <div style={{ display: "flex", flex: 1, overflow: "hidden", minWidth: 0 }}>
        {/* Sidebar */}
        <div style={{ width: 280, minWidth: 280, background: C.white, borderRight: `1px solid ${C.border}`, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ padding: "16px 16px 10px" }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: C.gray400, textTransform: "uppercase", letterSpacing: ".8px", marginBottom: 12 }}>Integration</div>
            <MultiSelect options={ALL_INTEGRATIONS} selected={integrations} onChange={setIntegrations} placeholder="Select integrations…" />
          </div>
          {integrations.length === 0 ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
              <span style={{ fontSize: 12, color: C.gray400, textAlign: "center", lineHeight: 1.6 }}>Select an integration to load its fragments</span>
            </div>
          ) : (<>
            <div style={{ borderTop: `1px solid ${C.border}`, margin: "0 16px" }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px 8px" }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: C.gray400, textTransform: "uppercase", letterSpacing: ".8px" }}>Fragments</span>
              <button onClick={() => setShowAdd(true)} style={{ ...s.btn, padding: "4px 8px", background: C.purpleLight, color: C.purple, borderRadius: 6, fontSize: 12 }}>+ Add</button>
            </div>
            {showAdd && (
              <div style={{ margin: "0 12px 10px", display: "flex", gap: 6 }}>
                <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Fragment name" style={{ ...s.input, fontSize: 12, padding: "6px 9px" }} onKeyDown={e => e.key === "Enter" && handleAdd()} autoFocus />
                <button onClick={handleAdd} style={{ ...s.btn, padding: "6px 10px", background: C.purple, color: C.white, fontSize: 12, borderRadius: 6 }}>Add</button>
              </div>
            )}
            <div style={{ flex: 1, overflowY: "auto", padding: "0 10px 16px" }}>
              {fragments.map(f => (
                <div key={f.id} draggable onDragStart={() => dragStart(f.id)} onDragOver={e => { e.preventDefault(); setDragOver(f.id); }} onDrop={() => dragDrop(f.id)} onDragLeave={() => setDragOver(null)}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 10px", borderRadius: 8, marginBottom: 2, cursor: "pointer", background: selected?.id === f.id ? C.purpleLight : dragOver === f.id ? C.gray100 : "transparent", border: `1px solid ${selected?.id === f.id ? C.purpleMid : "transparent"}`, transition: "all .1s" }}
                  onClick={() => selectFrag(f)}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, opacity: .3, cursor: "grab" }}><circle cx="4" cy="3" r="1" fill={C.gray500} /><circle cx="8" cy="3" r="1" fill={C.gray500} /><circle cx="4" cy="6" r="1" fill={C.gray500} /><circle cx="8" cy="6" r="1" fill={C.gray500} /><circle cx="4" cy="9" r="1" fill={C.gray500} /><circle cx="8" cy="9" r="1" fill={C.gray500} /></svg>
                  <span style={{ fontSize: 13, fontWeight: selected?.id === f.id ? 600 : 400, color: selected?.id === f.id ? C.purple : C.gray700, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                  {staged[f.id] && !staged[f.id].isDeleted && <div style={{ width: 7, height: 7, borderRadius: "50%", background: C.amber, flexShrink: 0 }} />}
                  <button onClick={e => { e.stopPropagation(); handleDeleteClick(f); }} style={{ ...s.btn, padding: "2px 6px", background: "transparent", color: C.gray300, fontSize: 13, border: "none", opacity: selected?.id === f.id ? 1 : 0, transition: ".1s" }}>✕</button>
                </div>
              ))}
            </div>
          </>)}
        </div>

        {/* Full prompt preview */}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden", borderRight: `1px solid ${C.border}` }}>
          <div style={{ padding: "14px 20px", borderBottom: `1px solid ${C.border}`, background: C.white, display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: C.gray700 }}>Full prompt preview</span>
            {integrations.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {hasChanges && <span style={{ fontSize: 11, color: C.amber, background: C.amberLight, padding: "2px 8px", borderRadius: 20, fontWeight: 500 }}>{stagedCount} pending</span>}
                <span style={{ fontSize: 11, color: C.gray400, background: C.gray100, padding: "3px 10px", borderRadius: 20 }}>
                  {integrations.length === ALL_INTEGRATIONS.length ? "All integrations" : integrations.join(", ")}
                </span>
              </div>
            )}
          </div>
          {integrations.length === 0 ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
              <svg width="44" height="44" viewBox="0 0 44 44" fill="none"><rect x="8" y="10" width="28" height="3" rx="1.5" fill={C.gray200} /><rect x="8" y="18" width="20" height="3" rx="1.5" fill={C.gray200} /><rect x="8" y="26" width="24" height="3" rx="1.5" fill={C.gray200} /><rect x="8" y="34" width="16" height="3" rx="1.5" fill={C.gray200} /></svg>
              <span style={{ fontSize: 13, color: C.gray400 }}>Select an integration to preview the full prompt</span>
            </div>
          ) : (
            <div style={{ flex: 1, overflowY: "auto", padding: "20px", fontFamily: "monospace", fontSize: 12.5, lineHeight: 1.7, color: C.gray700, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
              {promptParts.map((part, i) => {
                if (part.startsWith("%%HL%%")) {
                  const clean = part.replace("%%HL%%", "").replace("%%/HL%%", "");
                  return <span key={i} style={{ background: "#FEF9C3", borderLeft: `3px solid #FBBF24`, paddingLeft: 8, display: "block", borderRadius: "0 4px 4px 0" }}>{clean}</span>;
                }
                return <span key={i}>{part}</span>;
              })}
            </div>
          )}
        </div>

        {/* Fragment editor */}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", background: C.white, overflow: "hidden" }}>
          {!selected ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: C.gray400, gap: 10 }}>
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none"><rect x="8" y="10" width="24" height="3" rx="1.5" fill={C.gray200} /><rect x="8" y="18" width="18" height="3" rx="1.5" fill={C.gray200} /><rect x="8" y="26" width="21" height="3" rx="1.5" fill={C.gray200} /></svg>
              <span style={{ fontSize: 13 }}>Select a fragment to edit</span>
            </div>
          ) : (
            <>
              <div style={{ padding: "14px 20px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: C.gray700 }}>Fragment editor</span>
                <div style={{ display: "flex", gap: 8 }}>
                  {staged[selected.id] && !staged[selected.id].isDeleted && <span style={{ fontSize: 11, color: C.amber, background: C.amberLight, padding: "2px 8px", borderRadius: 20, fontWeight: 500 }}>staged</span>}
                  <span style={{ fontSize: 11, color: C.gray400, background: C.gray100, padding: "2px 8px", borderRadius: 20 }}>editing</span>
                </div>
              </div>
              <div style={{ padding: "16px 20px", borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: C.gray400, display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: ".6px" }}>Fragment name</label>
                <input value={editName} onChange={e => setEditName(e.target.value)} style={{ ...s.input }} />
              </div>
              <div style={{ flex: 1, padding: "16px 20px", display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: C.gray400, display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: ".6px" }}>Content</label>
                <textarea value={editContent} onChange={e => setEditContent(e.target.value)} style={{ flex: 1, ...s.input, resize: "none", fontFamily: "monospace", fontSize: 13, lineHeight: 1.7 }} />
              </div>
              <div style={{ padding: "14px 20px", borderTop: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
                <span style={{ fontSize: 12, color: C.gray400 }}>{estTokens(`${editName}\n${editContent}`)} tokens</span>
                <div style={{ display: "flex", gap: 8 }}>
                  {staged[selected.id] && !staged[selected.id].isDeleted && <button onClick={() => unstage(selected.id)} style={{ ...s.btn, background: C.gray100, color: C.gray700, border: `1px solid ${C.border}`, fontSize: 12 }}>Unstage</button>}
                  <button onClick={handleStage} style={{ ...s.btn, background: C.purple, color: C.white, fontSize: 13 }}>Stage changes</button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Full diff modal */}
      {showDiff && (
        <Modal width={960}>
          <div style={{ padding: "24px 28px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: C.navy }}>Review all changes</h3>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: C.gray500 }}>Full prompt diff — {stagedCount} fragment{stagedCount > 1 ? "s" : ""} changed · {env}</p>
            </div>
            <button onClick={() => setShowDiff(false)} style={{ ...s.btn, background: "transparent", border: "none", color: C.gray400, fontSize: 18, padding: "4px 8px" }}>✕</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>
            <div style={{ borderRight: `1px solid ${C.border}` }}>
              <div style={{ padding: "10px 16px", background: C.redLight, borderBottom: `1px solid ${C.border}`, fontSize: 12, fontWeight: 600, color: C.red }}>Before — full prompt</div>
              <div style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 12, lineHeight: 1.8, maxHeight: 400, overflowY: "auto" }}>
                {fullDiff.filter(d => d.type !== "add").map((line, i) => (
                  <div key={i} style={{ background: line.type === "remove" ? "#FEE2E2" : "transparent", color: line.type === "remove" ? C.red : C.gray500, padding: "1px 6px", borderRadius: 3, whiteSpace: "pre-wrap" }}>
                    {line.type === "remove" ? "- " : "  "}{line.text}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div style={{ padding: "10px 16px", background: C.greenLight, borderBottom: `1px solid ${C.border}`, fontSize: 12, fontWeight: 600, color: C.green }}>After — full prompt</div>
              <div style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 12, lineHeight: 1.8, maxHeight: 400, overflowY: "auto" }}>
                {fullDiff.filter(d => d.type !== "remove").map((line, i) => (
                  <div key={i} style={{ background: line.type === "add" ? "#DCFCE7" : "transparent", color: line.type === "add" ? C.green : C.gray500, padding: "1px 6px", borderRadius: 3, whiteSpace: "pre-wrap" }}>
                    {line.type === "add" ? "+ " : "  "}{line.text}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div style={{ padding: "16px 28px", borderTop: `1px solid ${C.border}`, background: C.gray50, borderRadius: "0 0 16px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
            <div style={{ display: "flex", gap: 8 }}>
              {[{ label: "Before", val: oldTokens, color: C.gray700 }, { label: "After", val: newTokens, color: C.gray700 }, { label: "Delta", val: (tokenDelta > 0 ? "+" : "") + tokenDelta, color: tokenDelta > 0 ? C.red : tokenDelta < 0 ? C.green : C.gray400 }].map(({ label, val, color }) => (
                <div key={label} style={{ background: C.white, border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 14px", textAlign: "center" }}>
                  <div style={{ fontSize: 10, color: C.gray400, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 2 }}>{label}</div>
                  <div style={{ fontSize: 15, fontWeight: 700, color }}>{val} <span style={{ fontSize: 11, fontWeight: 400, color: C.gray400 }}>tokens</span></div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setShowDiff(false)} style={{ ...s.btn, background: C.white, color: C.gray700, border: `1px solid ${C.border}` }}>Cancel</button>
              <button onClick={commitAll} style={{ ...s.btn, background: C.purple, color: C.white }}>Commit all changes</button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete modal */}
      {deleteTarget && (
        <Modal width={460}>
          <div style={{ padding: "28px 28px 24px" }}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: C.redLight, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M8 4h4M3 6h14M5 6l1 10h8l1-10" stroke={C.red} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
            <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 600, color: C.navy }}>Delete fragment?</h3>
            <p style={{ margin: "0 0 24px", fontSize: 14, color: C.gray500, lineHeight: 1.6 }}>
              Are you sure you want to delete <strong style={{ color: C.navy }}>{deleteTarget.name}</strong>? This will be staged and applied on commit.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button onClick={() => setDeleteTarget(null)} style={{ ...s.btn, background: C.white, color: C.gray700, border: `1px solid ${C.border}` }}>Cancel</button>
              <button onClick={confirmDelete} style={{ ...s.btn, background: C.red, color: C.white }}>Delete fragment</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CommittedPage({ data, onBack, user }) {
  return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", flexDirection: "column" }}>
      <Topbar env={data.env} user={user} />
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", maxWidth: 480, padding: "0 24px" }}>
          <div style={{ width: 64, height: 64, borderRadius: "50%", background: C.greenLight, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 24px" }}>
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M5 14l6 6L23 8" stroke={C.green} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: C.navy, margin: "0 0 10px" }}>Changes committed</h1>
          <p style={{ fontSize: 15, color: C.gray500, margin: "0 0 28px", lineHeight: 1.6 }}>
            <strong style={{ color: C.navy }}>{data.count} fragment{data.count > 1 ? "s" : ""}</strong> committed to <EnvBadge env={data.env} /> successfully.
          </p>
          <div style={{ ...s.card, borderRadius: 12, textAlign: "left", marginBottom: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: C.gray400 }}>Environment</span><EnvBadge env={data.env} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: C.gray400 }}>Fragments changed</span>
              <span style={{ fontSize: 13, fontWeight: 500, color: C.gray700 }}>{data.count}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: C.gray400 }}>Integrations</span>
              <span style={{ fontSize: 13, color: C.gray700 }}>{data.integrations.length ? data.integrations.join(", ") : "All"}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, color: C.gray400 }}>Committed by</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Avatar name={user} size={20} />
                <span style={{ fontSize: 13, color: C.gray700 }}>{user}</span>
              </div>
            </div>
          </div>
          <button onClick={onBack} style={{ ...s.btn, background: C.purple, color: C.white, padding: "10px 28px", fontSize: 14, borderRadius: 10 }}>Back to editor</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState("login");
  const [env, setEnv] = useState(null);
  const [commitData, setCommitData] = useState(null);
  const user = "Nour Kachmar";
  return (
    <>
      {page === "login" && <LoginPage onLogin={() => setPage("env")} />}
      {page === "env" && <EnvPage onSelect={e => { setEnv(e); setPage("editor"); }} />}
      {page === "editor" && <EditorPage env={env} user={user} onCommit={d => { setCommitData(d); setPage("committed"); }} />}
      {page === "committed" && <CommittedPage data={commitData} user={user} onBack={() => setPage("editor")} />}
    </>
  );
}