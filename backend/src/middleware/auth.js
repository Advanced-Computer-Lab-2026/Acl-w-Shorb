// Route guards. Usage: router.get('/courses', requireAuth, requireRole(E.ROLES.ADMINISTRATOR), handler)
import { User } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { AUTH_COOKIE, verifyAuthToken } from '../utils/tokens.js';

const SESSION_EXPIRED = 'Your session has expired. Please log in again.';

/** Loads the logged-in user into req.user, or responds 401. */
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) throw httpError(401, 'Please log in to continue.');

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    throw httpError(401, SESSION_EXPIRED);
  }

  // Reload the user so deactivation (Req 10) and password resets (Req 2) take effect immediately.
  const user = await User.findById(payload.id).select('+tokenVersion');
  if (!user || !user.isActive || user.tokenVersion !== payload.tokenVersion) {
    throw httpError(401, SESSION_EXPIRED);
  }

  req.user = user;
  next();
}

/** Allows only the given roles. Must come after requireAuth. */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) throw httpError(403, 'You do not have permission to do this.');
    next();
  };
}
