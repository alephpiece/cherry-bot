import { describe, test, expect } from "vitest";

// 假设matchLabelsByRules函数已导出，或可复制其实现
function minimatchAny(file: string, patterns: string[]): boolean {
  return patterns.some(pattern => {
    if (pattern.endsWith("/*")) {
      return file.startsWith(pattern.slice(0, -1));
    }
    if (pattern.startsWith("*")) {
      return file.endsWith(pattern.slice(1));
    }
    return file === pattern;
  });
}

function matchLabelsByRules(obj: any, config: any, changedFiles: string[] = []): string[] {
  if (!config || !config.rules) return [];
  const labels: string[] = [];
  for (const rule of config.rules) {
    let matched = false;
    if (rule.match && rule.match.title && obj.title) {
      for (const kw of rule.match.title) {
        if (obj.title.toLowerCase().includes(kw.toLowerCase())) {
          matched = true;
          break;
        }
      }
    }
    if (!matched && rule.match && rule.match.body && obj.body) {
      for (const kw of rule.match.body) {
        if (obj.body.toLowerCase().includes(kw.toLowerCase())) {
          matched = true;
          break;
        }
      }
    }
    if (!matched && rule.match && rule.match.files && changedFiles.length > 0) {
      if (changedFiles.some(f => minimatchAny(f, rule.match.files))) {
        matched = true;
      }
    }
    if (matched && rule.labels) {
      labels.push(...rule.labels);
    }
  }
  return Array.from(new Set(labels));
}

describe("rules matcher", () => {
  const config = {
    rules: [
      { name: "Bug", match: { title: ["bug"] }, labels: ["bug"] },
      { name: "Doc", match: { body: ["docs"] }, labels: ["documentation"] },
      { name: "Files", match: { files: ["docs/*"] }, labels: ["documentation"] },
    ]
  };

  test("match by title", () => {
    const obj = { title: "bug found", body: "" };
    expect(matchLabelsByRules(obj, config)).toContain("bug");
  });

  test("match by body", () => {
    const obj = { title: "other", body: "please update docs" };
    expect(matchLabelsByRules(obj, config)).toContain("documentation");
  });

  test("match by files", () => {
    const obj = { title: "other", body: "" };
    expect(matchLabelsByRules(obj, config, ["docs/readme.md"]).includes("documentation")).toBe(true);
  });

  test("no match", () => {
    const obj = { title: "other", body: "nothing special" };
    expect(matchLabelsByRules(obj, config)).toEqual([]);
  });
}); 