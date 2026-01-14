const {generateTokens} = require("../utils/jwt");

const jwt = require("jsonwebtoken");
require("dotenv").config();
const pool = require("../db/db");

const JWT_SECRET = process.env.JWT_SECRET;

async function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ message: 'Token missing' });
    }

    jwt.verify(token, JWT_SECRET, async (err, decoded) => {
        if (err?.name === 'TokenExpiredError') {
            console.log('Token expired -> refresh...');
            await handleRefresh(req, res, next, token);
        }

        const currentDecoded = req.user || decoded;

        if (!currentDecoded?.userId) return res.status(401).json({ message: 'Invalid token' });

        try {
            const [rows] = await pool.execute(
                `SELECT id FROM tokens
                 WHERE user_id = ? AND device_id = ? AND access_token = ?
                 AND access_expires_at > NOW()
                `,
                [currentDecoded.userId, currentDecoded.deviceId || null, req.headers.authorization?.split(' ')[1] || token]
            )

            if (rows.length === 0) {
                await handleRefresh(req, res, next, token);
            }

            req.user = decoded;
            next();
        } catch (error) {
            console.error('DB check failed:', error);
            return res.status(500).json({ error: 'Database error' });
        }
    })
}

async function handleRefresh(req, res, next, oldToken) {
    try {
        const parts = oldToken.split('.')
        const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
        const userId = payload.userId;

        const [tokens] = await pool.execute(
            `
                SELECT refresh_token FROM tokens
                WHERE user_id = ? AND device_id = ? AND refresh_expires_at > NOW()
            `,
            [payload.userId, payload.deviceId]
        )

        if (tokens.length === 0) {
            return res.status(403).json({ message: 'No valid refresh token' });
        }

        const newTokens = generateTokens({ userId: payload.userId, deviceId: payload.deviceId });

        await pool.execute(
            `
                    UPDATE tokens
                    SET access_token = ?, refresh_token = ?,
                        access_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE), 
                        refresh_expires_at = DATE_ADD(NOW(), INTERVAL 7 DAY)
                    WHERE user_id = ? AND device_id = ?
                `,
            [newTokens.accessToken, newTokens.refreshToken, userId, payload.deviceId]
        )

        req.headers.authorization = `Bearer ${newTokens.accessToken}`;
        req.user = { userId: userId };

        res.set('X-New-Access-Token', newTokens.accessToken);
        res.set('X-New-Refresh-Token', true);

        console.log('Token auto-refreshed')
    } catch (error) {
        console.error('Auto-refresh error:', error);
        res.status(403).json({message: 'Session expired'})
    }
}

module.exports = authenticateToken;