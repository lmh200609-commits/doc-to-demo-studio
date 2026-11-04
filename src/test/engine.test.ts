import { describe, expect, it } from "vitest";
import { isMissing, judgeChoices, judgeOrder, matchIntent, parseOrder, preflight, remedies, routeInput } from "@/lib/engine";
import { DEFAULT_RUBRICS, DEFAULT_VOCAB } from "@/lib/defaults";

const a = (code: string, type: string, title: string, aliases: string[], triggers: string[], content = "", storage_path: string | null = null) =>
  ({ id: code, code, type, title, aliases, triggers, content, storage_path });

const assets = [
  a("C-001", "concept", "概念：清关流程", ["清关流程"], ["解释清关流程"], "报关→查验→征税→放行"),
  a("anim-001", "animation", "清关流程图动画", ["动画", "对应的动画"], ["展示动画"], "builtin:clearance-flow"),
  a("ex-004", "exercise", "第 4 套练习题", ["第4套"], ["调出第4套"]),
  a("exp-a9", "experiment", "A9 清关模拟实验", ["A9"], ["打开A9", "做两个练习"], "报关,查验,征税,放行"),
  a("vid-009", "video", "查验现场视频", ["查验视频"], ["播放查验视频"], "", "u/c/x.mp4"),
];
const questions = [
  { id: "q1", text: "", options: [], answer: "A", concept_code: "C-001" },
  { id: "q2", text: "", options: [], answer: "B", concept_code: "C-001" },
  { id: "q3", text: "", options: [], answer: "C", concept_code: null },
];
const choice = DEFAULT_RUBRICS[0]!;
const order = DEFAULT_RUBRICS[1]!;

describe("评判规则", () => {
  it("选择题：答对 2/3 得 67 分，未及格线 60 以上算通过", () => {
    const r = judgeChoices("第一题选A，第二题选C，第三题选C", questions, assets, choice);
    expect(r.score).toBe(67);
    expect(r.pass).toBe(true);
    expect(r.items[1]!.feedback).toContain("正确答案是 B");
  });
  it("选择题：ABC 全对得 100 分", () => {
    expect(judgeChoices("A B C", questions, assets, choice).score).toBe(100);
  });
  it("选择题：老师改了分值和及格线后按新标准打分", () => {
    const r = judgeChoices("A", questions, assets, { ...choice, score_correct: 90, pass_threshold: 50 });
    expect(r.score).toBe(30);
    expect(r.pass).toBe(false);
  });
  it("实验排序：按实验设定的顺序判 100 / 0 分", () => {
    const correct = parseOrder("报关，查验，征税，放行");
    expect(judgeOrder(["报关", "查验", "征税", "放行"], correct, order).score).toBe(100);
    expect(judgeOrder(["查验", "报关", "征税", "放行"], correct, order).score).toBe(0);
  });
});

describe("口令识别", () => {
  it("“你好，助教”唤醒", () => {
    expect(matchIntent("你好，助教", DEFAULT_VOCAB, assets).intent).toBe("WAKE");
  });
  it("“A九”归一为 A9 实验", () => {
    expect(matchIntent("帮我们打开A九那个实验页面", DEFAULT_VOCAB, assets).asset?.id).toBe("exp-a9");
  });
  it("老师新配的课件口令说出来就能打开", () => {
    const m = matchIntent("请播放查验视频", DEFAULT_VOCAB, assets);
    expect(m.intent).toBe("PLAY_ASSET");
    expect(m.asset?.id).toBe("vid-009");
  });
  it("“调出第四套练习题”打开第 4 套", () => {
    expect(matchIntent("调出第四套练习题", DEFAULT_VOCAB, assets).asset?.id).toBe("ex-004");
  });
  it("未上传文件的视频视为缺失，内置动画不算缺失", () => {
    expect(isMissing({ type: "video", storage_path: null, content: "" })).toBe(true);
    expect(isMissing(assets[1]!)).toBe(false);
  });
  it("“停一下”在任何状态都执行，包括听作答", () => {
    const m = matchIntent("停一下", DEFAULT_VOCAB, assets);
    expect(m.intent).toBe("STOP");
    expect(routeInput("听作答", m, true)).toBe("command");
  });
  it("待机时语音没有唤醒词不执行；带唤醒词连说可以执行", () => {
    expect(routeInput("待机", matchIntent("展示动画", DEFAULT_VOCAB, assets), true)).toBe("ignore");
    const m = matchIntent("你好助教，展示动画", DEFAULT_VOCAB, assets);
    expect(m.asset?.id).toBe("anim-001");
    expect(routeInput("待机", m, true)).toBe("command");
  });
  it("听作答状态下学生说的话当作答案", () => {
    expect(routeInput("听作答", matchIntent("第一题选A", DEFAULT_VOCAB, assets), true)).toBe("answer");
  });
  it("下一个、再放一遍识别为环节控制", () => {
    expect(matchIntent("下一个", DEFAULT_VOCAB, assets).intent).toBe("NEXT");
    expect(matchIntent("再放一遍", DEFAULT_VOCAB, assets).intent).toBe("REPEAT");
  });
});

describe("补救与自检", () => {
  it("答错清关流程概念时推荐该概念关联的动画和实验", () => {
    const list = [{ ...assets[0]!, related_codes: ["anim-001", "exp-a9"] }, ...assets.slice(1)];
    const r = judgeChoices("A C C", questions, list, choice);
    expect(r.weakConcepts).toEqual(["C-001"]);
    expect(remedies(r.weakConcepts, list).map((x) => x.code)).toEqual(["anim-001", "exp-a9", "C-001"]);
  });
  it("实验排序部分正确时统计对了几步", () => {
    expect(judgeOrder(["报关", "征税", "查验", "放行"], ["报关", "查验", "征税", "放行"], order).right).toBe(2);
  });
  it("课前自检发现缺文件、答案不在选项里、口令撞车", () => {
    const ex = { ...assets[2]!, questions: [{ id: "q", text: "", options: ["A. x", "B. y"], answer: "C", concept_code: null }] };
    const dup = { ...assets[4]!, storage_path: null, triggers: ["展示动画"] };
    const issues = preflight([ex, dup], [assets[1]!, dup], DEFAULT_RUBRICS).map((i) => i.text).join("\n");
    expect(issues).toContain("答案 C 不在选项里");
    expect(issues).toContain("还没有上传文件");
    expect(issues).toContain("口令“展示动画”同时用于");
  });
});

describe("系统口令兜底", () => {
  it("课程词表里没写“作答结束”时也能结束作答", () => {
    const old = [{ phrase: "作答", intent: "START_ANSWER", keywords: ["作答", "回答"] }, { phrase: "评判", intent: "JUDGE", keywords: ["评判"] }];
    const m = matchIntent("作答结束", old, assets);
    expect(m.intent).toBe("JUDGE");
    expect(routeInput("听作答", m, true)).toBe("command");
  });
});
