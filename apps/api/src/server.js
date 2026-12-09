import { app } from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';

try {
  await connectDatabase();
  const server = app.listen(env.PORT, () => {
    console.log(`MarketPulse API listening on port ${env.PORT}`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received; shutting down gracefully.`);
    server.close(async () => {
      const mongoose = await import('mongoose');
      await mongoose.default.disconnect();
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
} catch (error) {
  console.error('Unable to start MarketPulse API:', error.message);
  process.exit(1);
}
