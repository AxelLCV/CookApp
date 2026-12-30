import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

// Names every test file explicitly: depending on its version, Node doesn't find
// .ts tests by itself, and then reports a success after running nothing.
const files = readdirSync(import.meta.dirname).filter((name) => name.endsWith(".test.ts")).map((name) => `tests/${name}`);
if (files.length === 0) {
  throw new Error("No test files found");
}
const { status } = spawnSync(process.execPath, ["--import", "tsx", "--test", ...files], { stdio: "inherit" });
process.exit(status ?? 1);
