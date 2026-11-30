import jwt from 'jsonwebtoken';
import prisma from '../db.js';
import { JWT_SECRET } from '../config.js';

export const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.split(' ')[1]
    : req.query.token;

  if (!token) {
    return res.status(401).json({ error: 'Доступ запрещен. Токен не предоставлен.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { ignoreExpiration: true });
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(403).json({ error: 'Недействительный токен.' });
  }
};

// Use after authenticateToken. Reads the role from the database because the
// one inside the token may be out of date.
export const requireAdmin = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { role: true } });
    if (user?.role !== 'admin') {
      return res.status(403).json({ error: 'Доступно только администратору.' });
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

// Like authenticateToken, but for routes that work for both guests and
// logged-in users (e.g. reading an article) — decodes the token when
// present and valid, otherwise just continues with req.user left unset
// instead of rejecting the request.
export const optionalAuth = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.split(' ')[1]
    : req.query.token;

  if (!token) return next();

  try {
    req.user = jwt.verify(token, JWT_SECRET, { ignoreExpiration: true });
  } catch {
    // Invalid token on an optional route — treat as a guest
    // rather than failing the request.
  }
  next();
};
