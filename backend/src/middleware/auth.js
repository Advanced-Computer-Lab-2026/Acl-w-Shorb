import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { ROLES } from '../constants/index.js';

/**
 * Authenticates the request using a JWT.
 * Sets req.user with the user's data.
 */
export const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized to access this route' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({ success: false, message: 'User no longer exists' });
    }

    if (user.accountStatus === 'inactive') {
      return res.status(403).json({ success: false, message: 'Account is deactivated' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Not authorized to access this route' });
  }
};

/**
 * Restricts access to users with specific roles.
 * @param {...string} roles - The roles allowed to access the route.
 */
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `User role ${req.user.role} is not authorized to access this route`,
      });
    }
    next();
  };
};

/**
 * Specifically for the Coordinator/Administrator access required by Book1.csv
 */
export const isAdminOrCoordinator = authorize(ROLES.ADMINISTRATOR, ROLES.COORDINATOR);
