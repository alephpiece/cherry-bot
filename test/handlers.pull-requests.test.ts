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
const payload = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/pull_request.opened.json"), "utf-8"));
const repo = "hiimbex/testing-things"; // Helper constant
const labelsApiUrl = `/repos/${repo}/labels`;
const configApiUrl = `/repos/${repo}/contents/.github%2Fcherry-bot.yml`;
const issuesApiUrl = `/repos/${repo}/issues/1/labels`; // PRs use issue number for labels
const filesApiUrl = `/repos/${repo}/pulls/1/files`;
const tokenApiUrl = "/app/installations/2/access_tokens";

describe("Cherry Bot - Pull Requests", () => {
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
    nock("https://api.github.com").post(tokenApiUrl).reply(200, { token: "test", permissions: { issues: "write", pull_requests: "read" } }); // Added pull_requests read permission
  });

  test("adds label based on title rule (no AI config)", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue(null);
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`rules:\n  - name: 'Feature'\n    match:\n      title: ['feature']\n    labels: ['feature']\n`).toString("base64"),
      encoding: "base64",
    });
    // Mock files API even if not used by rule, as it's called by handler
    nock("https://api.github.com").get(`${filesApiUrl}?per_page=100&page=1`).reply(200, []);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["feature"]);
      return true;
    }).reply(200);
    const customPayload = { ...payload, pull_request: { ...payload.pull_request, title: "Add feature" } };
    await probot.receive({ name: "pull_request", payload: customPayload });
    expect(aiAnalyzer.analyzeContent).not.toHaveBeenCalled();
    expect(addLabelsMock.isDone()).toBe(true);
  });

  test("adds label based on body rule (no AI config)", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue(null);
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`rules:\n  - name: 'Doc'\n    match:\n      body: ['docs']\n    labels: ['documentation']\n`).toString("base64"),
      encoding: "base64",
    });
    nock("https://api.github.com").get(`${filesApiUrl}?per_page=100&page=1`).reply(200, []);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["documentation"]);
      return true;
    }).reply(200);
    const customPayload = { ...payload, pull_request: { ...payload.pull_request, title: "Other", body: "Please update docs" } };
    await probot.receive({ name: "pull_request", payload: customPayload });
    expect(aiAnalyzer.analyzeContent).not.toHaveBeenCalled();
    expect(addLabelsMock.isDone()).toBe(true);
  });

  test("adds label based on files rule (no AI config)", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue(null);
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`rules:\n  - name: 'Doc'\n    match:\n      files: ['docs/*']\n    labels: ['documentation']\n`).toString("base64"),
      encoding: "base64",
    });
    nock("https://api.github.com").get(`${filesApiUrl}?per_page=100&page=1`).reply(200, [
      { filename: "docs/readme.md" }
    ]);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["documentation"]);
      return true;
    }).reply(200);
    // Use default payload fixture which should trigger this rule
    await probot.receive({ name: "pull_request", payload });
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
  - name: 'Docs'
    match:
      files: ['docs/*']
    labels: ['documentation']
`).toString("base64"),
      encoding: "base64",
    });
    nock("https://api.github.com").get(`${filesApiUrl}?per_page=100&page=1`).reply(200, [
      { filename: "docs/readme.md" }
    ]);
    // *** Mock the getRepoLabels API call ***
    nock("https://api.github.com").get(labelsApiUrl).reply(200, [
      { name: "documentation" }, { name: "feature" }
    ]);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      // Correct expectation: should contain both rule and AI label
      expect(body.labels).toEqual(expect.arrayContaining(["documentation", "feature"])); 
      expect(body.labels.length).toBe(2);
      return true;
    }).reply(200);
    await probot.receive({ name: "pull_request", payload }); 
    expect(aiAnalyzer.analyzeContent).toHaveBeenCalledTimes(1);
    expect(vi.mocked(aiAnalyzer.analyzeContent).mock.calls[0][2]).toEqual(["documentation", "feature"]);
    expect(addLabelsMock.isDone()).toBe(true);
  });

  test("does not add AI labels if confidence is below threshold", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue({ labels: ["feature"], confidence: 0.5 });
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(200, {
      content: Buffer.from(`
ai:
  threshold: 0.8
rules:
  - name: 'Docs'
    match:
      files: ['docs/*']
    labels: ['documentation']
`).toString("base64"),
      encoding: "base64",
    });
    nock("https://api.github.com").get(`${filesApiUrl}?per_page=100&page=1`).reply(200, [
      { filename: "docs/readme.md" }
    ]);
     // *** Mock the getRepoLabels API call ***
    nock("https://api.github.com").get(labelsApiUrl).reply(200, [
      { name: "documentation" }, { name: "feature" }
    ]);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["documentation"]); 
      return true;
    }).reply(200);
    await probot.receive({ name: "pull_request", payload });
    expect(aiAnalyzer.analyzeContent).toHaveBeenCalledTimes(1);
    expect(addLabelsMock.isDone()).toBe(true);
  });
  
  test("runs only AI if no config file found", async () => {
    vi.mocked(aiAnalyzer.analyzeContent).mockResolvedValue({ labels: ["feature"], confidence: 0.9 });
    // Mock config fetch to return 404
    nock("https://api.github.com").get(`${configApiUrl}?ref=master`).reply(404);
    // Mock files API (still called by handler even if no rules match)
    nock("https://api.github.com").get(`${filesApiUrl}?per_page=100&page=1`).reply(200, []);
    // *** Mock the getRepoLabels API call ***
    nock("https://api.github.com").get(labelsApiUrl).reply(200, [
      { name: "bug" }, { name: "feature" }
    ]);
    const addLabelsMock = nock("https://api.github.com").post(issuesApiUrl, (body: any) => {
      expect(body.labels).toEqual(["feature"]);
      return true;
    }).reply(200);
     // Use default payload but title/body won't trigger rules (as config is 404)
    await probot.receive({ name: "pull_request", payload }); 
    expect(aiAnalyzer.analyzeContent).toHaveBeenCalledTimes(1);
    expect(vi.mocked(aiAnalyzer.analyzeContent).mock.calls[0][2]).toEqual(["bug", "feature"]);
    expect(addLabelsMock.isDone()).toBe(true);
  });

  afterEach(() => {
    nock.cleanAll();
    nock.enableNetConnect();
  });
}); 