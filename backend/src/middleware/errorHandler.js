// Turns every error into { message } with the right status code (CLAUDE.md rule 7).
// Express 5 forwards errors thrown in async handlers here automatically.
// To send a specific status from a controller: throw httpError(404, 'Course not found') (utils/httpError.js).

export function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars -- Express needs all 4 params to treat this as an error handler.
export function errorHandler(err, req, res, next) {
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
}
