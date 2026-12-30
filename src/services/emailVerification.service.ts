import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { PrismaClient } from "../generated/prisma/client.js";
import { sendEmail } from "./email.service.js";

const MINUTE = 60 * 1000;
const VALID_FOR = 15 * MINUTE;
const WAIT_BEFORE_NEW_CODE = MINUTE;
const MAX_ATTEMPTS = 5;

const TEXTS = {
  fr: (code: string) => ({
    subject: `${code} : votre code Weekcook`,
    text: `Votre code de vérification Weekcook est ${code}.\nIl est valable 15 minutes.\n\nSi vous n'avez rien demandé, ignorez cet email.`,
  }),
  en: (code: string) => ({
    subject: `${code} is your Weekcook code`,
    text: `Your Weekcook verification code is ${code}.\nIt is valid for 15 minutes.\n\nIf you didn't ask for it, ignore this email.`,
  }),
};

const hash = (userId: string, email: string, code: string) =>
  createHmac("sha256", env.JWT_SECRET_KEY).update(`${userId}|${email}|${code}`).digest("hex");

export class EmailVerificationService {
  constructor(private prisma: PrismaClient) {}

  async sendCode(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { language: true, emailVerification: true },
    });
    if (user.emailVerifiedAt) {
      throw new AppError(ErrorCodes.EMAIL_ALREADY_VERIFIED);
    }
    const last = user.emailVerification;
    if (last && last.email === user.email && Date.now() - last.sentAt.getTime() < WAIT_BEFORE_NEW_CODE) {
      throw new AppError(ErrorCodes.TOO_MANY_REQUESTS);
    }

    const code = randomInt(1_000_000).toString().padStart(6, "0");
    await sendEmail({ to: user.email, ...TEXTS[user.language?.code.toLowerCase().startsWith("fr") ? "fr" : "en"](code) });

    const sentAt = new Date();
    const expiresAt = new Date(sentAt.getTime() + VALID_FOR);
    const data = { email: user.email, codeHash: hash(userId, user.email, code), attempts: 0, sentAt, expiresAt };
    await this.prisma.emailVerification.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return { expiresAt };
  }

  async confirm(userId: string, code: string) {
    // Counted before the code is compared, so that several simultaneous
    // requests can't try more codes than allowed.
    const { count } = await this.prisma.emailVerification.updateMany({
      where: { userId, attempts: { lt: MAX_ATTEMPTS }, expiresAt: { gt: new Date() } },
      data: { attempts: { increment: 1 } },
    });
    const sent = count === 0 ? null : await this.prisma.emailVerification.findUnique({ where: { userId } });
    if (!sent || !timingSafeEqual(Buffer.from(sent.codeHash), Buffer.from(hash(userId, sent.email, code)))) {
      throw new AppError(ErrorCodes.EMAIL_CODE_INVALID);
    }

    const emailVerifiedAt = new Date();
    // The address may have changed since the code was sent to it.
    const verified = await this.prisma.user.updateMany({ where: { id: userId, email: sent.email }, data: { emailVerifiedAt } });
    if (verified.count === 0) {
      throw new AppError(ErrorCodes.EMAIL_CODE_INVALID);
    }
    await this.prisma.emailVerification.deleteMany({ where: { userId } });
    return { emailVerifiedAt };
  }
}
