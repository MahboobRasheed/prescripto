import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const authUser = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'No token provided' });
  }
  try {
    const decoded = jwt.verify(authHeader.split(' ')[1], config.jwtSecret);
    if (!decoded?.id || decoded?.role === 'doctor' || decoded?.role === 'admin') {
      return res.status(401).json({ success: false, message: 'Invalid token' });
    }
    req.userId = decoded.id;
    next();
  } catch {
    res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};

export default authUser;
