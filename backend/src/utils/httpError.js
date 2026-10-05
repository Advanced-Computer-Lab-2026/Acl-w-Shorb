/**
 * Creates an error the errorHandler sends to the client as { message } with this status.
 * Usage in a controller:  throw httpError(404, 'Course not found');
 */
export default function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.expose = true; // safe to show to the user, even for 5xx
  return err;
}
