const mysql = require('mysql2/promise')
require('dotenv').config()

async function runMigrate() {
    const pool = await mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASS || 'root',
        database: process.env.DB_NAME || 'erpaero',
    })

    try {
        await pool.execute('CREATE DATABASE IF NOT EXISTS erpaero')
        console.log('Database successfully created/found')

        await pool.execute(`
            CREATE TABLE IF NOT EXISTS erpaero.users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id VARCHAR(255) NOT NULL,
            password_hash VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX (user_id)
            )
        `)
        console.log('Table USERS successfully created/found')

        await pool.execute(`
            CREATE TABLE IF NOT EXISTS erpaero.files (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id VARCHAR(255) NOT NULL,
            file_id VARCHAR(255) NOT NULL,
            file_name VARCHAR(255) NOT NULL,
            extension VARCHAR(10),
            mime_type VARCHAR(100),
            size INT,
            path VARCHAR(500) NOT NULL,
            upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            update_date TIMESTAMP,
            UNIQUE KEY (user_id, file_name),
            INDEX (user_id)
            );
        `)
        console.log('Table FILES successfully created/found')

        await pool.execute(`
            CREATE TABLE IF NOT EXISTS erpaero.tokens (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id VARCHAR(255),
            device_id INT DEFAULT 0,
            access_token VARCHAR(500),
            refresh_token VARCHAR(500),
            access_expires_at TIMESTAMP,
            refresh_expires_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX (user_id),
            INDEX (access_expires_at),
            INDEX (refresh_expires_at)
            );
        `)
        console.log('Table TOKENS successfully created/found')

        console.log('Migration successfully completed')
    } catch (error) {
        console.error(`Migration error: ${error}`)
    } finally {
        await pool.end();
    }
}

runMigrate();