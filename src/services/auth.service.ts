import bcrypt from "bcrypt";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { User } from "../generated/prisma/client.js";
import { Device, IUserRepository } from "../interfaces/user.repository.interface.js";
import { issueToken, sessionExpiry } from "../utils/tokens.js";
import { ChangePasswordInput, LoginInput, RegisterInput, UpdateProfileInput } from "../validators/auth.schema.js";

const SALT_ROUNDS = 10;
// Compared against when the email is unknown, so that the answer takes as long
// as for a real account and doesn't reveal which emails are registered.
const UNKNOWN_USER_HASH = bcrypt.hashSync("unknown user", SALT_ROUNDS);

export class AuthService {
  constructor(private repo: IUserRepository) {}

  async register(data: RegisterInput, device: Device) {
    await this.assertEmailIsFree(data.email);
    await this.assertUsernameIsFree(data.username);

    const user = await this.repo.create({
      username: data.username,
      email: data.email,
      password: await bcrypt.hash(data.password, SALT_ROUNDS),
      roles: ["USER"],
      language: { connect: { id: await this.resolveLanguage(data.languageId) } }
    });
    return this.session(user, device);
  }

  async login(data: LoginInput, device: Device) {
    const user = await this.repo.findByEmail(data.email);
    const isPasswordValid = await bcrypt.compare(data.password, user?.password ?? UNKNOWN_USER_HASH);
    if (!user || !isPasswordValid) {
      throw new AppError(ErrorCodes.INVALID_CONNECTION);
    }
    return this.session(user, device);
  }

  async userInfo(userId: string) {
    return this.publicProfile(await this.getUser(userId));
  }

  async updateProfile(userId: string, data: UpdateProfileInput) {
    const user = await this.getUser(userId);
    const isNewEmail = data.email !== undefined && data.email !== user.email;
    if (isNewEmail) {
      await this.assertPassword(user, data.currentPassword ?? "");
      await this.assertEmailIsFree(data.email!, userId);
    }
    if (data.username !== undefined) {
      await this.assertUsernameIsFree(data.username, userId);
    }
    const languageId = data.languageId === undefined ? undefined : await this.resolveLanguage(data.languageId);
    const updated = await this.repo.update(userId, {
      username: data.username,
      email: data.email,
      // The new address has to be confirmed in turn.
      emailVerifiedAt: isNewEmail ? null : undefined,
      avatar: data.avatar,
      bio: data.bio,
      language: languageId === undefined ? undefined : { connect: { id: languageId } },
    });
    return this.publicProfile(updated);
  }

  // Signs out every other device; the new token keeps this one signed in.
  async changePassword(userId: string, data: ChangePasswordInput, device: Device) {
    await this.assertPassword(await this.getUser(userId), data.currentPassword);
    const updated = await this.repo.update(userId, {
      password: await bcrypt.hash(data.newPassword, SALT_ROUNDS),
      tokenVersion: { increment: 1 },
      sessions: { deleteMany: {} },
    });
    return this.session(updated, device);
  }

  async logoutEverywhere(userId: string) {
    await this.repo.update(userId, { tokenVersion: { increment: 1 }, sessions: { deleteMany: {} } });
  }

  async listSessions(userId: string, currentId?: string) {
    const sessions = await this.repo.findSessions(userId);
    return {
      result: sessions.map(({ userId, ...session }) => ({ ...session, isCurrent: session.id === currentId })),
    };
  }

  async endSession(userId: string, sessionId: string) {
    if (!(await this.repo.deleteSession(userId, sessionId))) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
  }

  async deleteAccount(userId: string, password: string) {
    await this.assertPassword(await this.getUser(userId), password);
    await this.repo.deleteAccount(userId);
  }

  private async session(user: User, device: Device) {
    const { id: sessionId } = await this.repo.createSession(user.id, device, sessionExpiry());
    const safeUser = {
      id: user.id,
      username: user.username,
      roles: user.roles,
    };
    return { user: safeUser, token: issueToken(user, sessionId) };
  }

  private publicProfile({ password, tokenVersion, ...profile }: User) {
    return profile;
  }

  private async getUser(userId: string): Promise<User> {
    const user = await this.repo.findById(userId);
    if (!user) {
      throw new AppError(ErrorCodes.USER_NOT_FOUND);
    }
    return user;
  }

  private async assertPassword(user: User, password: string) {
    if (!(await bcrypt.compare(password, user.password))) {
      throw new AppError(ErrorCodes.WRONG_PASSWORD);
    }
  }

  private async assertEmailIsFree(email: string, exceptUserId?: string) {
    const existing = await this.repo.findByEmail(email);
    if (existing && existing.id !== exceptUserId) {
      throw new AppError(ErrorCodes.EMAIL_EXIST);
    }
  }

  private async assertUsernameIsFree(username: string, exceptUserId?: string) {
    const existing = await this.repo.findByUsername(username);
    if (existing && existing.id !== exceptUserId) {
      throw new AppError(ErrorCodes.USERNAME_EXIST);
    }
  }

  private async resolveLanguage(languageId?: number): Promise<number> {
    const id = await this.repo.findActiveLanguageId(languageId || undefined);
    if (id === null) {
      throw new AppError(ErrorCodes.LANGUAGE_NOT_FOUND);
    }
    return id;
  }
}
