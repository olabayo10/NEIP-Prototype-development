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
