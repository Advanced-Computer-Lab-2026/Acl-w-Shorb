// Turns every error into { message } with the right status code.
// Express 5 forwards errors thrown in async handlers here automatically.
export function errorHandler(err, req, res, next) {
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
}
