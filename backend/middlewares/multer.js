import multer from 'multer';
import path from 'path';

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const allowedExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp']);

// Files are kept in memory and streamed to Cloudinary; nothing is written to the server disk here.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const validType = allowedMimeTypes.has(file.mimetype);
    const validExtension = allowedExtensions.has(path.extname(file.originalname).toLowerCase());
    if (validType && validExtension) return callback(null, true);
    callback(new Error('Only images (JPEG, PNG, WEBP) are allowed!'));
  },
});

export default upload;
