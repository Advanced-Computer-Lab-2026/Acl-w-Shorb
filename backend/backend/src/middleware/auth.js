// Route guards. Usage: router.get('/courses', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), handler)
import { User } from '../models/User.js';
import httpError from '../utils/httpError.js';
import { AUTH_COOKIE, verifyAuthToken } from '../utils/tokens.js';
import { ROLES } from '../constants/index.js';

const SESSION_EXPIRED = 'Your session has expired. Please log in again.';

/**
 * Authenticates the request.
 * Transitioned to Cookie-based auth to match main branch standards.
 */
export async function protect(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return next(httpError(401, 'Please log in to continue.'));

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    return next(httpError(401, SESSION_EXPIRED));
  }

  // Reload user to ensure deactivation and password resets take effect
  const user = await User.findById(payload.id).select('+tokenVersion');
  if (!user || !user.isActive || user.tokenVersion !== payload.tokenVersion) {
    return next(httpError(401, SESSION_EXPIRED));
  }

  req.user = user;
  next();
}

// Alias protect as requireAuth to maintain compatibility with other routes
export const requireAuth = protect;

/** Allows only the given roles. Must come after protect. */
export function authorize(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return next(httpError(403, 'You do not have permission to do this.'));
    }
    next();
  };
}

// Alias authorize as requireRole for compatibility
export const requireRole = authorize;

/** Specifically for the Coordinator/Administrator access required by Book1.csv */
export const isAdminOrCoordinator = authorize(ROLES.ADMINISTRATOR, ROLES.COORDINATOR);
