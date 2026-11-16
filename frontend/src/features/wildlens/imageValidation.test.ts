import { describe, it, expect } from "vitest";
import { detectImageType } from "./imageValidation";
describe("image signatures before upload", () => {
  it("recognizes permitted image headers", () => {
    expect(detectImageType(new Uint8Array([255, 216, 255]))).toBe("image/jpeg");
    expect(
      detectImageType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])),
    ).toBe("image/png");
    expect(detectImageType(new TextEncoder().encode("RIFFxxxxWEBP"))).toBe(
      "image/webp",
    );
  });
  it("rejects renamed documents and incomplete headers", () => {
    for (const text of ["%PDF-1.7", "<svg/>", "RIFF", "RIFFxxxxWAVE"])
      expect(detectImageType(new TextEncoder().encode(text))).toBeNull();
    expect(detectImageType(new Uint8Array())).toBeNull();
  });
});
