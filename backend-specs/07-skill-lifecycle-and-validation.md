# 07 — Skill 生命周期与验证

## 1. Skill 的定义

Skill 保存可重复的方法，而不是对某客户或某文件的答案。Skill Version 包含输入合同、步骤、输出合同、质量检查和安全说明。执行时绑定不可变 version；不能每次自动使用 latest。

## 2. 两种生成入口

### 对话结束提取

适用于已经完成实际任务且 transcript 至少包含一条用户输入和一条成功 assistant 输出。WF-002 判断是否存在可复用流程，生成 conversation 类型 draft。用户在 Review 中编辑、批准或拒绝；只有 API-008 能保存该 draft。

### 独立生成

用户在 Skill Hub 输入描述和可选文件，通过 API-010 生成 standalone draft。文件只用于理解方法，生成器必须把实例值转换成输入变量或通用规则。用户预览/edit 后通过 API-013 保存。

两种入口使用同一 SkillSchema、sanitizer、Markdown renderer、版本表和验证标准。

## 3. 脱敏与通用化

保存前执行四层检查：

1. exact entity：conversation client/project/name、source filename、email、URL、账号编号。
2. pattern：email、电话、密钥、长数字标识、地址、个人姓名候选。
3. model critic：判断步骤是否依赖未声明的当前任务事实。
4. parameter check：每个变化值必须成为 input 或在运行时从授权 Knowledge/Source 获得。

Exact string replacement 不能作为唯一措施。发现高风险实体时拒绝保存并在 draft preview 标出位置；不能仅用 `[CLIENT]` 静默覆盖导致步骤不可用。

## 4. Markdown 渲染合同

导出文件固定结构：

```markdown
---
name: Skill name
version: 1
schema_version: "1.0"
---

# Skill name
## Purpose
## When to use
## Inputs
## Procedure
## Output contract
## Quality checks
## Safety notes
```

Markdown 是 definition 的确定性渲染：相同 canonical JSON 必须产生相同 hash 和 Markdown。导出不包含 owner email、客户名、conversation ID 或 Knowledge 正文。

## 5. 创建与版本化

- 保存 draft 创建 personal/active Skill version 1。
- owner 编辑 Skill 时从指定 base version 创建新 draft；保存产生 `latestVersion+1`。
- Version 永不 update/delete；归档 Skill 也保留历史 version 供已绑定 conversation 重现。
- 新 version 创建后 lifecycle 回 active；旧 version validation 不自动授予新 version validated。
- 名称在同 owner 的 active Skills 中不强制唯一，UI 同时显示版本和 purpose 防止混淆。

## 6. 真正执行

API-003 同时接收并验证 skillId/skillVersionId。首次消息前创建 skill run，input fingerprint 为规范化首条用户消息、source content hashes、scope 的 SHA-256；不包含用户/客户 ID。

AI prompt 必须注入：version/hash、purpose、inputs、按顺序 steps、output contract、quality checks。每一步需要的 Knowledge/Source 由当前 conversation 权限检索，不能复用来源任务的上下文。输出完成后运行 deterministic quality checks，将结果存入 skill run。

如果必需 input 缺失，首轮 clarification 必须围绕缺失输入；不能假装执行。SkillSchema 与当前 runtime 不兼容时返回 `SKILL_VERSION_UNSUPPORTED`，不自动降级成普通 chat。

## 7. Validation

一个可发布 validation 必须满足：

- validation conversation 不是生成 Skill 的 conversation。
- input fingerprint 与来源和已有 passed validation 均不同。
- conversation 确实绑定该 immutable version。
- Skill run completed，所有 required deterministic checks passed。
- judge checks 总分 ≥80，且没有安全、事实或输出合同硬失败。
- validation result 有 operation、model calls、checks 和 reviewer trace。

用户可在任务完成后点击 “Validate this Skill run”；系统不得使用人工伪造的成功标志。Failed validation 不删除 Skill，UI 展示失败检查；修改方法需创建新 version。

## 8. 组织发布

发布前服务端重新验证：调用者 admin；目标为 latest version；至少一个 passed validation；Skill 未归档；sanitizer 对 latest definition 通过；没有 open high-risk governance finding。成功后 visibility=organization、lifecycle=validated，并写 `skill.published` 审计。

Unpublish 后 owner 仍可使用；其他用户已存在的固定 conversation 可继续历史读取，但不能发送新消息，除非 admin 恢复发布或复制为获授权的个人 Skill。这样避免撤回后继续产生新组织输出。

## 9. Preview 所需数据

Skill preview 必须展示 name、purpose、whenToUse、inputs、steps、output contract、quality checks、version、creator、visibility、validation status、来源类型和 sanitization status。Preview 不触发模型调用；编辑后使用服务端渲染结果，前端不自行推导 Markdown。

## 10. 验收

Golden path 必须用两个不同输入证明第二次任务加载了固定 definition；model call 与 skill run 均指向 version；删除来源 task 不破坏已保存通用 definition；客户名扫描通过；未验证发布被拒绝；修改后旧验证不能发布新 version。

