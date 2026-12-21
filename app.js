const { useState, useEffect, useRef } = React;

const API = CONFIG.API_URL.replace(/\/$/, "");
const DEMO_MODE = !API;
const TILES = {
  dark: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
  light: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
};
const TOTAL_UNITS = UNIT_NAMES.length; // 36 states + FCT = 37
const PRIMARY = INDICATORS[0].key;

const DATASETS = {
  states: { label: "State indicators", spec: STATE_SPEC, mergeKey: "state_code", sample: "sample-state-indicators.csv", endpoint: "states" },
  projects: { label: "Project records", spec: PROJECT_SPEC, mergeKey: "project_id", sample: "sample-project-records.csv", endpoint: "projects" },
};

const colorFor = (v, max = 100, invert = false) => {
  const r0 = Math.max(0, Math.min(1, max ? v / max : 0));
  const r = invert ? 1 - r0 : r0;
  return `hsl(${Math.round(8 + 157 * r)}, 62%, 52%)`;
};
const indMax = (ind, states) => ind.max ?? Math.max(1, ...states.map((s) => s[ind.key]));
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const fmt = (v, unit) => {
  const n = Math.round(v * 10) / 10;
  return unit === "%" ? `${n}%` : unit ? `${n} ${unit}` : `${n}`;
};
const num = (v) => Math.round(v).toLocaleString("en-NG");
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const missingUnits = (states) => UNIT_NAMES.filter((n) => !states.some((s) => s.state === n));
const isSynthetic = (rows) => rows.some((r) => /synthetic/i.test(r.data_status || ""));

function normalizeRows(data, spec) {
  return data
    .map((r) => {
      const o = { ...r };
      spec.forEach((c) => { if (c.type !== "text") o[c.key] = Number(r[c.key]); });
      return o;
    })
    .filter((r) => spec.every((c) => (c.type === "text" ? r[c.key] : Number.isFinite(r[c.key]))));
}

async function fetchList(path, spec, mock) {
  if (DEMO_MODE) return mock;
  const res = await fetch(`${API}/api/${path}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error("Unexpected response from the API");
  return normalizeRows(data, spec);
}

async function uploadDataset(file, kind, token) {
  if (DEMO_MODE) return;
  const body = new FormData();
  body.append("file", file);
  body.append("dataset", kind); // "states" or "projects"
  const res = await fetch(`${API}/api/admin/upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  if (!res.ok) throw new Error((await res.text()) || `Upload failed (${res.status})`);
}

function parseCsv(text, spec) {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], errors: ["The file has no data rows."] };
  const split = (line) => {
    const out = [];
    let cur = "", quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) { out.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const header = split(lines[0]).map((h) => h.toLowerCase());
  const missing = spec.map((c) => c.key).filter((k) => !header.includes(k));
  if (missing.length) return { rows: [], errors: [`Missing columns: ${missing.join(", ")}`] };

  const rows = [], errors = [];
  const seen = {};
  spec.forEach((c) => { if (c.unique) seen[c.key] = new Set(); });

  lines.slice(1).forEach((line, i) => {
    const n = i + 2; 
    const cells = split(line);
    const raw = {};
    header.forEach((h, idx) => (raw[h] = cells[idx]));
    const row = {};

    for (const c of spec) {
      let v = raw[c.key];
      if (v === undefined || v === "") { 
        errors.push(`Row ${n}: "${c.key}" is empty.`); 
        return;
      }
      if (c.type === "text") {
        if (c.oneOf) {
          const hit = c.oneOf.find((o) => o.toLowerCase() === v.toLowerCase());
          if (!hit) { errors.push(`Row ${n}: "${c.key}" value "${v}" is not recognised.`); return;}
          v = hit;
        }
        if (c.unique && seen[c.key].has(v)) { 
          errors.push(`Row ${n}: duplicate ${c.key} "${v}".`);
          return;
        }
      } 
      else{
        const x = Number(v);
        if (Number.isNaN(x)) { 
          errors.push(`Row ${n}: "${c.key}" must be a number.`); 
          return;
        }
        if (c.type === "int" && !Number.isInteger(x)) {
          errors.push(`Row ${n}: "${c.key}" must be a whole number.`); 
          return;
        }
        if ((c.min !== undefined && x < c.min) || (c.max !== undefined && x > c.max)) {
          const range = c.max !== undefined ? `between ${c.min} and ${c.max}` : `at least ${c.min}`;
          errors.push(`Row ${n}: "${c.key}" must be ${range}.`);
          return;
        }
        v = x;
      }
      row[c.key] = v;
    }
    spec.forEach((c) => { if (c.unique) seen[c.key].add(row[c.key]); });
    rows.push(row);
  });
  return { rows, errors };
}
function Tabs({ items, value, onChange, label }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          className={`tab ${value === it.value ? "active" : ""}`}
          onClick={() => onChange(it.value)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

function Metric({ name, value, sub }) {
  return (
    <div className="card metric">
      <p className="metric-name">{name}</p>
      <p className="metric-value">{value}</p>
      <p className="metric-sub">{sub}</p>
    </div>
  );
}

function StatusDot({ status }) {
  return <span className="dot" style={{ background: STATUS_COLORS[status] || "#999" }}/>;
}

function Notice({ synthetic }) {
  if (!synthetic) return null;
  return (
    <div className="notice" role="note">
      <strong>Demo data — not official statistics.</strong> Every indicator and project record is synthetic and
      for software testing only. Do not use it for policy, public claims or research.
    </div>
  );
}

function EnergyMap({ states, projects, showProjects, indicator, selected, onSelect, theme }) {
  const el = useRef(null);
  const map = useRef(null);
  const tiles = useRef(null);
  const layer = useRef(null);
  const projLayer = useRef(null);
  const markers = useRef({});
  const ind = INDICATORS.find((i) => i.key === indicator);
  const max = indMax(ind, states);

  useEffect(() => {
    map.current = L.map(el.current, { minZoom: 5, scrollWheelZoom: false });
    map.current.fitBounds(NIGERIA_BOUNDS); // whole country, whatever the screen size
    layer.current = L.layerGroup().addTo(map.current);
    projLayer.current = L.layerGroup().addTo(map.current);
    return () => map.current.remove();
  }, []);

  useEffect(() => {
    if (tiles.current) tiles.current.remove();
    tiles.current = L.tileLayer(TILES[theme], {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(map.current);
  }, [theme]);

  useEffect(() => {
    layer.current.clearLayers();
    markers.current = {};
    states.forEach((s) => {
      markers.current[s.state_code] = L.circleMarker([s.latitude, s.longitude], { radius: 8 })
        .bindPopup(
          `<strong>${esc(s.state)}</strong><br>${ind.label}: ${fmt(s[indicator], ind.unit)}<br>Year: ${esc(s.reporting_year)}` +
          `<br><em>${esc(s.data_status)}</em>`
        )
        .on("click", () => onSelect(s.state_code))
        .addTo(layer.current);
    });
  }, [states, indicator]);

  useEffect(() => {
    const outline = theme === "dark" ? "#ffffff" : "#1f1e24";
    states.forEach((s) => {
      const m = markers.current[s.state_code];
      if (!m) return;
      const on = s.state_code === selected;
      const c = colorFor(s[indicator], max, ind.invert);
      m.setStyle({
        radius: on ? 11 : 8,
        color: on ? outline : c,
        weight: on ? 3 : 1.5,
        fillColor: c,
        fillOpacity: 0.85,
      });
      if (on) m.bringToFront();
    });
  }, [states, indicator, selected, theme]);

  useEffect(() => {
    projLayer.current.clearLayers();
    if (!showProjects) return;
    projects.forEach((p) => {
      L.circleMarker([p.latitude, p.longitude], {
        radius: 5, weight: 1.5, color: theme === "dark" ? "#1f1e24" : "#ffffff",
        fillColor: STATUS_COLORS[p.status] || "#999", fillOpacity: 1,
      })
        .bindPopup(
          `<strong>${esc(p.project_name)}</strong><br>${esc(p.project_type)} · ${esc(p.status)}<br>` +
          `${esc(p.state)} · ${num(p.capacity_kw)} kW · ${num(p.beneficiaries_estimate)} beneficiaries<br>` +
          `Commissioning: ${esc(p.commissioning_year)}<br><em>${esc(p.data_status)}</em>`
        )
        .addTo(projLayer.current);
    });
  }, [projects, showProjects, theme]);

  return (
    <div className="map-wrap">
      <div ref={el} className="map" />
      <div className="legend">
        <span>Low</span>
        <span className="legend-bar" style={ind.invert ? { transform: "scaleX(-1)"} : undefined}/>
        <span>High</span>
        {showProjects && (
          <span className="legend-status">
            {PROJECT_STATUSES.map((st) => <span key={st}><StatusDot status={st}/>{st}</span>)}
          </span>
        )}
      </div>
    </div>
  );
}

function RankedBars({ states, indicator, selected, onSelect }) {
  const ind = INDICATORS.find((i) => i.key === indicator);
  const max = indMax(ind, states);
  const sorted = [...states].sort((a, b) => b[indicator] - a[indicator]);
  const mean = avg(states.map((s) => s[indicator]));
  return (
    <div>
      <div className="bars bars-scroll">
        {sorted.map((s) => (
          <button key={s.state_code} className={`bar-row ${selected === s.state_code ? "active" : ""}`} onClick={() => onSelect(s.state_code)}>
            <span className="bar-name">{s.state}</span>
            <span className="bar-track">
              <span className="bar-fill" style={{ width: `${(s[indicator] / max) * 100}%`, background: colorFor(s[indicator], max, ind.invert) }} />
              <span className="bar-avg" style={{ left: `${(mean / max) * 100}%` }} />
            </span>
            <span className="bar-val">{fmt(s[indicator], ind.unit === "NGN/kWh" ? "" : ind.unit)}</span>
          </button>
        ))}
      </div>
      <p className="note">Vertical tick = average of tracked states ({fmt(mean, ind.unit)}).</p>
    </div>
  );
}

function CompareChart({ states }) {
  const [a, setA] = useState(states[0]?.state_code);
  const [b, setB] = useState(states[1]?.state_code);
  const A = states.find((s) => s.state_code === a) || states[0];
  const B = states.find((s) => s.state_code === b) || states[1];
  if (!A || !B) return <p className="note">Add at least two states to compare.</p>;
  const pick = (label, val, set) => (
    <label>
      <span className="label">{label}</span>
      <select value={val} onChange={(e) => set(e.target.value)}>
        {states.map((s) => <option key={s.state_code} value={s.state_code}>{s.state}</option>)}
      </select>
    </label>
  );
  return (
    <div>
      <div className="compare-pick">{pick("State A", A.state_code, setA)}{pick("State B", B.state_code, setB)}</div>
      {INDICATORS.map((ind) => {
        const max = indMax(ind, states);
        return (
          <div key={ind.key} className="cmp-row">
            <p className="cmp-title">{ind.label}</p>
            {[[A, "a"], [B, "b"]].map(([s, cls]) => (
              <div key={cls} className="cmp-line">
                <span className="cmp-name">{s.state}</span>
                <span className="bar-track"><span className={`bar-fill cmp-${cls}`} style={{ width: `${(s[ind.key] / max) * 100}%` }} /></span>
                <span className="bar-val">{fmt(s[ind.key], ind.unit === "NGN/kWh" ? "" : ind.unit)}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
