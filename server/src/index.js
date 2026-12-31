import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`Velora API running on http://localhost:${PORT}`);
      console.log(`DEMO_MODE: ${process.env.DEMO_MODE === 'true'}`);
    });
  } catch (error) {
    console.error('Failed to start Velora server:', error.message);
    process.exit(1);
  }
}

startServer();
