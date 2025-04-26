import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import nock from "nock";
import { Probot, ProbotOctokit } from "probot";
import myProbotApp from "../src/index.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as aiAnalyzer from "../src/ai/analyzer.js"; 

// Mock the AI analyzer function *before* describe block
vi.mock("../src/ai/analyzer.js", () => ({
  analyzeContent: vi.fn(),
}));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const privateKey = fs.readFileSync(path.join(__dirname, "fixtures/mock-cert.pem"), "utf-8");
const payload = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/issues.opened.json"), "utf-8"));
const repo = "hiimbex/testing-things"; // Helper constant
const labelsApiUrl = `/repos/${repo}/labels`;
const configApiUrl = `/repos/${repo}/contents/.github%2Fcherry-bot.yml`;
const issuesApiUrl = `/repos/${repo}/issues/1/labels`;
const tokenApiUrl = "/app/installations/2/access_tokens";

describe("Cherry Bot - Issues", () => {
  let probot: any;

  beforeEach(() => {
    // Reset mocks before each test
    vi.clearAllMocks(); 
    nock.disableNetConnect();
    probot = new Probot({
      appId: 123,
      privateKey,
      Octokit: ProbotOctokit.defaults({ retry: { enabled: false }, throttle: { enabled: false } }),
    });
    // Load app *after* mocks are cleared/set up
    probot.load(myProbotApp);
    // Mock token request globally for all tests in this suite if needed
    nock("https://api.github.com").post(tokenApiUrl).reply(200, { token: "test", permissions: { issues: "write" } });
  });

  test("adds label based on title rule (no AI config)", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue(null);
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`rules:\n  - name: 'Bug'\n    match:\n      title: ['bug']\n    labels: ['bug']\n`).toString("base64"),
      encoding: "base64",
    });
    // No need to mock getRepoLabels as AI section in config is missing
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["bug"]);
      return true;
    }).reply(200);
    const customPayload = { ...payload, issue: { ...payload.issue, title: "This is a bug report" } };
    await probot.receive({ name: "issues", payload: customPayload });
    expect(aiAnalyzer.analyzeContent).not.toHaveBeenCalled();
    expect(addLabelsMock.isDone()).toBe(true);
  });

  test("adds label based on body rule (no AI config)", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue(null);
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`rules:\n  - name: 'Doc'\n    match:\n      body: ['docs']\n    labels: ['documentation']\n`).toString("base64"),
      encoding: "base64",
    });
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["documentation"]);
      return true;
    }).reply(200);
    const customPayload = { ...payload, issue: { ...payload.issue, title: "Other", body: "Please update docs" } };
    await probot.receive({ name: "issues", payload: customPayload });
    expect(aiAnalyzer.analyzeContent).not.toHaveBeenCalled();
    expect(addLabelsMock.isDone()).toBe(true);
  });

  test("adds labels from rules AND AI analysis", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue({ labels: ["feature"], confidence: 0.9 });
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`
ai:
  threshold: 0.8
rules:
  - name: 'Bug'
    match:
      title: ['bug']
    labels: ['bug']
`).toString("base64"),
      encoding: "base64",
    });
    // *** Mock the getRepoLabels API call ***
    nock("https://api.github.com").get(labelsApiUrl).reply(200, [
      { name: "bug" }, { name: "feature" }, { name: "documentation" }
    ]);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(expect.arrayContaining(["bug", "feature"]));
      expect(body.labels.length).toBe(2);
      return true;
    }).reply(200);
    const customPayload = { ...payload, issue: { ...payload.issue, title: "This new feature has a bug" } };
    await probot.receive({ name: "issues", payload: customPayload });
    expect(aiAnalyzer.analyzeContent).toHaveBeenCalledTimes(1);
    // Check available labels passed to AI
    expect(vi.mocked(aiAnalyzer.analyzeContent).mock.calls[0][2]).toEqual(["bug", "feature", "documentation"]);
    expect(addLabelsMock.isDone()).toBe(true);
  });

  test("does not add AI labels if confidence is below threshold", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue({ labels: ["feature"], confidence: 0.5 });
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`
ai:
  threshold: 0.8
rules:
  - name: 'Bug'
    match:
      title: ['bug']
    labels: ['bug']
`).toString("base64"),
      encoding: "base64",
    });
    // *** Mock the getRepoLabels API call ***
    nock("https://api.github.com").get(labelsApiUrl).reply(200, [
      { name: "bug" }, { name: "feature" }
    ]);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["bug"]);
      return true;
    }).reply(200);
    const customPayload = { ...payload, issue: { ...payload.issue, title: "This new feature has a bug" } };
    await probot.receive({ name: "issues", payload: customPayload });
    expect(aiAnalyzer.analyzeContent).toHaveBeenCalledTimes(1);
    expect(addLabelsMock.isDone()).toBe(true);
  });
  
  test("runs only AI if no config file found", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue({ labels: ["documentation"], confidence: 0.9 });
    // Mock config fetch to return 404
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(404);
     // *** Mock the getRepoLabels API call ***
    nock("https://api.github.com").get(labelsApiUrl).reply(200, [
      { name: "bug" }, { name: "documentation" }
    ]);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["documentation"]);
      return true;
    }).reply(200);
    const customPayload = { ...payload, issue: { ...payload.issue, title: "Update docs", body:"..." } };
    await probot.receive({ name: "issues", payload: customPayload });
    expect(aiAnalyzer.analyzeContent).toHaveBeenCalledTimes(1);
    expect(vi.mocked(aiAnalyzer.analyzeContent).mock.calls[0][2]).toEqual(["bug", "documentation"]);
    expect(addLabelsMock.isDone()).toBe(true);
  });

  afterEach(() => {
    nock.cleanAll();
    nock.enableNetConnect();
  });
}); 