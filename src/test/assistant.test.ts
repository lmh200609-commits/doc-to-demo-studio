import { describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: db }));
import { applyOps, describeOp, undoOps, validateOps } from "@/lib/assistant-ops";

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
  it("将当前课程改名为国际经济与贸易，不接受模型指定其他课程", async () => {
    const r = validateOps([{ op: "update_course", name: " 国际经济与贸易 ", course_id: "other" }], course);
    expect(r.ops).toEqual([{ op: "update_course", name: "国际经济与贸易" }]);
    const writes: unknown[] = [];
    const row = { name: "课", description: "原简介" };
    db.from.mockImplementation((table) => {
      expect(table).toBe("courses");
      const query: any = {
        select: () => query,
        eq: (key: string, id: string) => { expect([key, id]).toEqual(["id", "c"]); return query; },
        single: async () => ({ data: { ...row }, error: null }),
        update: (patch: object) => { writes.push(patch); Object.assign(row, patch); return query; },
        then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data: row, error: null }).then(resolve),
      };
      return query;
    });
    const undo = await applyOps(r.ops, course);
    expect(row.name).toBe("国际经济与贸易");
    expect(undo).toEqual([{ table: "courses", kind: "update", id: "c", row: { name: "课" } }]);
    await undoOps(undo);
    expect(row).toEqual({ name: "课", description: "原简介" });
    expect(writes).toEqual([{ name: "国际经济与贸易" }, { name: "课" }]);
  });
  it("空课程名称或没有字段的修改不会执行", () => {
    expect(validateOps([{ op: "update_course", name: " " }, { op: "update_course" }], course).ops).toEqual([]);
  });
  it("课程简介可以清空而不影响课程名称", () => {
    expect(validateOps([{ op: "update_course", description: "" }], course).ops).toEqual([{ op: "update_course", description: "" }]);
  });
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

describe("讲义排课：新建练习带题目", () => {
  it("选择题答案取首字母大写，缺题干/答案的题丢弃", () => {
    const r = validateOps([{ op: "add_exercise", lesson_id: "l1", title: "随堂练", questions: [
      { text: "报关由谁办理？", options: ["A. 报关行", "B. 买家"], answer: "a. 报关行" },
      { text: "", options: [], answer: "x" },
      { text: "简述清关流程", options: [], answer: "申报→查验→缴税→放行" },
    ] }], course);
    expect(r.ops[0]).toMatchObject({ questions: [{ answer: "A" }, { answer: "申报→查验→缴税→放行" }] });
  });
  it("没有任何有效题目的练习不会建", () => {
    const r = validateOps([{ op: "add_exercise", lesson_id: "l1", title: "空", questions: [] }], course);
    expect(r.ops).toHaveLength(0);
  });
});
