import "dotenv/config";

// Fails at startup with a clear message, rather than on the first request.
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

export const env = {
  DATABASE_URL: required("DATABASE_URL"),
  JWT_SECRET_KEY: required("JWT_SECRET_KEY"),
};
