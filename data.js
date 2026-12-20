const CONFIG = { API_URL: "" };

const NIGERIA_BOUNDS = [[4.2, 2.6], [13.9, 14.7]];

const INDICATORS = [
  { key: "electricity_access_pct_synthetic", label: "Electricity access", unit: "%", max: 100},
  { key: "grid_supply_reliability_pct_synthetic", label: "Grid reliability", unit: "%", max: 100},
  { key: "clean_cooking_access_pct_synthetic", label: "Clean cooking", unit: "%", max: 100},
  { key: "mini_grid_sites_synthetic", label: "Mini-grid sites", unit: "", max: null},
  { key: "solar_public_facility_projects_synthetic", label: "Solar public facilities", unit: "", max: null},
  { key: "illustrative_average_tariff_ngn_kwh", label: "Average tariff", unit: "NGN/kWh", max: null, invert: true},
  { key: "population_millions_synthetic", label: "Population", unit: "M", max: null},
];

const PROJECT_STATUSES = ["Operational", "Under construction", "Planned", "Needs verification"];
const PROJECT_TYPES = ["Solar mini-grid", "Public facility solar", "Grid extension", "Clean cooking pilot"];
const STATUS_COLORS = {
  "Operational": "#34c3a0",
  "Under construction": "#f2b95a",
  "Planned": "#6aa7ff",
  "Needs verification": "#ef7b6b",
};

const UNIT_NAMES = ["Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara", "FCT"]; // 36 states + FCT

const NG_LAT = { min: NIGERIA_BOUNDS[0][0], max: NIGERIA_BOUNDS[1][0]};
const NG_LNG = { min: NIGERIA_BOUNDS[0][1], max: NIGERIA_BOUNDS[1][1]};
const PCT = { type: "num", min: 0, max: 100};
const COUNT = { type: "int", min: 0};
const STATE_SPEC = [
  { key: "state", type: "text", oneOf: UNIT_NAMES, unique: true},
  { key: "state_code", type: "text", unique: true},
  { key: "latitude", type: "num", ...NG_LAT},
  { key: "longitude", type: "num", ...NG_LNG},
  { key: "population_millions_synthetic", type: "num", min: 0},
  { key: "electricity_access_pct_synthetic", ...PCT},
  { key: "grid_supply_reliability_pct_synthetic", ...PCT},
  { key: "clean_cooking_access_pct_synthetic", ...PCT},
  { key: "mini_grid_sites_synthetic", ...COUNT},
  { key: "solar_public_facility_projects_synthetic", ...COUNT},
  { key: "illustrative_average_tariff_ngn_kwh", type: "num", min: 0},
  { key: "reporting_year", type: "int", min: 1990, max: 2100},
  { key: "data_status", type: "text"},
];
const PROJECT_SPEC = [
  { key: "project_id", type: "text", unique: true},
  { key: "project_name", type: "text"},
  { key: "state", type: "text", oneOf: UNIT_NAMES},
  { key: "project_type", type: "text", oneOf: PROJECT_TYPES},
  { key: "status", type: "text", oneOf: PROJECT_STATUSES},
  { key: "capacity_kw", type: "num", min: 0},
  { key: "beneficiaries_estimate", ...COUNT},
  { key: "latitude", type: "num", ...NG_LAT},
  { key: "longitude", type: "num", ...NG_LNG},
  { key: "commissioning_year", type: "int", min: 1990, max: 2100},
  { key: "data_status", type: "text"},
];
