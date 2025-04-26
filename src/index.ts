import { Probot } from "probot";
import { registerIssueHandlers } from "./handlers/issues.js";
import { registerPullRequestHandlers } from "./handlers/pull-requests.js";

export default (app: Probot) => {
  registerIssueHandlers(app);
  registerPullRequestHandlers(app);
  // For more information on building apps:
  // https://probot.github.io/docs/

  // To get your app running against GitHub, see:
  // https://probot.github.io/docs/development/
};
