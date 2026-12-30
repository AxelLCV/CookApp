import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";

type Email = { to: string; subject: string; text: string };

// Sends through Resend (https://resend.com) over HTTPS. Needs two environment
// variables: RESEND_API_KEY, and EMAIL_FROM on a domain verified there, e.g.
// "Weekcook <hello@example.com>". Without them everything else still works.
export async function sendEmail({ to, subject, text }: Email): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    throw new AppError(ErrorCodes.EMAIL_NOT_CONFIGURED);
  }
  let status: number;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return;
    status = response.status;
  } catch {
    throw new AppError(ErrorCodes.EMAIL_NOT_SENT);
  }
  throw new AppError(ErrorCodes.EMAIL_NOT_SENT, { providerStatus: status });
}
