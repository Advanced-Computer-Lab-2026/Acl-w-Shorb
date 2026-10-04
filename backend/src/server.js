import 'dotenv/config';
import app from './app.js';
import connectDB from './config/db.js';

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    // 1. Connect to Database
    await connectDB();
    console.log('✅ MongoDB connected successfully');

    // 2. Start Express Server
    app.listen(PORT, () => {
      console.log(`🚀 Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
      console.log(`🔗 API Base URL: http://localhost:${PORT}/api`);
    });
  } catch (error) {
    console.error('❌ Critical Server Error:', error.message);
    process.exit(1);
  }
}

startServer();
