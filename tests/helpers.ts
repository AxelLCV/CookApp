import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import request from "supertest";

// Each test file gets its own empty Postgres, held in memory (PGlite) and built
// from the real migration files. DATABASE_URL is replaced before the app is
// loaded, and dotenv never overrides it, so tests can't touch a real database.

const MIGRATIONS_DIR = path.join(import.meta.dirname, "../prisma/migrations");

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = net.createServer().once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

export async function startTestApp() {
  const db = await PGlite.create();
  for (const entry of fs.readdirSync(MIGRATIONS_DIR).sort()) {
    const file = path.join(MIGRATIONS_DIR, entry, "migration.sql");
    if (fs.existsSync(file)) await db.exec(fs.readFileSync(file, "utf8"));
  }

  const port = await freePort();
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 20 });
  await server.start();

  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "weekcook-uploads-"));
  process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
  process.env.JWT_SECRET_KEY = "test-secret";
  process.env.UPLOADS_DIR = uploadsDir;

  const { default: app } = await import("../src/app.js");
  const { prisma } = await import("../src/config/prisma.js");

  after(async () => {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  const french = await prisma.language.create({
    data: { code: "fr", locale: "fr-FR", nativeName: "Français", latinName: "French" },
  });
  const english = await prisma.language.create({
    data: { code: "en", locale: "en-US", nativeName: "English", latinName: "English" },
  });

  const { issueToken } = await import("../src/utils/tokens.js");
  const createUser = async (username: string, languageId = french.id, roles: ("USER" | "ADMIN")[] = ["USER"]) => {
    const user = await prisma.user.create({
      data: { username, email: `${username}@example.com`, password: "unused", languageId, roles },
    });
    const token = issueToken(user);
    const call = (method: "get" | "post" | "put" | "patch" | "delete", url: string, body?: object) => {
      const req = request(app)[method](url).set("Authorization", `Bearer ${token}`);
      return body ? req.send(body) : req;
    };
    return { id: user.id, token, call };
  };

  return { app, prisma, french, english, createUser };
}

export const recipeBody = (slug: string, extra: object = {}) => ({
  name: slug,
  slug,
  part: 4,
  stage: [{ type: "text", text: "Mélanger" }],
  ...extra,
});
