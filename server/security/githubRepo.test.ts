import { describe, expect, it } from "vitest";
import { isGithubTextPath, isGithubUrl, parseGithubUrl } from "./githubRepo.js";

describe("github repo url parsing", () => {
  it("parses repo, blob, tree, raw and api contents urls", () => {
    expect(parseGithubUrl("https://github.com/ricardomaldonadomoreno/FlashCreator")).toMatchObject({ owner: "ricardomaldonadomoreno", repo: "FlashCreator", path: "README.md" });
    expect(parseGithubUrl("https://github.com/o/r/blob/main/skills/ventas.md")).toMatchObject({ owner: "o", repo: "r", ref: "main", path: "skills/ventas.md" });
    expect(parseGithubUrl("https://github.com/o/r/tree/main/skills")).toMatchObject({ ref: "main", path: "skills" });
    expect(parseGithubUrl("https://raw.githubusercontent.com/o/r/main/notas.txt")).toMatchObject({ path: "notas.txt" });
    expect(parseGithubUrl("https://api.github.com/repos/o/r/contents/docs?ref=dev")).toMatchObject({ path: "docs", ref: "dev" });
  });

  it.each([
    "http://github.com/o/r",
    "https://github.com.evil.com/o/r",
    "https://user:pass@github.com/o/r",
    "https://github.com:8443/o/r",
    "https://127.0.0.1/o/r",
    "https://example.com/o/r",
    "no es una url",
  ])("rejects unsafe or non-github urls: %s", value => {
    expect(() => parseGithubUrl(value)).toThrow();
  });

  it("only accepts readable text suffixes", () => {
    expect(isGithubTextPath("skills/ventas.MD")).toBe(true);
    expect(isGithubTextPath("notas.txt")).toBe(true);
    expect(isGithubTextPath("src/app.ts")).toBe(false);
    expect(isGithubTextPath("img/logo.png")).toBe(false);
  });

  it("detects github urls for importer routing", () => {
    expect(isGithubUrl("https://github.com/o/r/blob/main/x.md")).toBe(true);
    expect(isGithubUrl("https://example.com/x")).toBe(false);
  });
});
