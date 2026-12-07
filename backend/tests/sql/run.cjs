const fs = require("node:fs"),
  path = require("node:path"),
  { createRequire } = require("node:module");
const root = path.resolve(__dirname, "../../..");
let PGlite;
try {
  ({ PGlite } = require("@electric-sql/pglite"));
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
  ({ PGlite } = createRequire(path.join(root, ".tools/test-sql.cjs"))(
    "@electric-sql/pglite",
  ));
}
(async () => {
  const db = new PGlite();
  try {
    for (const f of [
      "backend/tests/sql/bootstrap.sql",
      "backend/migrations/202611160001_stage1.sql",
      "backend/tests/sql/isolation.sql",
    ]) {
      console.log("Checking " + f);
      const raw = fs.readFileSync(path.join(root, f));
      if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf)
        throw Error("Unexpected UTF-8 BOM: " + f);
      const text = raw.toString("utf8");
      if (
        !Buffer.from(text, "utf8").equals(raw) ||
        text.includes("```") ||
        text.includes("\\")
      )
        throw Error("Invalid SQL encoding/format: " + f);
      const results = await db.exec(text);
      if (f.endsWith("isolation.sql")) console.log(results.at(-1).rows);
    }
    await require("./review.cjs")(db);
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e.message, e.code);
  process.exitCode = 1;
});
