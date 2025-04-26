# Checklist: 通过评论指令触发标签和工作流

## 1. 监听评论事件
- [x] 在 `src/handlers/` 下的 `issues.ts` 和 `pull-requests.ts` 中，监听 `issue_comment.created`、`issue_comment.edited` 事件。

## 2. 解析评论内容
- [x] 编写或复用工具函数，检测评论内容是否以 `/` 开头（如 `/lgtm`、`/ci` 等）。
- [ ] 支持多种指令（可扩展），如 `/lgtm`、`/ok-to-test`、`/approve` 等。

## 3. 校验用户权限
- [x] 检查评论用户是否为仓库的 maintainer、collaborator 或有权限的 reviewer。

## 4. 执行指令对应操作
- [x] `/lgtm`：为 PR 添加 `lgtm` 标签。
- [x] `/ok-to-test`：为 PR 添加 `ok-to-test` 或 `ci` 标签，或触发 CI 工作流。
- [ ] 其他自定义指令：根据需求扩展。

## 5. 添加标签
- [ ] 使用 `src/labels/manager.ts` 提供的标签管理逻辑，为对应的 issue/PR 添加标签。

## 6. 触发工作流
- [ ] 通过添加特定标签或直接调用 GitHub API，触发对应的 CI/CD 或其他工作流。

## 7. 测试
- [ ] 针对不同指令、不同用户权限、不同场景编写测试用例，确保流程稳定。 