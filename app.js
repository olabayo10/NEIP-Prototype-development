const { useState, useEffect, useRef } = React;

const API = CONFIG.API_URL.replace(/\/$/, "");
const DEMO_MODE = !API;
const TILES = {
  dark: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  light: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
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
const missingUnits = (states) => UNIT_NAMES.filter((n) => !states.some((s) => s.state_name === n));
const isSynthetic = (rows) => rows.some((r) => /synthetic/i.test(r.data_status || ""));


function normalizeRows(data, spec) {
  return data
    .map((r) => {
      const o = { ...r };

      spec.forEach((c) => {
        const value = r[c.key];

        if (c.type === "text") {
          o[c.key] = value;
        } else {
          o[c.key] = Number(value);
        }
      });

      return o;
    })
    .filter((r) =>
      spec.every((c) =>
        c.type === "text"
          ? typeof r[c.key] === "string" && r[c.key].length > 0
          : Number.isFinite(r[c.key])
      )
    );
}


async function fetchList(path, spec, mock) {
  if (DEMO_MODE) return mock;
  const res = await fetch(`${API}/${path}`);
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
  const res = await fetch(`${API}/admin/upload`, {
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
          `<strong>${esc(s.state_name)}</strong><br>${ind.label}: ${fmt(s[indicator], ind.unit)}<br>Year: ${esc(s.reporting_year)}` +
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
          `${esc(p.state_name)} · ${num(p.capacity_kw)} kW · ${num(p.beneficiaries_estimate)} beneficiaries<br>` +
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
            <span className="bar-name">{s.state_name}</span>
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
        {states.map((s) => <option key={s.state_code} value={s.state_code}>{s.state_name}</option>)}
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
                <span className="cmp-name">{s.state_name}</span>
                <span className="bar-track"><span className={`bar-fill cmp-${cls}`} style={{ width: `${(s[ind.key] / max) * 100}%`}}/></span>
                <span className="bar-val">{fmt(s[ind.key], ind.unit === "NGN/kWh" ? "" : ind.unit)}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}


function Projects({ projects, states, selectedState, showProjects, setShowProjects, rows, setRows }) {
  const { scope, type, status } = rows;

  const set = (k) => (e) =>
    setRows({ ...rows, [k]: e.target.value });

  const filtered = projects.filter(
    (p) =>
      (scope === "all" ||
        (scope === "selected"
          ? p.state_name === selectedState.state_name
          : p.state_name === scope)) &&
      (type === "all" || p.project_type === type) &&
      (status === "all" || p.status === status)
  );

  return {
    filtered,
    controls: (
      <>
        <div className="filters">
          <label>
            <span className="label">Show projects in</span>
            <select value={scope} onChange={set("scope")}>
              <option value="all">All states</option>
              <option value="selected">
                Map-selected state ({selectedState.state_name})
              </option>

              {states
                .slice()
                .sort((a, b) => a.state_name.localeCompare(b.state_name))
                .map((s) => (
                  <option key={s.state_code} value={s.state_name}>
                    {s.state_name}
                  </option>
                ))}
            </select>
          </label>

          <label>
            <span className="label">Type</span>
            <select value={type} onChange={set("type")}>
              <option value="all">All types</option>
              {PROJECT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>

          <label>
            <span className="label">Status</span>
            <select value={status} onChange={set("status")}>
              <option value="all">All statuses</option>
              {PROJECT_STATUSES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="check">
          <input
            type="checkbox"
            checked={showProjects}
            onChange={(e) => setShowProjects(e.target.checked)}
          />
          Plot these {filtered.length} projects on the map
        </label>
      </>
    )
  };
}


function AllStatesTable({ states }) {
  const [search, setSearch] = useState("");
  const downloadCSV = () => {
    const headers = [
      "State",
      ...INDICATORS.map((ind) => ind.label),
      "Year",
    ];

    const rows = filteredStates.map((s) => [
      s.state_name,
      ...INDICATORS.map((ind) => s[ind.key] ?? ""),
      s.reporting_year,
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "NEIP-state-energy-indicators.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  const filteredStates = states
    .filter((s) =>
      s.state_name.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => a.state_name.localeCompare(b.state_name));

  return (
    <div>
      <button type="button" onClick={downloadCSV}>
        Download CSV
      </button>

      <label className="field">
        <span className="label">Search state</span>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search for a state..."
        />
      </label>

      <p className="note">
        Showing {filteredStates.length} of {states.length} states and FCT.
      </p>

      <div className="table-scroll tall">
        <table>
          <thead>
            <tr>
              <th>State</th>
              {INDICATORS.map((ind) => (
                <th key={ind.key}>{ind.label}</th>
              ))}
              <th>Year</th>
            </tr>
          </thead>

          <tbody>
            {filteredStates.map((s) => (
              <tr key={s.state_code}>
                <td>{s.state_name}</td>

                {INDICATORS.map((ind) => (
                  <td key={ind.key}>
                    {fmt(s[ind.key], ind.unit)}
                  </td>
                ))}

                <td>{s.reporting_year}</td>
              </tr>
            ))}

            {filteredStates.length === 0 && (
              <tr>
                <td colSpan={INDICATORS.length + 2}>
                  No matching state found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Dashboard({ states, projects, theme }) {
  const [indicator, setIndicator] = useState(PRIMARY);
  const [selected, setSelected] = useState(null);
  const [showProjects, setShowProjects] = useState(true);
  const [filters, setFilters] = useState({ scope: "all", type: "all", status: "all" });
  if (!states.length) return <p className="note">No data yet. Upload a dataset in Admin.</p>;

  const ind = INDICATORS.find((i) => i.key === indicator);
  const sorted = [...states].sort((a, b) => b[indicator] - a[indicator]);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const defaultState = states.reduce((m, s) => (s[PRIMARY] > m[PRIMARY] ? s : m), states[0]);
  const current = states.find((s) => s.state_code === selected) || defaultState;
  const missing = missingUnits(states);
  const synthetic = isSynthetic(states) || isSynthetic(projects);
  const { filtered, controls } = Projects({ projects, states, selectedState: current, showProjects, setShowProjects, rows: filters, setRows: setFilters });
  const inState = projects.filter((p) => p.state_name === current.state_name).length;

  return (
    <>
      <Notice synthetic={synthetic} />
      <Tabs label="Indicator" value={indicator} onChange={setIndicator} items={INDICATORS.map((i) => ({ value: i.key, label: i.label }))} />

      <section>
        <h2 className="label">At a glance · {ind.label}</h2>
        <div className="grid-4">
          <Metric name="Average" value={fmt(avg(states.map((s) => s[indicator])), ind.unit)} sub={`${states.length} of ${TOTAL_UNITS} states + FCT tracked`} />
          <Metric name="Highest" value={fmt(best[indicator], ind.unit)} sub={best.state_name} />
          <Metric name="Lowest" value={fmt(worst[indicator], ind.unit)} sub={worst.state_name} />
          <Metric name="Gap" value={fmt(best[indicator] - worst[indicator], ind.unit === "%" ? "pp" : ind.unit)} sub="highest minus lowest" />
        </div>
        {missing.length > 0 && <p className="note">Not in the dataset yet: {missing.join(", ")}.</p>}
      </section>

      <section>
        <h2 className="label">Map · tap a state</h2>
        <div className="card flush">
          <EnergyMap
            states={states} projects={filtered} showProjects={showProjects}
            indicator={indicator} selected={current.state_code} onSelect={setSelected} theme={theme}
          />
        </div>
      </section>

      <section>
        <h2 className="label">{current.state_name} · all indicators</h2>
        <div className="grid-auto">
          {INDICATORS.map((i) => <Metric key={i.key} name={i.label} value={fmt(current[i.key], i.unit)} sub={`Year ${current.reporting_year}`}/>)}
          <Metric name="Project records" value={inState} sub="in this state"/>
        </div>
        <p className="note">Data status: {current.data_status}</p>
      </section>

      <section>
        <h2 className="label">Ranking · {ind.label}</h2>
        <div className="card"><RankedBars states={states} indicator={indicator} selected={current.state_code} onSelect={setSelected}/></div>
      </section>

      <section>
        <h2 className="label">Compare two states</h2>
        <div className="card"><CompareChart states={states}/></div>
      </section>

      <section>
        <h2 className="label">All States Energy Indicators</h2>
        <div className="card">
          <AllStatesTable states={states} />
        </div>
      </section>

      <section>
        <h2 className="label">Project records</h2>
        <div className="card">
          {controls}
          <div className="grid-auto tight">
            <Metric name="Projects" value={filtered.length} sub={`of ${projects.length} records`}/>
            <Metric name="Capacity" value={`${num(sum(filtered.map((p) => p.capacity_kw)))} kW`} sub="total, filtered"/>
            <Metric name="Beneficiaries" value={num(sum(filtered.map((p) => p.beneficiaries_estimate)))} sub="estimate, filtered"/>
          </div>
          {filtered.length === 0 ? (
            <p className="note">No projects match these filters.</p>
          ) : (
            <div className="table-scroll tall">
              <table>
                <thead><tr><th>ID</th><th>Project</th><th>State</th><th>Type</th><th>Status</th><th>kW</th><th>Beneficiaries</th><th>Year</th></tr></thead>
                <tbody>
                  {filtered.map((p) => (
                    <tr key={p.project_id}>
                      <td>{p.project_id}</td><td>{p.project_name}</td><td>{p.state_name}</td><td>{p.project_type}</td>
                      <td><StatusDot status={p.status} />{p.status}</td>
                      <td>{num(p.capacity_kw)}</td><td>{num(p.beneficiaries_estimate)}</td><td>{p.commissioning_year}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function Admin({ states, projects, setStates, setProjects, reload}) {
  const [kind, setKind] = useState("states");
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState([]);
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const [uploadHistory, setUploadHistory] = useState([]);
  const [historyStatus, setHistoryStatus] = useState("Loading upload history...");
  const ds = DATASETS[kind];
  const cols = ds.spec.map((c) => c.key);

  async function loadUploadHistory() {
    try {
      const response = await fetch(`${CONFIG.API_URL}/admin/uploads`);

      if (!response.ok) {
        throw new Error("Could not load upload history.");
      }

      const data = await response.json();

      setUploadHistory(data);
      setHistoryStatus("");
    } catch (error) {
      setHistoryStatus(error.message);
    }
  }

  useEffect(() => {
    if (!DEMO_MODE) {
      loadUploadHistory();
    }
  }, []);

  function reset() { 
    setFile(null); 
    setRows([]); 
    setErrors([]); 
    setInputKey((k) => k + 1);
  }
  function changeKind(k) { 
    setKind(k); 
    setStatus(""); 
    reset(); 
  }

  async function onPick(e) {
    const f = e.target.files && e.target.files[0];
    setStatus("");
    if (!f) { setFile(null); setRows([]); setErrors([]); return; }
    setFile(f);
    const parsed = parseCsv(await f.text(), ds.spec);
    setRows(parsed.rows);
    setErrors(parsed.errors);
  }

  async function onUpload() {
    setBusy(true);
    setStatus("");
    try {
      await uploadDataset(file, kind, token);
      if (DEMO_MODE) {
        const current = kind === "states" ? states : projects;
        const byKey = new Map(current.map((r) => [r[ds.mergeKey], r]));
        rows.forEach((r) => byKey.set(r[ds.mergeKey], r));
        (kind === "states" ? setStates : setProjects)([...byKey.values()]);
        setStatus(`Demo mode: ${rows.length} rows merged for this session only. Open the Dashboard to see them.`);
      } else {
        await reload(true);
        await loadUploadHistory();
        setStatus(`Uploaded ${rows.length} rows. The dashboard now reads the new data.`);
      }
      reset();
    } catch (e) {
      setStatus(`Upload failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  const canUpload = file && rows.length > 0 && errors.length === 0 && !busy;
  const missing = missingUnits(states);

  return (
    <>
      <Notice synthetic={isSynthetic(states) || isSynthetic(projects)}/>
      <section>
        <h2 className="label">Administration · upload dataset</h2>
        <div className="card">
          <Tabs label="Dataset type" value={kind} onChange={changeKind} items={Object.entries(DATASETS).map(([value, d]) => ({ value, label: d.label }))}/>

          {DEMO_MODE ? (
            <p className="note">Demo mode: no backend is connected, so uploads last only until you refresh. Set <code>API_URL</code> in <code>data.js</code> to publish to the database.</p>
          ) : (
            <label className="field">
              <span className="label">Admin token</span>
              <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste admin token" autoComplete="off"/>
            </label>
          )}

          <label className="field">
            <span className="label">CSV file · {ds.label}</span>
            <input key={inputKey} type="file" accept=".csv,text/csv" onChange={onPick}/>
          </label>

          {errors.length > 0 && (
            <ul className="errors">
              {errors.slice(0, 6).map((er, i) => <li key={i}>{er}</li>)}
              {errors.length > 6 && <li>…and {errors.length - 6} more</li>}
            </ul>
          )}

          {rows.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>
                  {rows.slice(0, 5).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{r[c]}</td>)}</tr>)}
                </tbody>
              </table>
              <p className="note">Preview of the first {Math.min(5, rows.length)} of {rows.length} rows.</p>
            </div>
          )}

          <div className="actions">
            <button className="btn primary" disabled={!canUpload} onClick={onUpload}>{busy ? "Uploading…" : "Upload & publish"}</button>
            <a className="btn" href={ds.sample} download>Download sample CSV</a>
          </div>
          {status && <p className="status" role="status">{status}</p>}
        </div>
      </section>

      <section>
        <h2 className="label">Required columns · {ds.label}</h2>
        <div className="card">
          <p className="note">{cols.join(", ")}.</p>
          <p className="note">
            Checks: percentages 0 to 100, counts are whole numbers ≥ 0, lat/lng inside Nigeria, no duplicate {ds.mergeKey}, every
            state name is one of the 36 states or FCT, and <code>data_status</code> must be filled in so provenance is never lost.
            Rows are matched on <code>{ds.mergeKey}</code>.
          </p>
          <p className="note">
            Coverage: {states.length} of {TOTAL_UNITS} states + FCT{missing.length ? `. Missing: ${missing.join(", ")}` : ""} · {projects.length} project records.
          </p>
        </div>
      </section>
      <section>
        <h2 className="label">Dataset Upload History</h2>

        <div className="card">
          {historyStatus && <p className="note">{historyStatus}</p>}

          {!historyStatus && uploadHistory.length === 0 && (
            <p className="note">No upload history available yet.</p>
          )}

          {uploadHistory.length > 0 && (
            <div className="table-scroll tall">
              <table>
                <thead>
                  <tr>
                    <th>Filename</th>
                    <th>Date uploaded</th>
                    <th>Status</th>
                    <th>Records imported</th>
                    <th>Message</th>
                  </tr>
                </thead>

                <tbody>
                  {uploadHistory.map((item) => (
                    <tr key={item.id}>
                      <td>{item.filename}</td>
                      <td>{new Date(item.uploaded_at).toLocaleString()}</td>
                      <td>{item.status}</td>
                      <td>{item.records_imported}</td>
                      <td>{item.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function App() {
  const [view, setView] = useState("dashboard");
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("nei-theme") || "dark"; } catch (e) { return "dark"; }
  });
  const [states, setStates] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [s, p] = await Promise.all([
        fetchList("states", STATE_SPEC, MOCK_STATES),
        fetchList("projects", PROJECT_SPEC, MOCK_PROJECTS),
      ]);
      setStates(s);
      setProjects(p);
    } catch (e) { setError(e.message || "Could not load data"); }
    finally { setLoading(false); }
  };

  useEffect(() => { reload(); }, []);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("nei-theme", theme); } catch (e) {}
  }, [theme]);

  return (
    <div className="app">
      <header className="header">
        <div className="container header-inner">
          <div>
            <p className="label">Energy access{DEMO_MODE ? " · demo data" : ""}</p>
            <h1 className="title">Nigeria Energy Intelligence</h1>
          </div>
          <div className="header-actions">
            <nav className="nav" aria-label="Main">
              <button className={view === "dashboard" ? "active" : ""} onClick={() => setView("dashboard")}>Dashboard</button>
              <button className={view === "admin" ? "active" : ""} onClick={() => setView("admin")}>Admin</button>
            </nav>
            <button className="icon-btn" aria-label="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? "☀️" : "🌙"}
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        {view === "admin" ? (
          <Admin states={states} projects={projects} setStates={setStates} setProjects={setProjects} reload={reload}/>
        ) : loading ? (
          <p className="note">Loading data…</p>
        ) : error ? (
          <div className="card">
            <p>Could not load data: {error}</p>
            <button className="btn" onClick={() => reload()}>Try again</button>
          </div>
        ) : (
          <Dashboard states={states} projects={projects} theme={theme}/>
        )}
      </main>

      <footer className="footer">
        Nigeria Energy Intelligence{isSynthetic(states) ? " · Demo data — not official statistics" : ""} · Map © OpenStreetMap contributors
      </footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
