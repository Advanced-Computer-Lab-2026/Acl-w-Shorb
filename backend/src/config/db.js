import mongoose from 'mongoose';

/** Connects to MongoDB using MONGO_URI from backend/.env. */
export default async function connectDB(uri = process.env.MONGO_URI) {
  console.log("Connecting to URI:", uri);
  if (!uri) throw new Error('MONGO_URI is not set. Add it to backend/.env');
  await mongoose.connect(uri);
  return mongoose.connection;
}
