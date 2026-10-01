// Entry point: load .env, connect to MongoDB, then start the HTTP server.
import 'dotenv/config';
import app from './app.js';
import connectDB from './config/db.js';

const PORT = process.env.PORT || 5000;

try {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set. Add it to backend/.env');
  const connection = await connectDB();
  console.log(`MongoDB connected: ${connection.name}`);
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
} catch (err) {
  console.error(`Could not start the server: ${err.message}`);
  process.exit(1);
}
