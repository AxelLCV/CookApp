import app from './app.js';
import { prisma } from './config/prisma.js';
import { addStarterDataOnce } from './starter/addOnce.js';

const PORT = Number(process.env.PORT) || 8080;

const server = app.listen(PORT, () => {
  console.log(`🚀 Server running`);
});

// The app works without it, so a failure is only reported. The next start tries again.
addStarterDataOnce(prisma)
  .then((isAdded) => isAdded && console.log('Starter data added'))
  .catch((error) => console.error('Starter data not added:', error));

// On a new deployment, finish the requests in progress before stopping.
process.on('SIGTERM', () => {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
});
