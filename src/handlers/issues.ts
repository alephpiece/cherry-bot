import { Probot, Context } from "probot";
import { loadCherryBotConfig } from "../config/loader.js";
import { addLabels } from "../labels/manager.js";
import { analyzeContent } from "../ai/analyzer.js";
import { CherryBotConfig } from "../config/types.js";
import { getRepoLabels } from "../util/index.js";

function matchLabelsByRules(issue: any, config: CherryBotConfig): string[] {
  if (!config || !config.rules) return [];
  const labels: string[] = [];
  for (const rule of config.rules) {
    let matched = false;
    // 标题匹配
    if (rule.match?.title && issue.title) {
      for (const kw of rule.match.title) {
        if (issue.title.toLowerCase().includes(kw.toLowerCase())) {
          matched = true;
          break;
        }
      }
    }
    // body匹配
    if (!matched && rule.match?.body && issue.body) {
      for (const kw of rule.match.body) {
        if (issue.body.toLowerCase().includes(kw.toLowerCase())) {
          matched = true;
          break;
        }
      }
    }
    if (matched && rule.labels) {
      labels.push(...rule.labels);
    }
  }
  return Array.from(new Set(labels));
}

export function registerIssueHandlers(app: Probot) {
  app.on(["issues.opened", "issues.edited"], async (context: Context<"issues.opened" | "issues.edited">) => {
    console.time(`issue-${context.id}`);
    const issue = context.payload.issue;
    context.log.info({ issue }, `Received issue event: ${context.name}`);
    
    console.time(`issue-${context.id}-config`);
    const config = await loadCherryBotConfig(context);
    console.timeEnd(`issue-${context.id}-config`);
    // Config is optional now for basic AI labeling, but rules require it.
    // If only AI is used, config might be null but we still fetch labels.

    let finalLabels: string[] = [];

    // 1. 规则匹配 (Requires config)
    if (config) {
      console.time(`issue-${context.id}-rules`);
      const ruleLabels = matchLabelsByRules(issue, config);
      console.timeEnd(`issue-${context.id}-rules`);
      finalLabels.push(...ruleLabels);
    }

    // 2. AI 分析 (Fetch labels dynamically)
    // Check if AI config exists OR if no config exists at all (allow AI by default if key is set)
    if (config?.ai || !config) {
      console.time(`issue-${context.id}-ai`);
      // Fetch labels from GitHub API
      const availableLabels = await getRepoLabels(context);
      if (availableLabels.length > 0) {
        const aiResult = await analyzeContent(issue.title, issue.body, availableLabels);
        if (aiResult && aiResult.confidence >= (config?.ai?.threshold ?? 0.8)) { 
          context.log.info({ aiLabels: aiResult.labels, confidence: aiResult.confidence }, "AI suggested labels");
          finalLabels.push(...aiResult.labels);
        }
      } else {
        context.log.warn("No labels found in repository, skipping AI analysis.");
      }
      console.timeEnd(`issue-${context.id}-ai`);
    }

    // 3. 合并并去重标签
    finalLabels = Array.from(new Set(finalLabels));

    // 4. 添加标签
    if (finalLabels.length > 0) {
      console.time(`issue-${context.id}-addLabels`);
      await addLabels(context, finalLabels);
      console.timeEnd(`issue-${context.id}-addLabels`);
    }
    
    console.timeEnd(`issue-${context.id}`);
  });
} 