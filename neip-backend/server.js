
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
const PORT = 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Test route
app.get("/", (req, res) => {
    res.send("NEIP Energy Intelligence Platform API is running!");
});

// Start server
app.listen(PORT, () => {
    console.log(`NEIP server running on port ${PORT}`);
});
