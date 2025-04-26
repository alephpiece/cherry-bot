import { Context } from "probot";
import yaml from "js-yaml";
import { CherryBotConfig } from "./types.js";

export async function loadCherryBotConfig(context: Context<any>): Promise<CherryBotConfig | null> {
  // 尝试从仓库读取配置文件
  try {
    const configPath = ".github/cherry-bot.yml";
    const configFile = await context.octokit.repos.getContent({
      owner: context.payload.repository.owner.login,
      repo: context.payload.repository.name,
      path: configPath,
      ref: context.payload.repository.default_branch,
    });
    // 兼容文件内容为base64
    const content = Buffer.from((configFile.data as any).content, "base64").toString();
    const config = yaml.load(content) as CherryBotConfig; // 类型断言
    context.log.info({ config }, "Loaded cherry-bot config");
    // TODO: 添加更严格的配置验证
    return config;
  } catch (e) {
    context.log.warn("No cherry-bot config found or failed to load.");
    return null;
  }
} 