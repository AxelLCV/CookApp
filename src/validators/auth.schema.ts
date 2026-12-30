import { z } from "zod";
import { webUrl } from "./common.schema.js";

const passwordMessage = "Password must be at least 6 characters";

// Stored in lower case, so that Me@mail.com and me@mail.com are one account.
const emailSchema = z.string().trim().email("Invalid email address");
const newEmailSchema = emailSchema.toLowerCase();
const usernameSchema = z.string().trim().min(3, "Username must be at least 3 characters").max(30, "Username must be at most 30 characters");
// bcrypt ignores everything after 72 bytes.
const newPasswordSchema = z
  .string()
  .min(6, passwordMessage)
  .refine((password) => Buffer.byteLength(password) <= 72, "Password is too long");

// Shown in the list of connected devices, e.g. "Pixel 9".
const deviceNameSchema = z.string().trim().max(100).optional();

export const loginSchema = {
  body: z.object({
    email: emailSchema,
    password: z.string().min(6, passwordMessage),
    deviceName: deviceNameSchema,
  }),
};

export type LoginInput = z.infer<typeof loginSchema.body>;

export const registerSchema = {
  body: z.object({
    username: usernameSchema,
    email: newEmailSchema,
    password: newPasswordSchema,
    deviceName: deviceNameSchema,
    // Left out or 0: the default language. See GET /languages for the others.
    languageId: z.number().int().nonnegative().max(2147483647).optional(),
  }),
};

export type RegisterInput = z.infer<typeof registerSchema.body>;

export const updateProfileSchema = {
  body: z
    .object({
      username: usernameSchema.optional(),
      languageId: z.number().int().positive().max(2147483647).optional(),
      email: newEmailSchema.optional(),
      currentPassword: z.string().optional(),
      avatar: webUrl.nullable().optional(),
      bio: z.string().trim().max(500).nullable().optional(),
    })
    .refine((data) => data.email === undefined || data.currentPassword !== undefined, {
      message: "currentPassword is required to change the email",
      path: ["currentPassword"],
    }),
};

export type UpdateProfileInput = z.infer<typeof updateProfileSchema.body>;

export const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string(),
    newPassword: newPasswordSchema,
    deviceName: deviceNameSchema,
  }),
};

export type ChangePasswordInput = z.infer<typeof changePasswordSchema.body>;

export const deleteAccountSchema = {
  body: z.object({
    password: z.string(),
  }),
};

export type DeleteAccountInput = z.infer<typeof deleteAccountSchema.body>;

export const confirmEmailSchema = {
  body: z.object({
    code: z.string().trim().regex(/^\d{6}$/, "The code has 6 digits"),
  }),
};

export const sessionSchema = {
  params: z.object({
    id: z.string(),
  }),
};
