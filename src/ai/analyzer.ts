import { getCompletion, isAIEnabled } from "./client.js";
import { RepoLabelInfo } from "../types/index.js";

// 简单的置信度计算（基于返回标签数量等，可后续优化）
function calculateConfidence(suggestedLabels: string[]): number {
  return suggestedLabels.length > 0 ? 0.85 : 0.0; // 示例置信度
}

// 解析AI返回的标签字符串（假设返回逗号分隔的标签）
function parseLabels(responseText: string | null): string[] {
  if (!responseText) return [];
  return responseText.split(',').map(label => label.trim()).filter(label => label !== '');
}

export async function analyzeContent(title: string, body: string | null, availableLabels: RepoLabelInfo[]): Promise<{ labels: string[], confidence: number } | null> {
  if (!isAIEnabled() || availableLabels.length === 0) {
    return null;
  }

  // Format labels with descriptions for the prompt
  const formattedLabels = availableLabels
    .map(l => `- ${l.name}: ${l.description || 'No description'}`)
    .join('\n');

  const prompt = `Given the following GitHub issue/PR title and body, select the most relevant labels from the available list.
Only choose labels that are highly relevant based on both their name and description.
If none of the labels are appropriate, return an empty string.
Respond ONLY with a comma-separated list of label names, and do not include any explanations or extra text.

Available Labels:
${formattedLabels}

Title: ${title}
Body: ${body || ''}

Example:
If the title is "Fix login bug" and the available labels are:
bug: Something isn't working
enhancement: New feature or request
Then the response should be: bug

Suggested Labels:`;

  const responseText = await getCompletion(prompt);
  const suggestedLabels = parseLabels(responseText);
  const confidence = calculateConfidence(suggestedLabels);

  // Extract valid label names from the available labels info
  const validLabelNames = availableLabels.map(l => l.name);
  
  // 过滤掉不在可用列表中的标签 (based on name)
  const validSuggestedLabels = suggestedLabels.filter(label => validLabelNames.includes(label));

  return {
    labels: validSuggestedLabels,
    confidence,
  };
} 