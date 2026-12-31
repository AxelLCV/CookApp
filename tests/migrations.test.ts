import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const DIR = path.join(import.meta.dirname, "../prisma/migrations");
const NAME = "20261231233000_countries_and_regions";

test("countries and regions typed on beverages move to their own tables", async () => {
  const db = await PGlite.create();
  const run = (entry: string) => db.exec(fs.readFileSync(path.join(DIR, entry, "migration.sql"), "utf8"));
  const entries = fs.readdirSync(DIR).filter((entry) => fs.statSync(path.join(DIR, entry)).isDirectory()).sort();
  for (const entry of entries.slice(0, entries.indexOf(NAME))) await run(entry);
  await db.exec(`
    INSERT INTO languages (id, code, locale, native_name, latin_name, updated_at) VALUES (1, 'fr', 'fr-FR', 'Français', 'French', now()), (2, 'en', 'en-GB', 'English', 'English', now());
    INSERT INTO beverages (id, category_id) SELECT n, (SELECT id FROM beverages_categories WHERE code = 'wine') FROM generate_series(1, 6) n;
    INSERT INTO beverages_translations (beverage_id, language_id, name, country, region) VALUES
      (1, 1, 'Chianti', 'Italie', 'Toscane'), (1, 2, 'Chianti', 'Italy', 'Tuscany'),
      (2, 1, 'Barolo', ' italie ', 'Piémont'),
      (3, 2, 'Rioja', 'Spain', NULL),
      (4, 1, 'Mystère', NULL, 'Quelque part'),
      (5, 1, 'Eau', '', '  '),
      (6, 1, 'Brunello', 'Italie', 'TOSCANE');
  `);
  await run(NAME);

  const { rows } = await db.query<Record<string, unknown>>(`
    SELECT b.id, b.country_id,
      (SELECT string_agg(name, '/' ORDER BY language_id) FROM countries_translations t WHERE t.country_id = b.country_id) AS country,
      (SELECT string_agg(name, '/' ORDER BY language_id) FROM regions_translations t WHERE t.region_id = b.region_id) AS region
    FROM beverages b ORDER BY b.id`);
  assert.deepEqual(rows.map(({ country, region }) => [country, region]), [
    ["Italie/Italy", "Toscane/Tuscany"], ["Italie/Italy", "Piémont"], ["Spain", null], [null, "Quelque part"], [null, null], ["Italie/Italy", "Toscane/Tuscany"],
  ]);
  assert.equal(rows[0]!.country_id, rows[1]!.country_id);
  assert.deepEqual((await db.query("SELECT (SELECT count(*)::int FROM countries) AS countries, (SELECT count(*)::int FROM regions) AS regions")).rows, [{ countries: 2, regions: 3 }]);
  await db.close();
});
