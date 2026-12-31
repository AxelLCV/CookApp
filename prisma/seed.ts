import { pathToFileURL } from "node:url";
import { seed } from "../src/starter/seed.js";

export { seed };

// `npm run seed` adds the starter data that is missing. The server also does it
// once by itself, see src/starter/addOnce.ts.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { prisma } = await import("../src/config/prisma.js");
  await seed(prisma);
  await prisma.$disconnect();
  console.log("Starter data is in place.");
}
