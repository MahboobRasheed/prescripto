import { v2 as cloudinary } from 'cloudinary';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config/env.js';

export const uploadsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../uploads');
const FOLDER = 'prescripto';

if (config.cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

const extensionFor = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const uploadToCloudinary = (buffer) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: FOLDER,
        resource_type: 'image',
        // Never store huge originals: cap the longest side at 1000px
        transformation: [{ width: 1000, height: 1000, crop: 'limit' }],
      },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    stream.end(buffer);
  });

/**
 * Saves an uploaded image (multer memory file) and returns the URL to store in the database.
 * Cloudinary delivery URLs get f_auto,q_auto so browsers receive WebP/AVIF at the right quality.
 */
export const saveImage = async (file) => {
  if (!file?.buffer) throw new Error('No image data received');

  if (config.cloudinaryConfigured) {
    const result = await uploadToCloudinary(file.buffer);
    return result.secure_url.replace('/upload/', '/upload/f_auto,q_auto/');
  }

  // Development fallback: local disk
  await fs.mkdir(uploadsDirectory, { recursive: true });
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${extensionFor[file.mimetype] || '.jpg'}`;
  await fs.writeFile(path.join(uploadsDirectory, filename), file.buffer);
  return `/uploads/${filename}`;
};

/** Best-effort cleanup of a previously stored image. Never throws. */
export const removeImage = async (url) => {
  if (!url || typeof url !== 'string') return;
  try {
    const cloudinaryMatch = url.match(new RegExp(`/upload/(?:[^/]+/)*?(?:v\\d+/)?(${FOLDER}/[^./]+)\\.[a-z0-9]+$`, 'i'));
    if (cloudinaryMatch && config.cloudinaryConfigured) {
      await cloudinary.uploader.destroy(cloudinaryMatch[1]);
      return;
    }
    if (url.startsWith('/uploads/')) {
      await fs.unlink(path.join(uploadsDirectory, path.basename(url)));
    }
  } catch (error) {
    console.warn('Could not remove old image:', error.message);
  }
};
