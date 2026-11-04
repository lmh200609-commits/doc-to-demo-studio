// 新建课程时自动带上的基础口令与评判标准，老师之后可以随时修改
export const DEFAULT_VOCAB = [
  { phrase: "你好，助教", intent: "WAKE", action: "唤醒，回应“我在呀”", keywords: ["你好助教", "助教你好"] },
  { phrase: "停一下 / 回到待机", intent: "STOP", action: "中断并回到待机", keywords: ["停", "待机", "暂停", "取消"] },
  { phrase: "打开实验", intent: "OPEN_EXPERIMENT", action: "在展示区打开实验模块", keywords: ["实验"] },
  { phrase: "调出练习题", intent: "SHOW_EXERCISE", action: "展示对应练习题", keywords: ["练习", "套题"] },
  { phrase: "请同学回答 / 开始作答", intent: "START_ANSWER", action: "切换到听作答状态", keywords: ["作答", "回答", "请同学"] },
  { phrase: "评判一下 / 对不对", intent: "JUDGE", action: "按评判标准判分并在屏幕输出", keywords: ["评判", "打分", "对不对"] },
  { phrase: "展示动画 / 播放视频 / 解释概念", intent: "PLAY_ASSET", action: "按别名匹配课件并展示", keywords: ["动画", "视频", "音频", "图片", "解释", "什么是", "展示", "播放"] },
];

export const DEFAULT_RUBRICS = [
  { code: "R-CHOICE", applies_to: "choice", title: "选择题评判", description: "提取学生每题答案的字母，与标准答案比对，并附上对应概念解释。",
    score_correct: 100, score_wrong: 0, pass_threshold: 60, feedback_correct: "回答正确。{explanation}", feedback_wrong: "回答错误，正确答案是 {answer}。{explanation}" },
  { code: "R-ORDER", applies_to: "experiment-order", title: "实验排序评判", description: "学生点击顺序与实验设定的正确顺序比对。",
    score_correct: 100, score_wrong: 0, pass_threshold: 60, feedback_correct: "操作正确！顺序：{correct}", feedback_wrong: "顺序有误。你的顺序：{student}；正确答案：{correct}" },
];

export const ASSISTANT_REPLY = "我在呀";
