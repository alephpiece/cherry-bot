import { Context } from "probot";
import { RepoLabelInfo } from "../types/index.js";
export async function getRepoLabels(context: Context<any>): Promise<RepoLabelInfo[]> {
    try {
      console.time(`getLabels-${context.id}`);
      const labelsResponse = await context.octokit.issues.listLabelsForRepo(
        context.repo()
      );
      console.timeEnd(`getLabels-${context.id}`);
        return labelsResponse.data.map(label => ({
            name: label.name,
            description: label.description
        }));
    } catch (error) {
      context.log.error({ error }, "Failed to fetch repository labels");
      return [];
    }
  }