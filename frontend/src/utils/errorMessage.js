// Turns an axios error into a message to show the user.
export default function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err.response) return "Can't reach the server. Please check your connection and try again.";
  return err.response.data?.message || fallback;
}

// The list of individual problems some API errors send as `details` (strings or { message }), or [].
export function errorDetails(err) {
  const details = err?.response?.data?.details;
  if (!Array.isArray(details)) return [];
  return details.map((d) => (typeof d === 'string' ? d : d?.message)).filter(Boolean);
}

// { message, details } for ProblemAlert.
export function toProblem(err, fallback) {
  return { message: errorMessage(err, fallback), details: errorDetails(err) };
}
