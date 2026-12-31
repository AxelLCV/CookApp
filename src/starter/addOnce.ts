import type { PrismaClient } from "../generated/prisma/client.js";
import { seed } from "./seed.js";

// Change it to have the server add new starter items at its next start.
const PACK = "starter-pack-1";

// Adds the starter data to this database a single time: what an admin renames or
// deletes afterwards stays that way. All or nothing, and safe if two servers
// start together. Returns whether it was added now.
export function addStarterDataOnce(prisma: PrismaClient): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.dataUpdate.createMany({ data: { name: PACK }, skipDuplicates: true });
    if (count === 0) return false;
    await seed(tx);
    return true;
  }, { maxWait: 10_000, timeout: 300_000 });
}
