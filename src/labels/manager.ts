import { Context } from "probot";

export async function addLabels(context: Context<any>, labels: string[]) {
  const issueOrPr = context.payload.issue || context.payload.pull_request;
  if (!issueOrPr) return;
  await context.octokit.issues.addLabels({
    owner: context.payload.repository.owner.login,
    repo: context.payload.repository.name,
    issue_number: issueOrPr.number,
    labels,
  });
  context.log.info({ labels }, "Added labels to issue/PR");
} 