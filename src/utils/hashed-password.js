const bcrypt = require("bcryptjs");
require('dotenv').config();

const saltRounds = parseInt(process.env.SALT_ROUNDS);

async function hashPassword(password) {
    return bcrypt.hash(password, saltRounds);
}

async function verifyPassword(password, hash) {
    return bcrypt.compare(password, hash);
}

module.exports = { hashPassword, verifyPassword };