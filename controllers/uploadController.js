const crypto = require('crypto');
const multer = require('multer');
const upload = require('../middleware/upload');
const { detectImageType } = upload;
const { supabase, bucket } = require('../utils/supabaseClient');

exports.uploadImage = (req, res) => {
    upload.single('image')(req, res, async (err) => {
        try {
            if (err) {
                if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
                    return res.status(413).json({ success: false, message: 'Image is too large (max 4 MB).' });
                }
                return res.status(400).json({ success: false, message: err.message || 'Upload failed.' });
            }
            if (!req.file) {
                return res.status(400).json({ success: false, message: 'No file uploaded.' });
            }

            const type = detectImageType(req.file.buffer);
            if (!type) {
                return res.status(400).json({
                    success: false,
                    message: 'Unsupported image format. Please use JPG, PNG, WebP or GIF.'
                });
            }

            const fileName = `${req.session.user.id}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${type.ext}`;

            const { error } = await supabase.storage.from(bucket).upload(fileName, req.file.buffer, {
                contentType: type.mime,
                cacheControl: '31536000',
                upsert: false
            });

            if (error) {
                console.error('Supabase upload error:', error.message);
                return res.status(502).json({ success: false, message: 'Image storage is unavailable right now. Please try again later.' });
            }

            const { data } = supabase.storage.from(bucket).getPublicUrl(fileName);
            res.json({ success: true, url: data.publicUrl });
        } catch (e) {
            console.error('Upload error:', e);
            res.status(500).json({ success: false, message: 'Image upload failed.' });
        }
    });
};