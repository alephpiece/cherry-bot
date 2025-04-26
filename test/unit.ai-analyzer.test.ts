import { describe, test, expect, vi, beforeEach } from "vitest";
import { analyzeContent } from "../src/ai/analyzer.js";
import * as aiClient from "../src/ai/client.js";
import { RepoLabelInfo } from "../src/types/index.js";

// Mock the AI client functions
vi.mock("../src/ai/client.js", () => ({
  getCompletion: vi.fn(),
  isAIEnabled: vi.fn(() => true), // Assume AI is enabled for these tests
}));

describe("AI Analyzer", () => {
  const availableLabels: RepoLabelInfo[] = [
    { name: "bug", description: "Something isn't working" },
    { name: "feature", description: "New feature or request" },
    { name: "documentation", description: "Improvements or clarifications to documentation" },
    { name: "triage", description: "Issues that need to be triaged" },
  ];

  beforeEach(() => {
    // Reset mocks before each test
    vi.clearAllMocks();
    vi.mocked(aiClient.isAIEnabled).mockReturnValue(true);
  });

  test("should return suggested labels and confidence from AI response", async () => {
    const mockResponse = "bug, triage";
    vi.mocked(aiClient.getCompletion).mockResolvedValue(mockResponse);

    const result = await analyzeContent("Fix critical bug", "This fixes a crash", availableLabels);

    expect(aiClient.getCompletion).toHaveBeenCalledTimes(1);
    expect(result).not.toBeNull();
    expect(result?.labels).toEqual(["bug", "triage"]);
    expect(result?.confidence).toBeGreaterThan(0);
  });

  test("should handle empty AI response", async () => {
    const mockResponse = "";
    vi.mocked(aiClient.getCompletion).mockResolvedValue(mockResponse);

    const result = await analyzeContent("Just a question", "How does this work?", availableLabels);

    expect(result?.labels).toEqual([]);
    expect(result?.confidence).toBe(0.0);
  });

  test("should handle null AI response", async () => {
    vi.mocked(aiClient.getCompletion).mockResolvedValue(null);

    const result = await analyzeContent("Another question", "...", availableLabels);

    expect(result?.labels).toEqual([]);
    expect(result?.confidence).toBe(0.0);
  });

  test("should filter labels not in the available list", async () => {
    const mockResponse = "bug, enhancement, invalid-label";
    vi.mocked(aiClient.getCompletion).mockResolvedValue(mockResponse);

    const result = await analyzeContent("Fix bug and enhance", "...", availableLabels);

    expect(result?.labels).toEqual(["bug"]); // 'enhancement' and 'invalid-label' are filtered out
    expect(result?.confidence).toBeGreaterThan(0); // Confidence might still be based on initial suggestion
  });

  test("should return null if AI is disabled", async () => {
    vi.mocked(aiClient.isAIEnabled).mockReturnValue(false);

    const result = await analyzeContent("Test Title", "Test Body", availableLabels);

    expect(aiClient.getCompletion).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });
}); 