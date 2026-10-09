/**
 * Creates an error the errorHandler sends to the client as { message } with this status.
 * Usage in a controller:  throw httpError(404, 'Course not found');
 * Optional `details` (e.g. a list of validation issues) is sent as { message, details }.
 */
export default function httpError(status, message, details) {
  const err = new Error(message);
  err.status = status;
  err.expose = true; // safe to show to the user, even for 5xx
  if (details !== undefined) err.details = details;
  return err;
}
