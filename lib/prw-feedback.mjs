// PRW local feedback bundle. Generating/saving never submits anything to GitHub.
import { redactSecrets, nowPlus8 } from "./prw-progress.mjs";

export const GITHUB_ISSUES_URL = "https://github.com/scrwzk2bzc-a11y/dsh-pjw/issues";
export const GITHUB_NEW_ISSUE_URL = "https://github.com/scrwzk2bzc-a11y/dsh-pjw/issues/new";
export const FEEDBACK_TYPES = Object.freeze([
  { id: "bug", label: "Bug / 故障" },
  { id: "feature", label: "功能建议" },
  { id: "usage", label: "使用问题" },
  { id: "other", label: "其他" },
]);
const LABELS = new Map(FEEDBACK_TYPES.map(t => [t.id, t.label]));
const MAX_TITLE = 200;
const MAX_TEXT = 8000;

function clean(value, max = MAX_TEXT) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
}

export function validateFeedbackInput(input) {
  const errors = [];
  if (!input || typeof input !== "object") return ["feedback must be an object"];
  if (!LABELS.has(input.type)) errors.push(`type must be one of: ${FEEDBACK_TYPES.map(t => t.id).join(", ")}`);
  if (!clean(input.title)) errors.push("title required");
  if (String(input.title ?? "").trim().length > MAX_TITLE) errors.push(`title too long (max ${MAX_TITLE})`);
  if (!clean(input.description)) errors.push("description required");
  if (String(input.description ?? "").trim().length > MAX_TEXT) errors.push(`description too long (max ${MAX_TEXT})`);
  return errors;
}

function safeJson(obj) {
  return redactSecrets(JSON.stringify(obj, null, 2));
}

/** Build a redacted Markdown bundle for a user to preview/copy/attach to an issue. */
export function buildFeedbackReport(input, context = {}) {
  const errors = validateFeedbackInput(input);
  if (errors.length) throw new Error(errors.join("; "));
  const title = clean(input.title, MAX_TITLE);
  const type = input.type;
  const label = LABELS.get(type);
  const created = nowPlus8();
  const lines = [];
  lines.push(`# PRW 用户反馈：${label}`, "");
  lines.push(`- 标题：${title}`);
  lines.push(`- 类型：${label}`);
  lines.push(`- 生成时间：${created}`);
  if (context.pluginVersion) lines.push(`- 插件版本：${context.pluginVersion}`);
  if (context.projectId) lines.push(`- 关联项目：${context.projectId}`);
  lines.push("", "## 发生了什么", "", clean(input.description, MAX_TEXT));
  if (clean(input.steps)) lines.push("", "## 复现步骤", "", clean(input.steps));
  if (clean(input.expected)) lines.push("", "## 预期结果", "", clean(input.expected));
  if (clean(input.contact)) lines.push("", "## 联系方式（用户填写，可选）", "", clean(input.contact, 500));
  if (input.includeEnv !== false && context.environment) {
    lines.push("", "## 环境（可取消勾选）", "", "````json", safeJson(context.environment), "````");
  }
  if (input.includeStatus !== false && context.projectStatus) {
    lines.push("", "## 当前项目进度摘要（可取消勾选）", "", "````json", safeJson(context.projectStatus), "````");
  }
  if (input.includeLogs !== false && Array.isArray(context.logs)) {
    lines.push("", `## 最近项目日志（可取消勾选；${context.logs.length} 条）`, "", "````json", safeJson(context.logs), "````");
  }
  lines.push("", "---", "此反馈包保存在本机，生成/保存不代表已提交。只有用户在 GitHub 页面点击提交后，内容才会公开；敏感信息请先取消日志/项目数据或不要提交公开 Issue。", "");
  const markdown = redactSecrets(lines.join("\n"));
  return { title: `[PRW 反馈] ${title}`, type, label, created, markdown };
}

export function truncateForIssue(text, max = 5000) {
  const s = String(text ?? "");
  if (s.length <= max) return s;
  return s.slice(0, max) + "\n\n…（GitHub URL 正文可能被截断；完整反馈包在本机 .dsh/feedback/，请复制完整内容后粘贴到 Issue）";
}

export function buildGitHubIssueUrl(title, markdown) {
  const u = new URL(GITHUB_NEW_ISSUE_URL);
  u.searchParams.set("title", title);
  u.searchParams.set("body", truncateForIssue(markdown));
  return u.toString();
}
