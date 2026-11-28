import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const authAdmin = (req, res, next) => {
  const token = req.headers.atoken;
  if (!token) {
    return res.status(401).json({ success: false, message: 'Not Authorized. Please log in again.' });
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (decoded?.role !== 'admin' || decoded?.email !== config.adminEmail) {
      return res.status(401).json({ success: false, message: 'Not Authorized. Please log in again.' });
    }
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Invalid or expired admin token' });
  }
};

export default authAdmin;
