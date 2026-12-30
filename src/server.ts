import app from './app.js';
import { prisma } from './config/prisma.js';

const PORT = Number(process.env.PORT) || 8080;

const server = app.listen(PORT, () => {
  console.log(`🚀 Server running`);
});

// On a new deployment, finish the requests in progress before stopping.
process.on('SIGTERM', () => {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
});
