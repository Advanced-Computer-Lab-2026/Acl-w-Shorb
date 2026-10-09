<<<<<<< HEAD
// Turns every error into { message } with the right status code.
=======
// Turns every error into { message } with the right status code (CLAUDE.md rule 7).
>>>>>>> 01ae104134fb6683d1e6f2f02377e9d99b17f167
// Express 5 forwards errors thrown in async handlers here automatically.
export function errorHandler(err, req, res, next) {
<<<<<<< HEAD
  // 1. Log the error for the developer
  const statusCode = err.status || err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  console.error(`[Error] ${req.method} ${req.path} - ${statusCode}: ${message}`);

  // 2. Handle specific Mongoose errors
  if (err.name === 'ValidationError') {
    const msg = Object.values(err.errors).map((e) => e.message).join(', ');
    return res.status(400).json({ success: false, message: msg });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Invalid ${err.path}: ${err.value}` });
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    return res.status(409).json({ success: false, message: `A record with this ${field} already exists` });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Request body is not valid JSON' });
  }

  // 3. Handle planned errors (via httpError) or Express errors
  if (statusCode < 500 || err.expose) {
    return res.status(statusCode).json({ success: false, message });
  }

  // 4. Handle unexpected server bugs
  if (process.env.NODE_ENV === 'development') {
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
      stack: err.stack,
    });
  }

  return res.status(500).json({ success: false, message: 'Something went wrong on the server' });
}

export function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
=======
  // Mongoose schema validation failed (missing field, bad enum, wrong email domain ...).
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map((e) => e.message).join(', ');
    return res.status(400).json({ message });
  }

  // Invalid ObjectId or wrong type in a query, e.g. GET /api/courses/abc.
  if (err.name === 'CastError') {
    return res.status(400).json({ message: `Invalid ${err.path}: ${err.value}` });
  }

  // Unique index violated, e.g. an email or student ID that already exists.
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    return res.status(409).json({ message: `A record with this ${field} already exists` });
  }

  // Malformed JSON body.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Request body is not valid JSON' });
  }

  // Errors we threw on purpose with httpError(), or client errors from Express itself.
  const status = err.status || err.statusCode;
  if (status && (status < 500 || err.expose)) {
    return res.status(status).json(err.details === undefined
      ? { message: err.message }
      : { message: err.message, details: err.details });
  }

  // Anything else is a bug: log it, but don't leak internals to the client.
  console.error(err);
  return res.status(500).json({ message: 'Something went wrong on the server' });
>>>>>>> 01ae104134fb6683d1e6f2f02377e9d99b17f167
}
