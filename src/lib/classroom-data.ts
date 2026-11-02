// 课程内容数据（引擎与内容分离：换课只换这里的数据，不改系统）
// 内容来源：迁移包 demo-courseware（manifest / set-04 / concepts / rubrics）
export type AssetType = "animation" | "video" | "audio" | "script" | "exercise" | "experiment" | "concept";

export interface Asset {
  id: string;
  type: AssetType;
  title: string;
  aliases: string[];
  triggers: string[];
  path: string;
  missing?: boolean;
  content?: string;
}

export const typeLabel: Record<AssetType, string> = {
  animation: "动画", video: "视频", audio: "音频", script: "逐字稿",
  exercise: "练习题", experiment: "实验模块", concept: "概念解释",
};

export const ASSISTANT = { name: "助教", wake: "你好，助教", reply: "我在呀" };

export const course = {
  id: "DEMO",
  name: "演示课程 · 跨境电商",
  units: [{
    name: "第三单元 · 跨境物流与通关",
    lessons: [{
      name: "第 6 课 · 进口清关",
      atoms: [
        { step: 1, label: "概念：清关流程", assetId: "C-001" },
        { step: 2, label: "清关流程图动画", assetId: "anim-001" },
        { step: 3, label: "第 4 套练习题", assetId: "ex-004" },
        { step: 4, label: "A9 清关模拟实验", assetId: "exp-a9" },
      ],
    }],
  }],
};

export const concepts = [
  { id: "C-001", name: "清关流程", explanation: "清关的四个环节依次为：报关 → 查验 → 征税 → 放行。报关是向海关申报货物信息并提交单证；查验是海关核对货物；征税是缴纳关税；放行是海关准予货物放行。" },
  { id: "C-002", name: "清关单证", explanation: "清关必备单证包括报关单、商业发票、装箱单、提单等；员工花名册属于企业内部人事资料，不是清关单证。" },
];

export const assets: Asset[] = [
  { id: "anim-001", type: "animation", title: "清关流程图动画", aliases: ["动画", "清关动画", "流程图动画", "对应的动画"], triggers: ["展示动画", "播放动画", "看下动画", "给大家展示一下动画"], path: "assets/clearance-flow.html" },
  { id: "ex-004", type: "exercise", title: "第 4 套练习题", aliases: ["第4套", "第四套题", "练习题", "第4套练习题"], triggers: ["调出练习题", "调出第4套", "出第4套题"], path: "exercises/set-04.json" },
  { id: "exp-a9", type: "experiment", title: "A9 清关模拟实验", aliases: ["A9", "清关实验", "A9实验", "A9实验页面"], triggers: ["打开实验", "打开A9", "帮我们打开A9", "做两个练习"], path: "experiments/a9/index.html" },
  { id: "C-001", type: "concept", title: "概念：清关流程", aliases: ["清关流程", "什么是清关"], triggers: ["解释清关流程", "什么是清关"], path: "concepts.json#C-001", content: concepts[0]!.explanation },
  { id: "C-002", type: "concept", title: "概念：清关单证", aliases: ["单证", "清关单证"], triggers: ["解释清关单证", "有哪些单证"], path: "concepts.json#C-002", content: concepts[1]!.explanation },
  { id: "vid-002", type: "video", title: "海关查验现场视频", aliases: ["视频", "查验视频"], triggers: ["播放视频"], path: "assets/inspection.mp4", missing: true },
];

export interface Question { id: string; text: string; options: string[]; answer: string; concept: string }
export const exercise04: { setId: string; title: string; questions: Question[] } = {
  setId: "ex-004",
  title: "第4套练习题",
  questions: [
    { id: "q1", text: "清关流程的正确顺序是？", options: ["A. 报关→查验→征税→放行", "B. 查验→报关→放行→征税", "C. 征税→放行→报关→查验"], answer: "A", concept: "C-001" },
    { id: "q2", text: "报关与清关的关系是？", options: ["A. 两者完全相同", "B. 报关是清关的一个环节", "C. 清关是报关的一个环节"], answer: "B", concept: "C-001" },
    { id: "q3", text: "以下哪项不是清关的必备单证？", options: ["A. 报关单", "B. 商业发票", "C. 员工花名册"], answer: "C", concept: "C-002" },
  ],
};

export const rubrics = [
  { id: "R-CHOICE", appliesTo: "choice", title: "选择题评判", description: "提取学生答案首个字母并归一，与标准答案比对，附上对应概念解释。",
    scoring: { correct: 100, wrong: 0 },
    feedback: { correct: "✅ 回答正确！{explanation}", wrong: "❌ 回答错误。正确答案是 {answer}。{explanation}" } },
  { id: "R-ORDER", appliesTo: "experiment-order", title: "实验排序评判", description: "学生点击顺序与正确顺序（报关→查验→征税→放行）比对。",
    scoring: { correct: 100, wrong: 0 },
    feedback: { correct: "✅ 操作正确！顺序：{correct}", wrong: "❌ 顺序有误。你的顺序：{student}；正确答案：{correct}" } },
];

export const CLEARANCE_ORDER = ["报关", "查验", "征税", "放行"];

export type Intent = "WAKE" | "PLAY_ASSET" | "SHOW_EXERCISE" | "OPEN_EXPERIMENT" | "START_ANSWER" | "JUDGE" | "STOP" | "UNKNOWN";

export const vocabulary: { phrase: string; intent: Intent; action: string; keywords: string[] }[] = [
  { phrase: "你好，助教", intent: "WAKE", action: "唤醒，回应“我在呀”", keywords: ["你好助教", "助教你好"] },
  { phrase: "停一下 / 回到待机", intent: "STOP", action: "中断并回到待机", keywords: ["停", "待机", "暂停", "取消"] },
  { phrase: "帮我们打开 A9 实验", intent: "OPEN_EXPERIMENT", action: "在展示区打开实验模块", keywords: ["实验", "a9", "做两个练习"] },
  { phrase: "调出第 4 套练习题", intent: "SHOW_EXERCISE", action: "展示对应练习题", keywords: ["练习", "第4套", "套题"] },
  { phrase: "请同学回答 / 开始作答", intent: "START_ANSWER", action: "切换到听作答状态", keywords: ["作答", "回答", "请同学"] },
  { phrase: "评判一下 / 对不对", intent: "JUDGE", action: "按评判标准判分并在屏幕输出", keywords: ["评判", "打分", "对不对"] },
  { phrase: "展示动画 / 解释清关流程 / 播放视频", intent: "PLAY_ASSET", action: "按别名匹配资产并展示", keywords: ["动画", "视频", "解释", "什么是", "单证", "流程", "展示", "播放"] },
];

// 口语归一：去空白标点、中文数字转阿拉伯数字（“九”→“9”）
export function normalize(text: string) {
  const map: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9" };
  return text.toLowerCase().replace(/[\s，。,.!！？?、“”"]/g, "").replace(/[一二三四五六七八九]/g, (c) => map[c]!);
}

export function matchIntent(text: string): { intent: Intent; asset?: Asset | undefined; matched?: string } {
  const t = normalize(text);
  for (const v of vocabulary) {
    const k = v.keywords.find((k) => t.includes(k));
    if (!k) continue;
    let asset: Asset | undefined;
    if (v.intent === "OPEN_EXPERIMENT") asset = assets.find((a) => a.id === "exp-a9");
    if (v.intent === "SHOW_EXERCISE") asset = assets.find((a) => a.id === "ex-004");
    if (v.intent === "PLAY_ASSET") {
      asset = assets.find((a) => a.type !== "exercise" && a.type !== "experiment" && a.aliases.some((al) => t.includes(normalize(al))));
      if (!asset) asset = assets.find((a) => a.id === "anim-001");
    }
    return { intent: v.intent, asset, matched: k };
  }
  return { intent: "UNKNOWN" };
}

// 选择题：从口语中提取每题答案，如“第一题选A，第二题B，三C”或“ABC”
export function extractChoices(text: string, n = 3): (string | null)[] {
  const t = normalize(text).toUpperCase();
  const out: (string | null)[] = Array(n).fill(null);
  const re = /(?:第)?([1-9])(?:题)?(?:选|是|答)?([ABC])/g;
  let m: RegExpExecArray | null, found = false;
  while ((m = re.exec(t))) { const i = Number(m[1]) - 1; if (i < n) { out[i] = m[2]!; found = true; } }
  if (!found) { const letters = t.match(/[ABC]/g) ?? []; letters.slice(0, n).forEach((l, i) => (out[i] = l)); }
  return out;
}

export function judgeChoices(text: string) {
  const picks = extractChoices(text, exercise04.questions.length);
  const r = rubrics[0]!;
  const items = exercise04.questions.map((q, i) => {
    const pick = picks[i];
    const ok = pick === q.answer;
    const explanation = concepts.find((c) => c.id === q.concept)?.explanation ?? "";
    const fb = (ok ? r.feedback.correct : r.feedback.wrong).replace("{answer}", q.answer).replace("{explanation}", explanation);
    return { q, pick, ok, score: ok ? r.scoring.correct : r.scoring.wrong, feedback: fb };
  });
  const score = Math.round(items.reduce((s, x) => s + x.score, 0) / items.length);
  return { items, score, pass: score >= 60, comment: `答对 ${items.filter((x) => x.ok).length} / ${items.length} 题` };
}

export function judgeOrder(student: string[]) {
  const r = rubrics[1]!;
  const ok = student.join() === CLEARANCE_ORDER.join();
  const fb = (ok ? r.feedback.correct : r.feedback.wrong).replace("{correct}", CLEARANCE_ORDER.join(" → ")).replace("{student}", student.join(" → "));
  return { ok, score: ok ? r.scoring.correct : r.scoring.wrong, comment: fb };
}

// V1：屏幕输出为主，朗读（TTS）为预留功能，默认关闭
let ttsEnabled = false;
export const setTTS = (v: boolean) => { ttsEnabled = v; };
export function speak(text: string) {
  if (!ttsEnabled || typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN";
  window.speechSynthesis.speak(u);
}
