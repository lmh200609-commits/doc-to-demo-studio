// 课程内容数据（引擎与内容分离：新增课程只改这里）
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

export const course = {
  name: "跨境电子商务实务",
  units: [{
    name: "第三单元 · 跨境物流与定价",
    lessons: [{
      name: "第 7 课 · 跨境商品定价",
      atoms: [
        { step: 1, label: "讲解逐字稿：FOB 与 DDP", assetId: "S3-01" },
        { step: 2, label: "展示动画：跨境物流链路", assetId: "AN-07" },
        { step: 3, label: "第 4 套练习题", assetId: "EX-04" },
        { step: 4, label: "实验模块 A9：定价计算", assetId: "A9" },
      ],
    }],
  }],
};

export const assets: Asset[] = [
  { id: "S3-01", type: "script", title: "逐字稿：FOB 与 DDP 的区别", aliases: ["逐字稿", "讲稿"], triggers: ["读一下逐字稿", "打开讲稿"], path: "scripts/s3-01.md",
    content: "同学们，FOB 是“船上交货”，卖家把货物装上船，风险就转移给买家；而 DDP 是“完税后交货”，卖家要负责把货送到买家手里，还要承担进口关税。所以做跨境电商定价时，选择 DDP 意味着你的报价必须把物流、关税都算进去。" },
  { id: "AN-07", type: "animation", title: "动画：跨境物流链路", aliases: ["动画", "物流动画"], triggers: ["展示动画", "放一下动画", "对应的动画"], path: "anim/an-07.lottie" },
  { id: "VD-02", type: "video", title: "视频：海外仓实拍", aliases: ["视频", "海外仓"], triggers: ["播放视频", "海外仓视频"], path: "video/vd-02.mp4", missing: true },
  { id: "AU-03", type: "audio", title: "音频：关税概念讲解", aliases: ["音频", "关税音频"], triggers: ["播放音频", "听一下关税"], path: "audio/au-03.mp3" },
  { id: "CP-05", type: "concept", title: "概念：跨境电商综合税", aliases: ["综合税", "概念"], triggers: ["解释综合税", "什么是综合税"], path: "concept/cp-05.md",
    content: "跨境电商综合税 = 关税 + 进口环节增值税 + 消费税。单次交易限值内，关税税率暂设为 0%，增值税、消费税按法定应纳税额的 70% 征收。" },
  { id: "EX-04", type: "exercise", title: "第 4 套练习题", aliases: ["第四套", "第4套", "练习题"], triggers: ["调出第 4 套练习题", "第四套题"], path: "exercise/ex-04.json" },
  { id: "A9", type: "experiment", title: "实验模块 A9：跨境定价计算器", aliases: ["A9", "实验页面", "定价实验"], triggers: ["打开 A9", "打开实验页面"], path: "/lab/a9" },
];

export const exercise04 = {
  question: "如果一件商品采用 DDP 条款出口，卖家需要承担哪些费用？请说出至少三项。",
  rubricId: "R-ORAL",
};

export interface RubricDim { name: string; weight: number; keywords: string[] }
export interface Rubric {
  id: string; title: string; appliesTo: string; passScore: number;
  dims: RubricDim[]; feedback: { pass: string; fail: string }; sop: string;
}

export const rubrics: Rubric[] = [
  { id: "R-ORAL", title: "口头作答：DDP 费用构成", appliesTo: "EX-04", passScore: 60,
    dims: [
      { name: "物流运费", weight: 30, keywords: ["运费", "物流", "运输", "海运", "空运"] },
      { name: "进口关税", weight: 30, keywords: ["关税", "税"] },
      { name: "保险", weight: 20, keywords: ["保险"] },
      { name: "清关/派送", weight: 20, keywords: ["清关", "派送", "报关", "尾程", "配送"] },
    ],
    feedback: { pass: "回答得很好！你抓住了 DDP 的关键：卖家要把货送到并完税。", fail: "还差一点。记住 DDP 是“完税后交货”，卖家要负责到门，想想还漏了哪些环节。" },
    sop: "先肯定学生答对的部分，再用一个问题引导其发现遗漏项，不直接给出全部答案。" },
  { id: "R-A9", title: "实验 A9：定价计算结果", appliesTo: "A9", passScore: 100,
    dims: [
      { name: "售价误差 ≤ 2%", weight: 70, keywords: [] },
      { name: "利润率为正", weight: 30, keywords: [] },
    ],
    feedback: { pass: "计算正确！你正确地把佣金和利润率从售价中扣除了。", fail: "结果有偏差。常见错误是把佣金加在成本上，而不是从售价里扣。" },
    sop: "定价公式：售价 = (成本 + 运费) ÷ 汇率 ÷ (1 − 佣金率 − 目标利润率)。" },
];

export type Intent = "PLAY_ASSET" | "SHOW_EXERCISE" | "OPEN_EXPERIMENT" | "START_ANSWER" | "JUDGE" | "STOP" | "UNKNOWN";

export const vocabulary: { phrase: string; intent: Intent; action: string; keywords: string[] }[] = [
  { phrase: "打开 A9 那个实验页面", intent: "OPEN_EXPERIMENT", action: "在展示区打开实验模块", keywords: ["实验", "a9"] },
  { phrase: "调出第 4 套练习题", intent: "SHOW_EXERCISE", action: "展示对应练习题", keywords: ["练习", "题"] },
  { phrase: "请同学回答 / 开始作答", intent: "START_ANSWER", action: "切换到听作答状态", keywords: ["作答", "回答", "请同学"] },
  { phrase: "评判一下 / 打分", intent: "JUDGE", action: "按评判标准打分并朗读", keywords: ["评判", "打分", "对不对"] },
  { phrase: "停一下 / 回到待机", intent: "STOP", action: "中断并回到待机", keywords: ["停", "待机", "暂停", "取消"] },
  { phrase: "展示一下对应的动画 / 播放视频 / 读逐字稿", intent: "PLAY_ASSET", action: "按别名匹配资产并播放展示", keywords: ["动画", "视频", "音频", "逐字稿", "讲稿", "展示", "播放", "解释", "综合税"] },
];

export function matchIntent(text: string): { intent: Intent; asset?: Asset | undefined; matched?: string } {
  const t = text.toLowerCase().replace(/\s/g, "");
  for (const v of vocabulary) {
    const k = v.keywords.find((k) => t.includes(k));
    if (!k) continue;
    let asset: Asset | undefined;
    if (v.intent === "OPEN_EXPERIMENT") asset = assets.find((a) => a.id === "A9");
    if (v.intent === "SHOW_EXERCISE") asset = assets.find((a) => a.id === "EX-04");
    if (v.intent === "PLAY_ASSET") {
      asset = assets.find((a) => a.type !== "exercise" && a.type !== "experiment" && a.aliases.some((al) => t.includes(al.toLowerCase())));
      if (!asset) asset = assets.find((a) => a.id === "AN-07");
    }
    return { intent: v.intent, asset, matched: k };
  }
  return { intent: "UNKNOWN" };
}

export function judgeOral(answer: string, rubric: Rubric = rubrics[0]!) {
  const hits = rubric.dims.map((d) => ({ ...d, hit: d.keywords.some((k) => answer.includes(k)) }));
  const score = hits.reduce((s, d) => s + (d.hit ? d.weight : 0), 0);
  const pass = score >= rubric.passScore;
  const missing = hits.filter((h) => !h.hit).map((h) => h.name);
  const comment = (pass ? rubric.feedback.pass : rubric.feedback.fail) + (missing.length ? ` 可以再补充：${missing.join("、")}。` : "");
  return { score, pass, hits, comment };
}

export function correctPrice(i: { cost: number; ship: number; rate: number; commission: number; margin: number }) {
  return (i.cost + i.ship) / i.rate / (1 - i.commission / 100 - i.margin / 100);
}

export function judgeA9(i: { cost: number; ship: number; rate: number; commission: number; margin: number }, studentPrice: number) {
  const right = correctPrice(i);
  const err = Math.abs(studentPrice - right) / right;
  const s1 = err <= 0.02 ? 70 : 0;
  const s2 = i.margin > 0 ? 30 : 0;
  const score = s1 + s2;
  const r = rubrics[1]!;
  const comment = (score >= r.passScore ? r.feedback.pass : r.feedback.fail) + ` 正确售价约为 $${right.toFixed(2)}，你的结果误差 ${(err * 100).toFixed(1)}%。`;
  return { score, pass: score >= r.passScore, right, err, comment };
}

export function speak(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN";
  window.speechSynthesis.speak(u);
}
