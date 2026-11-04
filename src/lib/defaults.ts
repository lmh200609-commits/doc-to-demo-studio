// 新建课程时自动带上的通用口令与评分标准，老师之后可以在“课程设置”里修改
export const DEFAULT_VOCAB = [
  { phrase: "你好，助教", intent: "WAKE", action: "唤醒，回应“我在呀”", keywords: ["你好助教", "助教你好"] },
  { phrase: "停一下", intent: "STOP", action: "立即停止并回到待机", keywords: ["停一下", "停", "待机", "暂停", "取消"] },
  { phrase: "确定 / 好的", intent: "CONFIRM", action: "确认执行需要确认的环节", keywords: ["确定", "确认", "好的", "可以"] },
  { phrase: "下一个", intent: "NEXT", action: "进入下一个教学环节", keywords: ["下一个", "下一步", "下一环节"] },
  { phrase: "上一个", intent: "PREV", action: "回到上一个教学环节", keywords: ["上一个", "上一步", "返回上一"] },
  { phrase: "再放一遍", intent: "REPEAT", action: "重新展示当前环节", keywords: ["再放一遍", "重播", "再来一遍", "重新播放"] },
  { phrase: "请同学回答", intent: "START_ANSWER", action: "开始听学生作答", keywords: ["作答", "回答", "请同学"] },
  { phrase: "作答结束 / 评判一下", intent: "JUDGE", action: "按评分标准判分并在屏幕输出", keywords: ["作答结束", "评判", "打分", "对不对"] },
  { phrase: "打开实验", intent: "OPEN_EXPERIMENT", action: "打开实验", keywords: ["实验"] },
  { phrase: "调出练习题", intent: "SHOW_EXERCISE", action: "展示练习题", keywords: ["练习", "套题"] },
  { phrase: "展示动画 / 解释概念", intent: "PLAY_ASSET", action: "按名称展示课件", keywords: ["动画", "视频", "音频", "图片", "解释", "什么是", "展示", "播放"] },
];

export const DEFAULT_RUBRICS = [
  { code: "R-CHOICE", applies_to: "choice", title: "选择题评分", description: "提取学生每题答案的字母，与标准答案比对，并附上对应概念解释。",
    score_correct: 100, score_wrong: 0, pass_threshold: 60, feedback_correct: "回答正确！{explanation}", feedback_wrong: "回答错误。正确答案是 {answer}。{explanation}" },
  { code: "R-ORDER", applies_to: "experiment-order", title: "实验评分", description: "学生操作顺序与实验设定的正确顺序比对。",
    score_correct: 100, score_wrong: 0, pass_threshold: 60, feedback_correct: "操作正确！顺序：{correct}", feedback_wrong: "顺序有误。你的顺序：{student}；正确答案：{correct}" },
];

export const ASSISTANT_REPLY = "我在呀";
