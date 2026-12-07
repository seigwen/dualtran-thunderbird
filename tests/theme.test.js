import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("dark theme support", () => {
  it("options pages follow the Thunderbird color scheme", () => {
    for (const rel of ["../src/options/settings.html", "../src/options/options.html"]) {
      const html = read(rel);
      expect(html, rel).toContain("prefers-color-scheme: dark");
      expect(html, rel).toContain("--dt-field-bg");
      expect(html, rel).toContain("color-scheme: light dark");
    }
  });

  it("translated text is lifted toward white on a dark mail theme", () => {
    for (const rel of ["../src/compose/content.js", "../src/messageDisplay/content.js"]) {
      const js = read(rel);
      expect(js, rel).toContain("@media (prefers-color-scheme:dark)");
      expect(js, rel).toContain("color-mix(in srgb,var(--dt-google-color");
      expect(js, rel).toContain("color-mix(in srgb,var(--dt-ai-color");
    }
  });
});
