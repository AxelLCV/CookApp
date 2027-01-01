import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { addMoreUnits } from "./moreUnits.js";
import { seed } from "./seed.js";

// What the server adds at its next start, in this order. Names stay the same
// forever: to add more starter items, add a line.
const UPDATES: { name: string; run: (prisma: Prisma.TransactionClient) => Promise<void> }[] = [
  { name: "starter-pack-1", run: seed },
  { name: "starter-units-1", run: addMoreUnits },
];

// Adds each of them to this database a single time: what an admin renames or
// deletes afterwards stays that way. All or nothing, and safe if two servers
// start together. Returns whether something was added now.
export function addStarterDataOnce(prisma: PrismaClient): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    let isAdded = false;
    for (const { name, run } of UPDATES) {
      const { count } = await tx.dataUpdate.createMany({ data: { name }, skipDuplicates: true });
      if (count === 0) continue;
      await run(tx);
      isAdded = true;
    }
    return isAdded;
  }, { maxWait: 10_000, timeout: 300_000 });
}
