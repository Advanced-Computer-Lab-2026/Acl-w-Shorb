export const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  console.error(`[Error] ${req.method} ${req.path} - ${statusCode}: ${message}`);

  if (process.env.NODE_ENV === 'development') {
    res.status(statusCode).json({
      success: false,
      statusCode,
      message,
      stack: err.stack,
    });
  } else {
    res.status(statusCode).json({
      success: false,
      statusCode,
      message: statusCode === 500 ? 'An unexpected error occurred' : message,
    });
  }
};
