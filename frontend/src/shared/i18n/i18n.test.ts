import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { format, kk, LOCALE, placeName, UiError, userError } from "./index";

describe("Kazakh-only UI", () => {
  it("uses kk-KZ and localizes verified catalog names without changing IDs", () => {
    expect(LOCALE).toBe("kk-KZ");
    expect(placeName({ id: "unesco-1103", name: "source name" })).toBe(
      kk.places["unesco-1103"].name,
    );
    expect(format(kk.errors.rateLimit, { seconds: 12 })).toContain("12");
  });
  it("does not expose browser or SDK errors to the user", () => {
    expect(userError(new Error("Failed to fetch private provider data"))).toBe(
      kk.errors.network,
    );
    expect(userError(new DOMException("deadline", "TimeoutError"))).toBe(
      kk.errors.timeout,
    );
    expect(userError(new UiError(kk.errors.session))).toBe(kk.errors.session);
  });
  it("has no hardcoded visible strings in TSX components", () => {
    const failures: string[] = [];
    function walk(directory: string) {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (file.endsWith(".tsx")) {
          const source = ts.createSourceFile(
            file,
            fs.readFileSync(file, "utf8"),
            ts.ScriptTarget.Latest,
            true,
            ts.ScriptKind.TSX,
          );
          function inspect(node: ts.Node) {
            if (ts.isJsxText(node) && /[\p{L}\p{N}]/u.test(node.text))
              failures.push(`${file}: ${node.text.trim()}`);
            if (
              ts.isJsxAttribute(node) &&
              ["aria-label", "placeholder", "title", "alt"].includes(
                node.name.getText(source),
              ) &&
              node.initializer &&
              ts.isStringLiteral(node.initializer) &&
              node.initializer.text.trim()
            )
              failures.push(`${file}: ${node.initializer.text}`);
            ts.forEachChild(node, inspect);
          }
          inspect(source);
        }
      }
    }
    walk(path.resolve("src"));
    expect(failures).toEqual([]);
  });
});
