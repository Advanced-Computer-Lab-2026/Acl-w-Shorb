// Turns an axios error into a message to show the user.
export default function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err.response) return "Can't reach the server. Please check your connection and try again.";
  return err.response.data?.message || fallback;
}
