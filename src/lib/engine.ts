// 课堂引擎：只做理解指令与评判作答，所有课程内容都从课程库传进来（引擎与内容分离）
export type AssetType = "animation" | "video" | "audio" | "image" | "script" | "exercise" | "experiment" | "concept";
export type Intent = "WAKE" | "PLAY_ASSET" | "SHOW_EXERCISE" | "OPEN_EXPERIMENT" | "START_ANSWER" | "JUDGE" | "STOP" | "UNKNOWN";

export const typeLabel: Record<AssetType, string> = {
  animation: "动画", video: "视频", audio: "音频", image: "图片", script: "逐字稿",
  exercise: "练习题", experiment: "实验模块", concept: "概念解释",
};
export const intentLabel: Record<Exclude<Intent, "UNKNOWN">, string> = {
  WAKE: "唤醒助教", STOP: "回到待机", OPEN_EXPERIMENT: "打开实验", SHOW_EXERCISE: "调出练习题",
  START_ANSWER: "开始作答", JUDGE: "评判作答", PLAY_ASSET: "展示课件",
};

export interface EAsset {
  id: string; code: string; type: string; title: string;
  aliases: string[]; triggers: string[]; content: string; storage_path: string | null;
}
export interface EVocab { phrase: string; intent: string; keywords: string[] }
export interface EQuestion { id: string; text: string; options: string[]; answer: string; concept_code: string | null }
export interface ERubric {
  score_correct: number; score_wrong: number; pass_threshold: number;
  feedback_correct: string; feedback_wrong: string;
}

const MEDIA = ["animation", "video", "audio", "image"];
/** 媒体类课件既没有上传文件、也不是内置动画时，视为缺失 */
export function isMissing(a: Pick<EAsset, "type" | "storage_path" | "content">) {
  return MEDIA.includes(a.type) && !a.storage_path && !a.content.startsWith("builtin:");
}

// 口语归一：去空白标点、中文数字转阿拉伯数字（“九”→“9”）
const CN: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9" };
export function normalize(text: string) {
  return text.toLowerCase().replace(/[\s，。,.!！？?、“”"：:；;·]/g, "").replace(/[一二三四五六七八九]/g, (c) => CN[c]!);
}

const CONTROL: Intent[] = ["WAKE", "STOP", "START_ANSWER", "JUDGE"];
const intentForType = (type: string): Intent => (type === "exercise" ? "SHOW_EXERCISE" : type === "experiment" ? "OPEN_EXPERIMENT" : "PLAY_ASSET");
const typesForIntent = (i: Intent) => (a: EAsset) =>
  i === "SHOW_EXERCISE" ? a.type === "exercise" : i === "OPEN_EXPERIMENT" ? a.type === "experiment" : a.type !== "exercise" && a.type !== "experiment";

function bestPhrase<T>(t: string, items: T[], phrases: (x: T) => string[]) {
  let best: { item: T; phrase: string; len: number } | undefined;
  for (const item of items)
    for (const p of phrases(item)) {
      const n = normalize(p);
      if (n && t.includes(n) && (!best || n.length > best.len)) best = { item, phrase: p, len: n.length };
    }
  return best;
}

export function matchIntent<A extends EAsset>(text: string, vocab: EVocab[], assets: A[]): { intent: Intent; asset?: A | undefined; matched?: string | undefined } {
  const t = normalize(text);
  if (!t) return { intent: "UNKNOWN" };
  // 1. 控制类口令优先（唤醒、停止、作答、评判）
  for (const v of vocab) {
    if (!CONTROL.includes(v.intent as Intent)) continue;
    const k = v.keywords.find((k) => normalize(k) && t.includes(normalize(k)));
    if (k) return { intent: v.intent as Intent, matched: k };
  }
  // 2. 课件自己的触发短语（老师新配的口令立即生效）
  const trig = bestPhrase(t, assets, (a) => a.triggers);
  if (trig) return { intent: intentForType(trig.item.type), asset: trig.item, matched: trig.phrase };
  // 3. 词表里的意图关键词 + 别名匹配
  for (const v of vocab) {
    if (CONTROL.includes(v.intent as Intent)) continue;
    const k = v.keywords.find((k) => normalize(k) && t.includes(normalize(k)));
    if (!k) continue;
    const intent = v.intent as Intent;
    const pool = assets.filter(typesForIntent(intent));
    const hit = bestPhrase(t, pool, (a) => [...a.aliases, a.title]);
    const asset = hit?.item ?? pool.find((a) => a.type === "animation") ?? pool[0];
    return { intent: asset ? intentForType(asset.type) : intent, asset, matched: k };
  }
  return { intent: "UNKNOWN" };
}

// 选择题：从口语中提取每题答案，如“第一题选A，第二题B，三C”或“ABC”
export function extractChoices(text: string, n: number): (string | null)[] {
  const t = normalize(text).toUpperCase();
  const out: (string | null)[] = Array(n).fill(null);
  const re = /(?:第)?([1-9])(?:题)?(?:选|是|答)?([A-F])/g;
  let m: RegExpExecArray | null, found = false;
  while ((m = re.exec(t))) { const i = Number(m[1]) - 1; if (i < n) { out[i] = m[2]!; found = true; } }
  if (!found) (t.match(/[A-F]/g) ?? []).slice(0, n).forEach((l, i) => (out[i] = l));
  return out;
}

const fill = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

export function judgeChoices(text: string, questions: EQuestion[], concepts: Pick<EAsset, "code" | "content">[], rubric: ERubric) {
  const picks = extractChoices(text, questions.length);
  const items = questions.map((q, i) => {
    const pick = picks[i] ?? null;
    const answer = q.answer.trim().toUpperCase();
    const ok = pick === answer;
    const explanation = concepts.find((c) => c.code === q.concept_code)?.content ?? "";
    const feedback = fill(ok ? rubric.feedback_correct : rubric.feedback_wrong, { answer, explanation });
    return { q, pick, ok, score: ok ? rubric.score_correct : rubric.score_wrong, feedback };
  });
  const score = items.length ? Math.round(items.reduce((s, x) => s + x.score, 0) / items.length) : 0;
  return { items, score, pass: score >= rubric.pass_threshold, comment: `答对 ${items.filter((x) => x.ok).length} / ${items.length} 题` };
}
export type ChoiceResult = ReturnType<typeof judgeChoices>;

export function parseOrder(content: string) {
  return content.split(/[,，、→>\n]/).map((s) => s.trim()).filter(Boolean);
}

export function judgeOrder(student: string[], correct: string[], rubric: ERubric) {
  const ok = student.join("|") === correct.join("|");
  const comment = fill(ok ? rubric.feedback_correct : rubric.feedback_wrong, { correct: correct.join(" → "), student: student.join(" → ") });
  return { ok, score: ok ? rubric.score_correct : rubric.score_wrong, comment };
}
