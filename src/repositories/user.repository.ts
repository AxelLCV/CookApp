import { PrismaClient, Prisma, User, UserSession } from "../generated/prisma/client.js";
import { Device, IUserRepository } from "../interfaces/user.repository.interface.js";
import { getDefaultLanguageId } from "../utils/languages.js";
import { escapeLike } from "../utils/text.js";

export class UserRepository implements IUserRepository {
  constructor(private prisma: PrismaClient) {}

  // Emails and usernames ignore case. An exact match comes first, because old
  // accounts may differ only by case.
  async findByEmail(email: string): Promise<User | null> {
    return (
      (await this.prisma.user.findUnique({ where: { email } })) ??
      this.prisma.user.findFirst({ where: { email: { equals: escapeLike(email), mode: "insensitive" } } })
    );
  }

  async findByUsername(username: string): Promise<User | null> {
    return (
      (await this.prisma.user.findUnique({ where: { username } })) ??
      this.prisma.user.findFirst({ where: { username: { equals: escapeLike(username), mode: "insensitive" } } })
    );
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  // The given language if it can be chosen, or the default one without an id.
  async findActiveLanguageId(id?: number): Promise<number | null> {
    if (id === undefined) {
      return getDefaultLanguageId(this.prisma);
    }
    const language = await this.prisma.language.findFirst({ where: { id, isActive: true } });
    return language?.id ?? null;
  }

  create(data: Prisma.UserCreateInput): Promise<User> {
    return this.prisma.user.create({ data });
  }

  update(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return this.prisma.user.update({ where: { id }, data });
  }

  async createSession(userId: string, device: Device, expiresAt: Date): Promise<UserSession> {
    await this.prisma.userSession.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
    return this.prisma.userSession.create({
      data: { userId, expiresAt, deviceName: device.deviceName, userAgent: device.userAgent?.slice(0, 300) },
    });
  }

  findSessions(userId: string): Promise<UserSession[]> {
    return this.prisma.userSession.findMany({
      where: { userId, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: "desc" },
    });
  }

  async deleteSession(userId: string, sessionId: string): Promise<boolean> {
    const { count } = await this.prisma.userSession.deleteMany({ where: { id: sessionId, userId } });
    return count > 0;
  }

  // Reviews, favorites, memberships and invitations go with the account (see
  // onDelete in schema.prisma). Published recipes stay, without an author, as
  // other people may have saved them or inserted them in their own recipes.
  async deleteAccount(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Drafts go too, starting with those not inserted in another recipe.
      let deleted: number;
      do {
        ({ count: deleted } = await tx.recipe.deleteMany({
          where: { authorId: id, isPublished: false, stepUsages: { none: {} } },
        }));
      } while (deleted > 0);

      const households = await tx.household.findMany({
        where: { members: { some: { userId: id } } },
        include: { members: { where: { userId: { not: id } }, orderBy: { joinedAt: "asc" } } },
      });
      for (const { id: householdId, members } of households) {
        const heir = members[0];
        if (!heir) {
          await tx.household.delete({ where: { id: householdId } });
        } else if (!members.some((member) => member.role === "OWNER")) {
          // Nobody could manage the household any more: its oldest member takes over.
          await tx.householdMember.update({
            where: { householdId_userId: { householdId, userId: heir.userId } },
            data: { role: "OWNER" },
          });
        }
      }

      await tx.user.delete({ where: { id } });
    });
  }
}
