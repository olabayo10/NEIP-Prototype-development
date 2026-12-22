
const XLSX = require("xlsx");
const path = require("path");
const pool = require("./db");

async function importData() {
    const client = await pool.connect();

    try {
        // Read the Excel workbook
        const filePath = path.join(
            __dirname,
            "NEIP_developer_test_dataset.xlsx"
        );

        const workbook = XLSX.readFile(filePath);

        const stateRows = XLSX.utils.sheet_to_json(
            workbook.Sheets["State_Indicators"],
            { defval: null }
        );

        const projectRows = XLSX.utils.sheet_to_json(
            workbook.Sheets["Demo_Project_Records"],
            { defval: null }
        );

        console.log("Starting NEIP data import...");

        await client.query("BEGIN");

        // 1. Import states
        for (const row of stateRows) {
            await client.query(
                `INSERT INTO states
                (state_name, state_code, latitude, longitude, location)
                VALUES ($1, $2, $3, $4,
                    ST_SetSRID(
                        ST_MakePoint(
                            $4::numeric::double precision,
                            $3::numeric::double precision
                        ),
                        4326
                    )
                )   
                ON CONFLICT (state_name)
                DO UPDATE SET
                    state_code = EXCLUDED.state_code,
                    latitude = EXCLUDED.latitude,
                    longitude = EXCLUDED.longitude,
                    location = EXCLUDED.location`,
                [
                    row.state,
                    row.state_code,
                    row.latitude,
                    row.longitude
                ]
            );
        }

        console.log(`${stateRows.length} states imported.`);

        // Get state IDs for project and indicator relationships
        const statesResult = await client.query(
            "SELECT id, state_name FROM states"
        );

        const stateMap = new Map(
            statesResult.rows.map(state => [
                state.state_name,
                state.id
            ])
        );

        // 2. Import energy indicators
        for (const row of stateRows) {
            const stateId = stateMap.get(row.state);

            if (!stateId) {
                throw new Error(`State not found: ${row.state}`);
            }

            await client.query(
                `INSERT INTO energy_indicators (
                    state_id,
                    reporting_year,
                    population_millions,
                    electricity_access_pct,
                    grid_supply_reliability_pct,
                    clean_cooking_access_pct,
                    mini_grid_sites,
                    solar_public_facility_projects,
                    average_tariff_ngn_kwh,
                    data_status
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
                    data_status = EXCLUDED.data_status`,
                [
                    stateId,
                    row.reporting_year,
                    row.population_millions_synthetic,
                    row.electricity_access_pct_synthetic,
                    row.grid_supply_reliability_pct_synthetic,
                    row.clean_cooking_access_pct_synthetic,
                    row.mini_grid_sites_synthetic,
                    row.solar_public_facility_projects_synthetic,
                    row.illustrative_average_tariff_ngn_kwh,
                    row.data_status
                ]
            );
        }

        console.log(`${stateRows.length} energy indicator records imported.`);

        // 3. Import energy projects
        for (const row of projectRows) {
            const stateId = stateMap.get(row.state);

            if (!stateId) {
                throw new Error(`Project state not found: ${row.state}`);
            }

            
            await client.query(
                `INSERT INTO energy_projects (
                    project_id,
                    project_name,
                    state_id,
                    project_type,
                    status,
                    capacity_kw,
                    beneficiaries_estimate,
                    latitude,
                    longitude,
                    location,
                    commissioning_year,
                    data_status
                )
                VALUES (
                    $1, $2, $3, $4, $5, $6, $7, $8, $9,
                    ST_SetSRID(
                        ST_MakePoint(
                            $9::numeric::double precision,
                            $8::numeric::double precision
                        ),
                        4326
                    ),
                    $10, $11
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
                    data_status = EXCLUDED.data_status`,
                [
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
                ]
            );

        }

        console.log(`${projectRows.length} energy projects imported.`);

        // 4. Record the successful dataset import
        await client.query(
            `INSERT INTO dataset_uploads
            (filename, status, records_imported, message)
            VALUES ($1, $2, $3, $4)`,
            [
                "NEIP_developer_test_dataset.xlsx",
                "Success",
                stateRows.length + projectRows.length,
                "States, indicators and projects imported successfully."
            ]
        );

        await client.query("COMMIT");

        console.log("NEIP dataset imported successfully!");

    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Import failed:", error);

    } finally {
        client.release();
        await pool.end();
    }
}

importData();
