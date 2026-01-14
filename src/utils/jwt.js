const jwt = require("jsonwebtoken");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET;



const generateTokens = (payload) => {
    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '10m'});
    const refreshToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
    return { accessToken, refreshToken };
}

function getInfoFromJWT(req) {
    const token = req.headers.authorization.split('.')
    return JSON.parse(Buffer.from(token[1], 'base64').toString());
}

module.exports = { generateTokens, getInfoFromJWT };
