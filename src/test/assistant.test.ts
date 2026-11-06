import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { describeOp, validateOps } from "@/lib/assistant-ops";

const course: any = {
  id: "c", name: "课", vocabulary: [],
  units: [{ id: "u1", name: "单元", lessons: [{ id: "l1", name: "第一课", steps: [{ id: "s1", asset_id: "a1", label: "动画", position: 0 }] }] }],
  assets: [
    { id: "a1", code: "anim-001", type: "animation", title: "清关动画", triggers: ["展示动画"], questions: [] },
    { id: "a2", code: "ex-004", type: "exercise", title: "第 4 套", triggers: [], questions: [{ id: "q1", text: "x", options: ["A. 1", "B. 2"], answer: "A" }] },
  ],
  rubrics: [{ id: "r", applies_to: "choice", pass_threshold: 60 }],
};

describe("助教改动校验", () => {
  it("引用不存在的课件编号会被丢弃，不会乱改", () => {
    const r = validateOps([{ op: "update_asset", code: "nope", title: "x" }], course);
    expect(r.ops).toHaveLength(0);
    expect(r.dropped).toHaveLength(1);
  });
  it("改答案统一转为大写，并能说清楚改了哪题", () => {
    const r = validateOps([{ op: "set_question", exercise_code: "ex-004", index: 1, answer: "b" }], course);
    expect(r.ops[0]).toMatchObject({ answer: "B", index: 1 });
    expect(describeOp(r.ops[0]!, course)).toContain("修改第 1 题");
  });
  it("及格线改成 70：字符串数字也能识别", () => {
    const r = validateOps([{ op: "update_rubric", applies_to: "choice", pass_threshold: "70" }], course);
    expect(r.ops[0]).toMatchObject({ pass_threshold: 70 });
  });
  it("新口令只接受系统认识的动作", () => {
    expect(validateOps([{ op: "add_command", intent: "HACK", keywords: ["x"] }], course).ops).toHaveLength(0);
    expect(validateOps([{ op: "add_command", intent: "JUDGE", keywords: ["答完了"] }], course).ops[0]).toMatchObject({ phrase: "答完了" });
  });
  it("新增题目的题号超出时自动接在最后", () => {
    const r = validateOps([{ op: "set_question", exercise_code: "ex-004", index: 9, text: "新题", options: [], answer: "参考" }], course);
    expect(r.ops[0]).toMatchObject({ index: 2 });
  });
});
