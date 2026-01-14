const Router = require('express');
const router = Router();
const pool = require('../db/db');
const {verifyPassword, hashPassword} = require("../utils/hashed-password");
const authenticateToken = require("../middleware/auth.middleware");
const {getInfoFromJWT, generateTokens} = require("../utils/jwt");

router.post('/auth/signin', async (req, res) => {
    try {
        const {userId, password} = req.body;

        if (!userId || !password) {
            return res.status(400).json({error: 'ID or password is required'});
        }

        const [users] = await pool.execute(
            'SELECT user_id, password_hash FROM users WHERE user_id = ?',
            [userId]
        )

        if (users.length === 0) {
            return res.status(401).json({error: 'incorrect id or password'});
        }

        const user = users[0];

        const isValidPassword = await verifyPassword(password, user.password_hash);
        if (!isValidPassword) {
            return res.status(401).json({error: 'incorrect password'});
        }

        const [result] = await pool.execute(
            `SELECT COALESCE(MAX(device_id), 0) + 1 as next_device FROM tokens WHERE user_id = ?`,
            [userId]
        )

        const deviceId = result[0].next_device;

        const tokens = generateTokens({
            userId: userId,
            deviceId: deviceId
        });

        await pool.execute(
            `INSERT INTO tokens (user_id, device_id, access_token, refresh_token, access_expires_at, refresh_expires_at)
            VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE), DATE_ADD(NOW(), INTERVAL 7 DAY))
        `,
            [userId, deviceId, tokens.accessToken, tokens.refreshToken]
        );

        res.json({
            success: true,
            accessToken: tokens.accessToken,
            device: `Device ${deviceId}`,
        })
    } catch (error) {
        console.error('Signin error:', error);
        res.status(500).json({error: 'INTERNAL SERVER ERROR'});
    }
})

router.post('/auth/signup', async (req, res) => {
    try {
        const {userId, password} = req.body;

        if (!userId || !password) {
            return res.status(400).json({error: 'ID or password is required'});
        }

        const passwordHash = await hashPassword(password);

        const [users] = await pool.execute(
            'SELECT id FROM users WHERE user_id = ?',
            [userId]
        )

        if (users.length !== 0) {
            return res.status(401).json({error: 'user with id already exist'});
        }

        await pool.execute(
        'INSERT INTO users (user_id, password_hash) VALUES (?, ?)',
            [userId, passwordHash]
        )

        const tokens = generateTokens({
            userId: userId
        });

        await pool.execute(
            `INSERT INTO tokens (user_id, access_token, refresh_token, access_expires_at, refresh_expires_at)
            VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE), DATE_ADD(NOW(), INTERVAL 7 DAY))
        `,
            [userId, tokens.accessToken, tokens.refreshToken]
        );

        res.json({
            success: true,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
        })
    } catch (error) {
        console.error('Signup error:', error)
        res.status(500).json({error: 'INTERNAL SERVER ERROR'});
    }
})

router.post('/auth/new_token', async (req, res) => {
    try {
        const { userId, refreshToken } = req.body;

        if (!refreshToken) {
            return res.status(400).json({error: 'Refresh token is required'});
        }

        const [tokens] = await pool.execute(
            `
                SELECT id FROM tokens
                WHERE user_id = ? AND refresh_token = ?
                AND refresh_expires_at > NOW()
            `,
            [userId, refreshToken]
        );

        if (tokens.length === 0) {
            return res.status(403).json({error: 'Invalid refresh token'});
        }

        const deviceId = getDevice(tokens.accessToken);

        const newTokens = generateTokens({
            userId: userId,
            deviceId: deviceId
        });

        await pool.execute(
            `
                UPDATE tokens
                SET access_token = ?, refresh_token = ?,
                access_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE),
                refresh_expires_at = DATE_ADD(NOW(), INTERVAL 7 DAY)
                WHERE user_id = ?
            `,
            [newTokens.accessToken, newTokens.refreshToken, userId]
        )

        res.json({
            success: true,
            accessToken: newTokens.accessToken,
            refreshToken: newTokens.refreshToken
        })
    } catch (error) {
        console.error('Refresh error:', error)
        res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

router.post('/logout', authenticateToken, async (req, res) => {
    try {
        const payload = getInfoFromJWT(req)

        await pool.execute(
            `
                DELETE FROM tokens WHERE user_id = ? AND device_id = ?
            `,
            [payload.userId, payload.deviceId]
        )

        res.json({
            success: true,
            message: 'Logged out successfully'
        })
    } catch (error) {
        console.error('Logout error:', error)
        return res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

router.get('/info', authenticateToken, async (req, res) => {
    try {
        const payload = getInfoFromJWT(req)

        res.status(200).json({
            success: true,
            userId: payload.userId
        })
    } catch (error) {
        console.error('Get info error:', error)
        return res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

module.exports = router;