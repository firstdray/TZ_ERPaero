const Router = require('express');
const router = new Router();
const pool = require('../db/db')
const path = require('path');
const fs = require("node:fs");
const authenticateToken = require("../middleware/auth.middleware");
const {getInfoFromJWT} = require("../utils/jwt");
const uuid = require("uuid");

const uploadDir = path.join(process.cwd(), 'uploads')
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

router.post('/file/upload', authenticateToken, async (req, res) => {
    try {
        if (!req.files?.file) {
            return res.status(400).json({error: 'file is required'});
        }

        const file = req.files.file;

        const payload = getInfoFromJWT(req)

        const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'text/plain'];

        if (!allowedTypes.includes(file.mimetype)) {
            return res.status(400).json({error: `type ${file.mimetype} is not allowed`});
        }

        const fileId = uuid.v4();
        const fileName = file.name;
        const extension = path.extname(file.name);
        const mimetype = file.mimetype;
        const size = file.size;
        const filePath = path.join(uploadDir, fileName);

        await file.mv(filePath);

        await pool.execute(
            `
                INSERT IGNORE INTO files (user_id, file_id, file_name, extension, mime_type, size, path) 
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `,
            [payload.userId, fileId, fileName, extension, mimetype, size, filePath]
        )

        return res.status(200).json({
            success: true,
            fileId: fileId,
            message: `Successfully uploaded ${fileName} file with id ${fileId}`,
        })
    } catch (error) {
        console.error('Upload error:', error)
        return res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

router.put('/file/update/:id', authenticateToken, async (req, res) => {
    try {
        if (!req.files?.file) return res.status(400).json({error: 'file is required'});

        const file = req.files.file;

        const payload = getInfoFromJWT(req);
        const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'text/plain'];

        if (!allowedTypes.includes(file.mimetype)) {
            return res.status(400).json({error: `type ${file.mimetype} is not allowed`});
        }

        const [oldFile] = await pool.execute(
            `SELECT * FROM files WHERE file_id = ? AND user_id = ?`,
            [req.params.id, payload.userId]
        )

        if (!oldFile[0]) return res.status(400).json({error: 'file not found'});

        const oldPath = oldFile[0].path;
        if (fs.existsSync(oldPath)) {
            fs.unlinkSync(oldPath);
        }

        const newFileName = file.name;
        const newFilePath = path.join(uploadDir, newFileName)
        await file.mv(newFilePath);

        await pool.execute(
            `
                UPDATE files SET
                    file_name = ?, extension = ?, mime_type = ?, size = ?, path = ?,
                    update_date = NOW()
                WHERE file_id = ? AND user_id = ?
            `,
            [
                newFileName,
                path.extname(newFileName),
                file.mimetype,
                file.size,
                newFilePath,
                req.params.id,
                payload.userId
            ]
        );

        res.status(201).json({
            success: true,
            fileId: req.params.id,
            message: `Successfully uploaded ${newFileName}`,
        })
    } catch (error) {
        console.error('Update error:', error);
        res.status(500).json({error: 'INTERNAL SERVER ERROR'});
    }
})

router.get('/file/list', authenticateToken, async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const listSize = parseInt(req.query.limit) || 10;
        const offset = (page - 1) * listSize;

        const payload = getInfoFromJWT(req)

        const [files] = await pool.execute(
            `
                SELECT * FROM files 
                WHERE user_id = ?
                ORDER BY upload_date DESC
                LIMIT ${listSize} OFFSET ${offset}
            `,
            [payload.userId]
        )

        const [[{ total }]] = await pool.execute(
            `SELECT COUNT(*) as total FROM files WHERE user_id = ?`,
            [payload.userId]
        )

        res.status(200).json({
            success: true,
            data: files,
            pagination: {
                page,
                list_size: listSize,
                total_pages: Math.ceil(total / listSize),
                total_items: total,
                has_next: page < Math.ceil(total / listSize),
                has_prev: page > 1
            }
        })
    } catch (error) {
        console.error('Get list error:', error)
        return res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

router.get('/file/:id', authenticateToken, async (req, res) => {
    try {
        const payload = getInfoFromJWT(req)

        const [files] = await pool.execute(
            `SELECT * FROM files WHERE user_id = ? AND file_id = ?`,
            [payload.userId, req.params.id]
        )

         if (files.length === 0) return res.status(404).json({message: 'File with id not found'})

        const {id, ...file} = files[0];

        res.status(200).json({
            success: true,
            data: {
                ...file,
                humanSize: formatFileSize(file.size)
            },
        })
    } catch (error) {
        console.error('Get file error:', error)
        return res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

router.get('/file/download/:id', authenticateToken, async (req, res) => {
    try {
        const payload = getInfoFromJWT(req);

        const [files] = await pool.execute(
            `SELECT * FROM files WHERE user_id = ? AND file_id = ?`,
            [payload.userId, req.params.id]
        )

        if (files.length === 0) return res.status(404).json({message: 'File with id not found'})

        const {id, ...file} = files[0];

        if (!fs.existsSync(file.path)) return res.status(404).json({message: 'Physical file not found on server'})

        res.download(file.path, file.name)
    } catch (error) {
        console.error('File download error:', error);
        return res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

router.delete('/file/delete/:id', authenticateToken, async (req, res) => {
    try {
        const payload = getInfoFromJWT(req)

        const [files] = await pool.execute(
            `
              SELECT file_id FROM files WHERE user_id = ? AND file_id = ?
            `,
            [payload.userId, req.params.id]
        )

        if (files.length === 0) return res.status(404).json({message: 'File with id not found'})

        const [fileInfo] = await pool.execute(
            `SELECT path FROM files WHERE file_id = ?`,
            [req.params.id]
        )

        await pool.execute(
            `DELETE FROM files WHERE user_id = ? AND file_id = ?`,
            [payload.userId, req.params.id]
        )

        if (fileInfo[0]?.path) {
            fs.unlinkSync(fileInfo[0].path)
        }

        return res.status(200).json({
            success: true,
            message: 'Successfully deleted file'
        })
    } catch (error) {
        console.error('Delete file error:', error)
        return res.status(500).json({error: 'INTERNAL SERVER ERROR'})
    }
})

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

module.exports = router;