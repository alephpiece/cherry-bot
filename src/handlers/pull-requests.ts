import { Probot, Context } from "probot";
import { loadCherryBotConfig } from "../config/loader.js";
import { addLabels } from "../labels/manager.js";
import { analyzeContent } from "../ai/analyzer.js";
import { CherryBotConfig } from "../config/types.js";
import { getRepoLabels } from "../util/index.js";

// --- Command Configuration ---
interface CommandConfig {
  command: string;
  requiredPermission: string[]; // Permissions required to run the command
  labelsToAdd: string[]; // Labels to add when the command is executed
  description?: string; // Optional description for help messages later
}

const COMMAND_CONFIG: CommandConfig[] = [
  {
    command: 'lgtm',
    requiredPermission: ['admin', 'maintain', 'write'],
    labelsToAdd: ['lgtm'],
    description: "Adds the 'lgtm' label to the pull request.",
  },
  {
    command: 'ok-to-test', // Alias for /ci
    requiredPermission: ['admin', 'maintain', 'write'],
    labelsToAdd: ['ok-to-test'],
    description: "Adds the 'ok-to-test' label to the pull request.",
  },
  // Add more commands here
];
// --- End Command Configuration ---

function minimatchAny(file: string, patterns: string[]): boolean {
  // 简单实现：支持*通配符（如docs/*、*.md）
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

async function getChangedFiles(context: Context<any>): Promise<string[]> {
  const pr = context.payload.pull_request;
  const { owner, name: repo } = context.payload.repository;
  const prNumber = pr.number;
  const files: string[] = [];
  let page = 1;
  while (true) {
    const res = await context.octokit.pulls.listFiles({
      owner: owner.login,
      repo,
      pull_number: prNumber,
      per_page: 100,
      page,
    });
    if (res.data.length === 0) break;
    files.push(...res.data.map(f => f.filename));
    if (res.data.length < 100) break;
    page++;
  }
  return files;
}

async function matchLabelsByRules(pr: any, config: CherryBotConfig, context: Context<any>): Promise<string[]> {
  if (!config || !config.rules) return [];
  const labels: string[] = [];
  const changedFiles = await getChangedFiles(context);
  for (const rule of config.rules) {
    let matched = false;
    // 标题匹配
    if (rule.match?.title && pr.title) {
      for (const kw of rule.match.title) {
        if (pr.title.toLowerCase().includes(kw.toLowerCase())) {
          matched = true;
          break;
        }
      }
    }
    // body匹配
    if (!matched && rule.match?.body && pr.body) {
      for (const kw of rule.match.body) {
        if (pr.body.toLowerCase().includes(kw.toLowerCase())) {
          matched = true;
          break;
        }
      }
    }
    // files匹配
    if (!matched && rule.match?.files && changedFiles.length > 0) {
      const filesToMatch = rule.match.files;
      if (filesToMatch && changedFiles.some(f => minimatchAny(f, filesToMatch))) {
        matched = true;
      }
    }
    if (matched && rule.labels) {
      labels.push(...rule.labels);
    }
  }
  return Array.from(new Set(labels));
}

export function registerPullRequestHandlers(app: Probot) {
  app.on([
    "pull_request.opened",
    "pull_request.edited",
    "pull_request.synchronize"
  ], async (context: Context<
    "pull_request.opened" | "pull_request.edited" | "pull_request.synchronize"
  >) => {
    console.time(`pr-${context.id}`);
    const pr = context.payload.pull_request;
    context.log.info({ pr }, `Received pull request event: ${context.name}`);
    
    console.time(`pr-${context.id}-config`);
    const config = await loadCherryBotConfig(context);
    console.timeEnd(`pr-${context.id}-config`);
    // Config is optional now for basic AI labeling, but rules require it.

    let finalLabels: string[] = [];

    // 1. 规则匹配 (Requires config)
    if (config) {
      console.time(`pr-${context.id}-rules`);
      const ruleLabels = await matchLabelsByRules(pr, config, context);
      console.timeEnd(`pr-${context.id}-rules`);
      finalLabels.push(...ruleLabels);
    }

    // 2. AI 分析 (Fetch labels dynamically)
    if (config?.ai || !config) {
      console.time(`pr-${context.id}-ai`);
      // Fetch labels from GitHub API
      const availableLabels = await getRepoLabels(context);
       if (availableLabels.length > 0) {
        const aiResult = await analyzeContent(pr.title, pr.body, availableLabels);
        if (aiResult && aiResult.confidence >= (config?.ai?.threshold ?? 0.8)) { 
          context.log.info({ aiLabels: aiResult.labels, confidence: aiResult.confidence }, "AI suggested labels");
          finalLabels.push(...aiResult.labels);
        }
      } else {
        context.log.warn("No labels found in repository, skipping AI analysis.");
      }
      console.timeEnd(`pr-${context.id}-ai`);
    }

    // 3. 合并并去重标签
    finalLabels = Array.from(new Set(finalLabels));

    // 4. 添加标签
    if (finalLabels.length > 0) {
      console.time(`pr-${context.id}-addLabels`);
      await addLabels(context, finalLabels);
      console.timeEnd(`pr-${context.id}-addLabels`);
    }
    
    console.timeEnd(`pr-${context.id}`);
  });

  // Refactored: Listen for PR comments and handle commands using table-driven approach
  app.on(["issue_comment.created", "issue_comment.edited"], async (context) => {
    const commentPayload = context.payload.comment;
    const issuePayload = context.payload.issue;
    const repoPayload = context.payload.repository;
    
    // Only process comments on Pull Requests
    if (!issuePayload.pull_request) return;

    const commentBody = commentPayload.body.trim();

    // Only process comments starting with '/'
    if (!commentBody.startsWith('/')) {
      context.log.info({ comment: commentPayload.id, issue: issuePayload.number }, "Received PR comment (not a command)");
      return;
    }

    const commandParts = commentBody.substring(1).split(' ');
    const commandName = commandParts[0].toLowerCase();
    // const args = commandParts.slice(1); // Keep args for future use
    const commentUser = commentPayload.user.login;
    const owner = repoPayload.owner.login;
    const repoName = repoPayload.name;

    let replyMessage = "";

    // Find the command configuration in the table
    const commandConfig = COMMAND_CONFIG.find(c => c.command === commandName);

    if (!commandConfig) {
      replyMessage = `Command \`/${commandName}\` is not recognized.`;
      context.log.warn({ command: commandName, user: commentUser }, "Unknown command received");
    } else {
      try {
        // Check user permission
        const { data: permissionData } = await context.octokit.repos.getCollaboratorPermissionLevel({
          owner,
          repo: repoName,
          username: commentUser,
        });
        const userPermission = permissionData.permission; // e.g., 'admin', 'maintain', 'write', 'read', 'none'

        // Verify if the user's permission is sufficient
        const hasPermission = commandConfig.requiredPermission.includes(userPermission);

        if (hasPermission) {
          context.log.info({ command: commandName, user: commentUser, permission: userPermission }, `User has permission to run command`);

          const labelsToAdd = commandConfig.labelsToAdd;

          if (labelsToAdd.length > 0) {
            try {
              await addLabels(context, labelsToAdd);
              context.log.info({ labelsToAdd, command: commandName }, "Successfully added labels via command.");
              replyMessage = `Command \`/${commandName}\` executed: Label(s) '${labelsToAdd.join("', '")}' added.`;
            } catch (labelError) {
              context.log.error({ labelError, labelsToAdd, command: commandName }, "Error adding labels via command");
              replyMessage = `Error executing command \`/${commandName}\`: Could not add labels.`;
            }
          } else {
            // Handle commands that might not add labels in the future
             replyMessage = `Command \`/${commandName}\` executed.`; 
             context.log.info({ command: commandName }, "Command executed (no labels to add).");
          }
        } else {
          // Permission denied
          replyMessage = `User @${commentUser} does not have sufficient permission (\`${userPermission}\`) to run command \`/${commandName}\`. Required: \`${commandConfig.requiredPermission.join(' or ')}\`.`;
          context.log.warn({ command: commandName, user: commentUser, required: commandConfig.requiredPermission, actual: userPermission }, `Permission denied`);
        }
      } catch (error) {
        context.log.error({ error, user: commentUser, command: commandName }, "Error processing command or checking permission");
        replyMessage = `An error occurred while processing command \`/${commandName}\`.`;
      }
    }

    // Reply to the comment if a message was generated
    if (replyMessage) {
      try {
        const replyComment = context.issue({ body: replyMessage });
        await context.octokit.issues.createComment(replyComment);
      } catch (replyError) {
        context.log.error({ replyError, command: commandName }, "Error creating reply comment");
      }
    }
  });
} 