const express = require("express");
const cors = require("cors");
const multer = require("multer");
const XLSX = require("xlsx");

require("dotenv").config();

const app = express();
// Admin authentication middleware
function requireAdminToken(req, res, next) {
    const expectedToken = process.env.ADMIN_TOKEN;
    const authHeader = req.headers.authorization;

    const providedToken = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7)
        : "";

    if (!expectedToken) {
        return res.status(500).json({
            error: "Admin token is not configured."
        });
    }

    if (!providedToken || providedToken !== expectedToken) {
        return res.status(401).json({
            error: "Unauthorized. Invalid admin token."
        });
    }

    next();
}
const PORT = 5000;

// Middleware
app.use(cors());
app.use(express.json());

// File upload configuration
const storage = multer.memoryStorage();


const upload = multer({
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedExtensions = [".xlsx", ".csv"];

        const extension = file.originalname
            .toLowerCase()
            .substring(file.originalname.lastIndexOf("."));

        if (allowedExtensions.includes(extension)) {
            cb(null, true);
        } else {
            cb(new Error("Only Excel (.xlsx) and CSV (.csv) files are allowed."));
        }
    }
});


// Test route
app.get("/", (req, res) => {
    res.send("NEIP Energy Intelligence Platform API is running!");
});



const pool = require("./db");

app.get("/api/db-test", async (req, res) => {
    try {
        const result = await pool.query("SELECT NOW()");
        res.json({
            message: "PostgreSQL connected successfully!",
            time: result.rows[0].now
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Database connection failed."
        });
    }
});


// Get all states and their energy indicators
app.get("/api/states", async (req, res) => {
    console.log("GET /api/states route was called");
    try {
        const result = await pool.query(`
            SELECT
                states.id,
                states.state_name,
                states.state_code,
                states.latitude,
                states.longitude,
                energy_indicators.reporting_year,
                energy_indicators.population_millions,
                energy_indicators.electricity_access_pct,
                energy_indicators.grid_supply_reliability_pct,
                energy_indicators.clean_cooking_access_pct,
                energy_indicators.mini_grid_sites,
                energy_indicators.solar_public_facility_projects,
                energy_indicators.average_tariff_ngn_kwh,
                energy_indicators.data_status
            FROM states
            LEFT JOIN energy_indicators
            ON states.id = energy_indicators.state_id
            ORDER BY states.state_name ASC
        `);

        console.log("First state from database:", result.rows[0]);

        res.json(result.rows);

    } catch (error) {
        console.error("Error fetching states:", error);

        res.status(500).json({
            message: "Unable to retrieve state data."
        });
    }
});



// Get all energy projects
app.get("/api/projects", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                energy_projects.project_id,
                energy_projects.project_name,
                states.state_name,
                energy_projects.project_type,
                energy_projects.status,
                energy_projects.capacity_kw,
                energy_projects.beneficiaries_estimate,
                energy_projects.latitude,
                energy_projects.longitude,
                energy_projects.commissioning_year,
                energy_projects.data_status
            FROM energy_projects
            LEFT JOIN states
            ON energy_projects.state_id = states.id
            ORDER BY energy_projects.project_name ASC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error("Error fetching projects:", error);

        res.status(500).json({
            message: "Unable to retrieve energy projects."
        });
    }
});



// Get an individual state and its energy indicators
app.get("/api/states/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(`
            SELECT
                states.id,
                states.state_name,
                states.state_code,
                states.latitude,
                states.longitude,
                energy_indicators.reporting_year,
                energy_indicators.population_millions,
                energy_indicators.electricity_access_pct,
                energy_indicators.grid_supply_reliability_pct,
                energy_indicators.clean_cooking_access_pct,
                energy_indicators.mini_grid_sites,
                energy_indicators.solar_public_facility_projects,
                energy_indicators.average_tariff_ngn_kwh,
                energy_indicators.data_status
            FROM states
            LEFT JOIN energy_indicators
            ON states.id = energy_indicators.state_id
            WHERE states.id = $1
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "State not found."
            });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error("Error fetching state:", error);

        res.status(500).json({
            message: "Unable to retrieve state details."
        });
    }
});


// Admin: Upload Excel dataset
// Admin: Upload Excel dataset to PostgreSQL

app.post("/api/admin/upload", requireAdminToken, upload.single("file"), async (req, res) => {
    let client;

    try {
        if (!req.file) {
            return res.status(400).json({
                message: "Please upload an Excel or CSV file."
            });
        }

        client = await pool.connect();

        const filename = req.file.originalname.toLowerCase();
        const isCSV = filename.endsWith(".csv");

        let stateRows = [];
        let projectRows = [];

        const workbook = XLSX.read(req.file.buffer, {
            type: "buffer"
        });

        if (isCSV) {
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(sheet, {
                defval: null
            });

            const dataset = req.body.dataset;

            if (dataset === "states") {
                stateRows = rows;
            } else if (dataset === "projects") {
                projectRows = rows;
            } else {
                return res.status(400).json({
                    message: "Specify dataset as states or projects."
                });
            }
        } else {
            const stateSheet = workbook.Sheets["State_Indicators"];
            const projectSheet = workbook.Sheets["Demo_Project_Records"];

            if (!stateSheet || !projectSheet) {
                return res.status(400).json({
                    message: "Required Excel sheets are missing."
                });
            }

            stateRows = XLSX.utils.sheet_to_json(stateSheet, {
                defval: null
            });

            projectRows = XLSX.utils.sheet_to_json(projectSheet, {
                defval: null
            });
        }

        if (stateRows.length === 0 && projectRows.length === 0) {
            return res.status(400).json({
                message: "The uploaded file contains no records."
            });
        }

        await client.query("BEGIN");
        
        // Import states and indicators
        for (const row of stateRows) {
            const stateName = row.state_name || row.state;
            const population = row.population_millions ?? row.population_millions_synthetic;
            const electricityAccess = row.electricity_access_pct ?? row.electricity_access_pct_synthetic;
            const gridReliability = row.grid_supply_reliability_pct ?? row.grid_supply_reliability_pct_synthetic;
            const cleanCooking = row.clean_cooking_access_pct ?? row.clean_cooking_access_pct_synthetic;
            const miniGridSites = row.mini_grid_sites ?? row.mini_grid_sites_synthetic;
            const solarProjects = row.solar_public_facility_projects ?? row.solar_public_facility_projects_synthetic;
            const averageTariff = row.average_tariff_ngn_kwh ?? row.illustrative_average_tariff_ngn_kwh;

            await client.query(`
                INSERT INTO states (
                    state_name, state_code, latitude, longitude, location
                )
                VALUES (
                    $1, $2, $3, $4,
                    ST_SetSRID(
                        ST_MakePoint(
                            ($4::numeric)::double precision,
                            ($3::numeric)::double precision
                        ),
                        4326
                    )
                )
                ON CONFLICT (state_name)
                DO UPDATE SET
                    state_code = EXCLUDED.state_code,
                    latitude = EXCLUDED.latitude,
                    longitude = EXCLUDED.longitude,
                    location = EXCLUDED.location
            `, [
                stateName,
                row.state_code,
                row.latitude,
                row.longitude
            ]);

            const stateResult = await client.query(
                "SELECT id FROM states WHERE state_name = $1",
                [stateName]
            );

            const stateId = stateResult.rows[0].id;

            await client.query(`
                INSERT INTO energy_indicators (
                    state_id, reporting_year, population_millions,
                    electricity_access_pct, grid_supply_reliability_pct,
                    clean_cooking_access_pct, mini_grid_sites,
                    solar_public_facility_projects,
                    average_tariff_ngn_kwh, data_status
                )
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
                ON CONFLICT (state_id, reporting_year)
                DO UPDATE SET
                    population_millions = EXCLUDED.population_millions,
                    electricity_access_pct = EXCLUDED.electricity_access_pct,
                    grid_supply_reliability_pct = EXCLUDED.grid_supply_reliability_pct,
                    clean_cooking_access_pct = EXCLUDED.clean_cooking_access_pct,
                    mini_grid_sites = EXCLUDED.mini_grid_sites,
                    solar_public_facility_projects = EXCLUDED.solar_public_facility_projects,
                    average_tariff_ngn_kwh = EXCLUDED.average_tariff_ngn_kwh,
                    data_status = EXCLUDED.data_status
            `, [
                stateId,
                row.reporting_year,
                population,
                electricityAccess,
                gridReliability,
                cleanCooking,
                miniGridSites,
                solarProjects,
                averageTariff,
                row.data_status
            ]);
        }


        // Import projects
        for (const row of projectRows) {
            const stateName = row.state_name || row.state;
            const stateResult = await client.query(
                "SELECT id FROM states WHERE state_name = $1",
                [stateName]
            );

            if (stateResult.rows.length === 0) {
                throw new Error(`State not found: ${stateName}`);
            }

            const stateId = stateResult.rows[0].id;

            await client.query(`
                INSERT INTO energy_projects (
                    project_id, project_name, state_id, project_type,
                    status, capacity_kw, beneficiaries_estimate,
                    latitude, longitude, location,
                    commissioning_year, data_status
                )
                VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9,
                    ST_SetSRID(
                        ST_MakePoint(
                            ($9::numeric)::double precision,
                            ($8::numeric)::double precision
                        ),
                        4326
                    ),
                    $10,$11
                )
                ON CONFLICT (project_id)
                DO UPDATE SET
                    project_name = EXCLUDED.project_name,
                    state_id = EXCLUDED.state_id,
                    project_type = EXCLUDED.project_type,
                    status = EXCLUDED.status,
                    capacity_kw = EXCLUDED.capacity_kw,
                    beneficiaries_estimate = EXCLUDED.beneficiaries_estimate,
                    latitude = EXCLUDED.latitude,
                    longitude = EXCLUDED.longitude,
                    location = EXCLUDED.location,
                    commissioning_year = EXCLUDED.commissioning_year,
                    data_status = EXCLUDED.data_status
            `, [
                row.project_id,
                row.project_name,
                stateId,
                row.project_type,
                row.status,
                row.capacity_kw,
                row.beneficiaries_estimate,
                row.latitude,
                row.longitude,
                row.commissioning_year,
                row.data_status
            ]);
        }

        const totalRecords = stateRows.length + stateRows.length + projectRows.length;

        await client.query(`
            INSERT INTO dataset_uploads (
                filename, status, records_imported, message
            )
            VALUES ($1, $2, $3, $4)
        `, [
            req.file.originalname,
            "Success",
            totalRecords,
            "Dataset imported successfully."
        ]);

        await client.query("COMMIT");

        res.json({
            message: "Dataset successfully imported into PostgreSQL.",
            states_imported: stateRows.length,
            indicators_imported: stateRows.length,
            projects_imported: projectRows.length,
            total_records: totalRecords
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK");
        }

        console.error("Dataset upload error:", error);

        res.status(500).json({
            message: "Dataset import failed.",
            error: error.message
        });

    } finally {
        if (client) {
            client.release();
        }
    }
});

// Get dataset upload history
app.get("/api/admin/uploads", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                id,
                filename,
                uploaded_at,
                status,
                records_imported,
                message
            FROM dataset_uploads
            ORDER BY uploaded_at DESC
        `);

        res.json(result.rows);
    } catch (error) {
        console.error("Upload history error:", error);
        res.status(500).json({
            error: "Failed to retrieve upload history"
        });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`NEIP server running on port ${PORT}`);
});

