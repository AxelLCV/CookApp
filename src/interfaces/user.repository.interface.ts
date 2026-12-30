import { Prisma, User, UserSession } from "../generated/prisma/client.js";

export type Device = { deviceName?: string; userAgent?: string };

export interface IUserRepository {
  findByEmail(email: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  findActiveLanguageId(id?: number): Promise<number | null>;
  create(data: Prisma.UserCreateInput): Promise<User>;
  update(id: string, data: Prisma.UserUpdateInput): Promise<User>;
  createSession(userId: string, device: Device, expiresAt: Date): Promise<UserSession>;
  findSessions(userId: string): Promise<UserSession[]>;
  deleteSession(userId: string, sessionId: string): Promise<boolean>;
  deleteAccount(id: string): Promise<void>;
}
