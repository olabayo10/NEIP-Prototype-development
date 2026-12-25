# Nigeria Energy Intelligence Platform (NEIP)

## Project Overview

The Nigeria Energy Intelligence Platform (NEIP) is a web-based energy data visualization platform designed to provide insights into electricity access and energy infrastructure across Nigeria's 36 states and the Federal Capital Territory (FCT).

The platform provides an interactive dashboard for exploring energy indicators, comparing states, viewing project records, and managing dataset uploads.

Important: The current dataset contains synthetic and fictional demonstration records for software development and testing. It does not represent official Nigerian energy statistics.

## Live Demo

Explore the deployed NEIP dashboard:

https://neip-energy-dashboard.vercel.app/


## Key Features

### Public Dashboard
- Overview of electricity access indicators.
- Interactive map displaying Nigerian states.
- State selection and individual energy indicator details.
- State rankings based on selected indicators.
- Comparison of energy indicators between states.
- Searchable table containing all state records.
- CSV export of state data.

### Energy Project Records
- View energy project records across states.
- Filter projects by state, project type, and project status.
- Display project locations on the interactive map.
- View project capacity and estimated beneficiaries.

### Admin Interface
- Dataset upload through Excel and CSV files.
- Admin token authentication for protected uploads.
- Dataset upload history.
- Database updates following successful uploads.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| Geospatial Support | PostGIS |
| Interactive Maps | Leaflet |
| Map Data | OpenStreetMap |
| Data Processing | SheetJS (XLSX) |
| File Uploads | Multer |
| API Communication | REST API |
| Hosting | Vercel and Render |
| Version Control | Git and GitHub |

## Project Structure

```text
neip-energy-prj/
│
├── neip-backend/
│   ├── server.js
│   ├── db.js
│   ├── importData.js
│   ├── package.json
│   └── NEIP_developer_test_dataset.xlsx
│
├── .gitignore
├── app.js
├── data.js
├── index.html
├── README.md
├── sample-project.csv
├── sample-state-indicators.csv
└── style.css
```

## Database Design

The application uses PostgreSQL with the PostGIS extension for storing and managing energy-related data.

The database includes the following tables:

- states: Stores Nigerian state names, codes, coordinates, and geographic locations.
- energy_indicators:Stores electricity access, grid reliability, clean cooking access, and other energy indicators.
- energy_projects: Stores energy project information, including capacity, beneficiaries, status, and geographic locations.
- dataset_uploads: Maintains records of dataset uploads.

Geospatial information is stored using PostGIS geometry with the WGS 84 coordinate reference system (SRID 4326).

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/db-test` | Tests database connectivity |
| GET | `/api/states` | Retrieves state indicators |
| GET | `/api/projects` | Retrieves energy project records |
| GET | `/api/states/:id` | Retrieves an individual state |
| POST | `/api/admin/upload` | Uploads a dataset (admin token required) |
| GET | `/api/admin/uploads` | Retrieves dataset upload history |

## Installation and Setup

### Prerequisites

Installed the following:

- Node.js and npm
- PostgreSQL
- PostGIS extension
- Visual Studio Code

### 1. Clone the repository

```bash
git clone https://github.com/olabayo10/NEIP-Prototype-development.git
cd NEIP-Prototype-development
```

### 2. Set up the database

1. Create a PostgreSQL database named `neip_database`.
2. Enable the PostGIS extension:

```sql
CREATE EXTENSION postgis;
```

3. Create the required database tables using the SQL schema provided with the project.

### 3. Configure the backend

Navigate into the backend directory:

```bash
cd neip-backend
```

Install dependencies:

```bash
npm install
```

Create a `.env` file inside `neip-backend`:

```env
DB_USER=your_database_user
DB_HOST=your_database_host
DB_NAME=your_database_name
DB_PASSWORD=your_database_password
DB_PORT=5432
DB_SSL=true
PORT=5000
ADMIN_TOKEN=your_admin_token
```





### 4. Start the backend

```bash
npm run dev
```

The backend runs at:

`http://localhost:5000`

### 5. Start the frontend

Open the project folder in Visual Studio Code.

Use the Live Server extension to open `Index.html` in your browser.

The frontend communicates with the backend API at:

`http://localhost:5000/api`

## Dataset Information and Limitations

The demonstration dataset contains:

- 37 state records, including the FCT.
- 37 energy indicator records.
- 60 fictional energy project records.

All indicator and project values are synthetic and intended for software testing and demonstration.

The geographic coordinates represent approximate state reference points and should not be interpreted as official state boundaries.

The current prototype demonstrates the platform's data management, visualization, and geospatial capabilities. Official datasets and verified geographic boundaries would be required for operational policy analysis.

## Project Repository

GitHub: https://github.com/olabayo10/NEIP-Prototype-development

## Disclaimer

NEIP is a prototype developed for demonstration and evaluation purposes. All currently supplied energy indicator and project records are synthetic and do not constitute official government data or verified energy statistics.
