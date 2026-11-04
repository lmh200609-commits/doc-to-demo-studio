// 课堂引擎：只做理解指令、状态判断与评判作答。所有课程内容都从课程库作为参数传入（引擎与内容分离）
export type AssetType = "animation" | "video" | "audio" | "image" | "script" | "exercise" | "experiment" | "concept";
export type Intent =
  | "WAKE" | "STOP" | "CONFIRM" | "NEXT" | "PREV" | "REPEAT"
  | "PLAY_ASSET" | "SHOW_EXERCISE" | "OPEN_EXPERIMENT" | "START_ANSWER" | "JUDGE" | "UNKNOWN";

export const typeLabel: Record<AssetType, string> = {
  script: "讲解稿", concept: "概念解释", animation: "动画", video: "视频", audio: "音频", image: "图片",
  exercise: "练习题组", experiment: "实验",
};
export const intentLabel: Record<Exclude<Intent, "UNKNOWN">, string> = {
  WAKE: "唤醒助教", STOP: "停止，回到待机", CONFIRM: "确认执行", NEXT: "下一个环节", PREV: "上一个环节",
  REPEAT: "再放一遍", OPEN_EXPERIMENT: "打开实验", SHOW_EXERCISE: "调出练习题",
  START_ANSWER: "开始听作答", JUDGE: "作答结束并评判", PLAY_ASSET: "展示课件",
};

export interface EAsset {
  id: string; code: string; type: string; title: string;
  aliases: string[]; triggers: string[]; content: string; storage_path: string | null;
  page_url?: string | null; related_codes?: string[]; misconceptions?: string;
}
export interface EVocab { phrase: string; intent: string; keywords: string[] }
export interface EQuestion { id: string; text: string; options: string[]; answer: string; concept_code: string | null }
export interface ERubric {
  score_correct: number; score_wrong: number; pass_threshold: number;
  feedback_correct: string; feedback_wrong: string;
}

const MEDIA = ["animation", "video", "audio", "image"];
/** 媒体类课件既没有上传文件、也没有内置页面时，视为缺失 */
export function isMissing(a: Pick<EAsset, "type" | "storage_path" | "content"> & { page_url?: string | null }) {
  return MEDIA.includes(a.type) && !a.storage_path && !a.page_url && !a.content.startsWith("builtin:");
}

// 口语归一：去空白标点、中文数字转阿拉伯数字（“九”→“9”）
const CN: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9" };
export function normalize(text: string) {
  return text.toLowerCase().replace(/[\s，。,.!！？?、“”"：:；;·]/g, "").replace(/[一二三四五六七八九]/g, (c) => CN[c]!);
}

const CONTROL: Intent[] = ["WAKE", "STOP", "CONFIRM", "NEXT", "PREV", "REPEAT", "START_ANSWER", "JUDGE"];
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

/** 系统级控制口令：即使课程词表里漏写，也保证“停一下”“作答结束”等永远可用 */
const CORE: Partial<Record<Intent, string[]>> = {
  WAKE: ["你好助教"], STOP: ["停一下"], CONFIRM: ["确定"], NEXT: ["下一个"], PREV: ["上一个"],
  REPEAT: ["再放一遍"], START_ANSWER: ["请同学回答"], JUDGE: ["作答结束", "评判一下"],
};
function withCore(vocab: EVocab[]): EVocab[] {
  const out = vocab.map((v) => ({ ...v, keywords: [...v.keywords, ...(CORE[v.intent as Intent] ?? [])] }));
  for (const [intent, kws] of Object.entries(CORE)) if (!out.some((v) => v.intent === intent)) out.push({ phrase: kws[0]!, intent, keywords: kws });
  return out;
}

const hasKw = (t: string, v: EVocab) => v.keywords.find((k) => normalize(k) && t.includes(normalize(k)));

export type Match<A> = { intent: Intent; asset?: A | undefined; matched?: string | undefined; woke?: boolean };

/**
 * 理解一句话。ctx.current 是当前展示的课件，用于“对应的动画”这类指代：
 * 没说具体名字时，优先选当前课次里离当前环节最近的同类课件（lessonAssets 按上课顺序）。
 */
export function matchIntent<A extends EAsset>(text: string, vocab: EVocab[], assets: A[], ctx: { lessonAssets?: A[]; current?: A | null } = {}): Match<A> {
  let t = normalize(text);
  if (!t) return { intent: "UNKNOWN" };
  vocab = withCore(vocab);
  // 唤醒词可以和指令连着说：“你好助教，展示动画”
  const wake = vocab.find((v) => v.intent === "WAKE");
  let woke = false;
  if (wake) {
    const k = wake.keywords.map(normalize).filter(Boolean).find((k) => t.includes(k));
    if (k) { woke = true; t = t.replace(k, ""); if (!t) return { intent: "WAKE", matched: k, woke }; }
  }
  // 1. 停止最优先，其次其他控制口令
  const stop = vocab.find((v) => v.intent === "STOP" && hasKw(t, v));
  if (stop) return { intent: "STOP", matched: hasKw(t, stop), woke };
  // 2. 课件自己的触发短语（老师新配的口令立即生效）
  const trig = bestPhrase(t, assets, (a) => a.triggers);
  // 3. 控制口令（较长的匹配优先，避免“回答”抢走更具体的课件口令）
  let ctl: { intent: Intent; k: string } | undefined;
  for (const v of vocab) {
    if (!CONTROL.includes(v.intent as Intent) || v.intent === "WAKE" || v.intent === "STOP") continue;
    for (const k of v.keywords) {
      const n = normalize(k);
      if (n && t.includes(n) && (!ctl || n.length > normalize(ctl.k).length)) ctl = { intent: v.intent as Intent, k };
    }
  }
  if (ctl && (!trig || normalize(ctl.k).length >= trig.len)) return { intent: ctl.intent, matched: ctl.k, woke };
  if (trig) return { intent: intentForType(trig.item.type), asset: trig.item, matched: trig.phrase, woke };
  // 4. 意图关键词 + 别名/标题匹配，没点名时按当前课次就近选
  for (const v of vocab) {
    if (CONTROL.includes(v.intent as Intent)) continue;
    const k = hasKw(t, v);
    if (!k) continue;
    const intent = v.intent as Intent;
    const pool = assets.filter(typesForIntent(intent));
    const hit = bestPhrase(t, pool, (a) => [...a.aliases, a.title, a.code]);
    let asset = hit?.item;
    if (!asset) {
      const want = normalize(k);
      const typeHint = (["动画", "animation"].includes(want) && "animation") || (want === "视频" && "video") || (want === "音频" && "audio") || (want === "图片" && "image") || null;
      const ordered = ctx.lessonAssets?.filter(typesForIntent(intent)) ?? [];
      const curIdx = ctx.current ? (ctx.lessonAssets ?? []).indexOf(ctx.current) : -1;
      const near = [...ordered].sort((a, b) => Math.abs((ctx.lessonAssets ?? []).indexOf(a) - curIdx) - Math.abs((ctx.lessonAssets ?? []).indexOf(b) - curIdx));
      asset = (typeHint ? near.find((a) => a.type === typeHint) ?? pool.find((a) => a.type === typeHint) : undefined) ?? near[0] ?? pool[0];
    }
    if (asset) return { intent: intentForType(asset.type), asset, matched: k, woke };
    return { intent, matched: k, woke };
  }
  return { intent: "UNKNOWN", woke };
}

/** 没听懂时给出最可能的候选（按字重合度） */
export function suggest<A extends EAsset>(text: string, assets: A[], n = 3): A[] {
  const t = normalize(text);
  if (!t) return [];
  const chars = new Set(t);
  const score = (a: A) => {
    const pool = normalize([a.title, ...a.aliases, ...a.triggers].join(""));
    let s = 0; for (const c of new Set(pool)) if (chars.has(c)) s++;
    return s;
  };
  return assets.map((a) => ({ a, s: score(a) })).filter((x) => x.s >= 2).sort((x, y) => y.s - x.s).slice(0, n).map((x) => x.a);
}

// ===== 状态机（PRD 第 9 章） =====
export type ClassState = "待机" | "听指令" | "展示中" | "听作答" | "评判" | "待确认";
/** 只有“听作答”状态把话当成学生答案；待机时需要唤醒词才执行（打字/点击属于老师直接操作，不受限） */
export function routeInput(state: ClassState, m: Pick<Match<unknown>, "intent" | "woke">, viaVoice: boolean): "answer" | "command" | "ignore" {
  if (m.intent === "STOP") return "command";
  if (state === "听作答") return m.intent === "JUDGE" ? "command" : "answer";
  if (state === "待确认") return "command";
  if (viaVoice && state === "待机" && !m.woke) return "ignore";
  return "command";
}

// ===== 选择题评判 =====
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
  // 按概念分维度：每个概念的正确率，答错的概念用于推荐补救
  const byConcept = new Map<string, { right: number; total: number }>();
  for (const it of items) {
    const c = it.q.concept_code; if (!c) continue;
    const v = byConcept.get(c) ?? { right: 0, total: 0 };
    v.total++; if (it.ok) v.right++; byConcept.set(c, v);
  }
  const dimensions = [...byConcept].map(([code, v]) => ({ code, ...v }));
  const weakConcepts = dimensions.filter((d) => d.right < d.total).map((d) => d.code);
  return { items, score, pass: score >= rubric.pass_threshold, dimensions, weakConcepts, comment: `答对 ${items.filter((x) => x.ok).length} / ${items.length} 题` };
}
export type ChoiceResult = ReturnType<typeof judgeChoices>;

/** 答错的概念 → 推荐打开的补救课件（概念本身 + 它关联的动画/实验） */
export function remedies<A extends EAsset>(weak: string[], assets: A[]): A[] {
  const out: A[] = [];
  for (const code of weak) {
    const c = assets.find((a) => a.code === code);
    if (!c) continue;
    for (const r of c.related_codes ?? []) { const a = assets.find((x) => x.code === r); if (a && !out.includes(a)) out.push(a); }
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

export function parseOrder(content: string) {
  return content.split(/[,，、→>\n]/).map((s) => s.trim()).filter(Boolean);
}

export function judgeOrder(student: string[], correct: string[], rubric: ERubric) {
  const ok = student.join("|") === correct.join("|");
  const right = student.filter((s, i) => s === correct[i]).length;
  const score = ok ? rubric.score_correct : rubric.score_wrong;
  const comment = fill(ok ? rubric.feedback_correct : rubric.feedback_wrong, { correct: correct.join(" → "), student: student.join(" → ") });
  return { ok, score, right, comment };
}

// ===== 课前自检（FR-G3） =====
export type Issue = { level: "error" | "warn"; text: string };
export function preflight(lessonAssets: (EAsset & { questions?: EQuestion[] })[], allAssets: EAsset[], rubrics: { applies_to: string }[], stepsWithoutAsset = 0): Issue[] {
  const issues: Issue[] = [];
  if (lessonAssets.length === 0) issues.push({ level: "error", text: "这节课还没有任何教学环节" });
  if (stepsWithoutAsset) issues.push({ level: "warn", text: `有 ${stepsWithoutAsset} 个环节没有内容` });
  for (const a of lessonAssets) {
    if (isMissing(a)) issues.push({ level: "error", text: `「${a.title}」还没有上传文件` });
    if (a.type === "exercise") {
      const qs = a.questions ?? [];
      if (!qs.length) issues.push({ level: "error", text: `「${a.title}」还没有题目` });
      qs.forEach((q, i) => {
        if (!q.options.some((o) => o.trim().toUpperCase().startsWith(q.answer.toUpperCase())))
          issues.push({ level: "error", text: `「${a.title}」第 ${i + 1} 题的答案 ${q.answer} 不在选项里` });
      });
    }
    if (a.type === "experiment" && !a.page_url && !a.storage_path && parseOrder(a.content).length < 2)
      issues.push({ level: "error", text: `「${a.title}」没有设置正确顺序，也没有上传实验页面` });
    if (!a.triggers.length && !a.aliases.length) issues.push({ level: "warn", text: `「${a.title}」没有设置口令，只能点击调出` });
  }
  const seen = new Map<string, string>();
  for (const a of allAssets)
    for (const tr of a.triggers) {
      const n = normalize(tr); if (!n) continue;
      const prev = seen.get(n);
      if (prev && prev !== a.title) issues.push({ level: "warn", text: `口令“${tr}”同时用于「${prev}」和「${a.title}」` });
      else seen.set(n, a.title);
    }
  if (lessonAssets.some((a) => a.type === "exercise") && !rubrics.some((r) => r.applies_to === "choice"))
    issues.push({ level: "error", text: "缺少选择题评分标准（课程设置里可恢复默认）" });
  if (lessonAssets.some((a) => a.type === "experiment") && !rubrics.some((r) => r.applies_to === "experiment-order"))
    issues.push({ level: "error", text: "缺少实验评分标准（课程设置里可恢复默认）" });
  return issues;
}
