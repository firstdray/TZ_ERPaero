// import express from "express";
const express = require('express');
const app = express()
const port = process.env.PORT || 3000;
const fileUpload = require('express-fileupload');

const cors = require("cors");

const authRoutes = require("./routes/auth");
const fileRoutes = require("./routes/file");

// Middleware
app.use(cors({origin: '*' }))
app.use(express.json());
app.use(fileUpload({
    limits: { fileSize: 10 * 1024 * 1024},
    abortOnLimit: true,
    preserveExtension: true
}))

// Public routes
app.use(authRoutes)
app.use(fileRoutes)

// Protected routes (JWT)

app.listen(port, () => console.log(`Listening on port ${port}`));
