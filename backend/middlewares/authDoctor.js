import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const authDoctor = (req, res, next) => {
  const token = req.headers.dtoken;
  if (!token) {
    return res.status(401).json({ success: false, message: 'Not Authorized. Please sign in as a doctor.' });
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (!decoded?.id || decoded?.role !== 'doctor') {
      return res.status(401).json({ success: false, message: 'Invalid doctor token' });
    }
    req.docId = decoded.id;
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Invalid or expired doctor token' });
  }
};

export default authDoctor;
