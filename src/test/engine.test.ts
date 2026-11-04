import { describe, expect, it } from "vitest";
import { isMissing, judgeChoices, judgeOrder, matchIntent, parseOrder } from "@/lib/engine";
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
});
