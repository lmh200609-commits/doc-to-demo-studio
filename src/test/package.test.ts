import { describe, expect, it } from "vitest";
import { parsePack } from "@/lib/package";

const manifest = {
  assets: [
    { assetId: "anim-001", type: "animation", title: "清关流程图动画", aliases: ["动画"], path: "assets/clearance-flow.html", triggerPhrases: ["展示动画", "调出第N套"] },
    { assetId: "ex-004", type: "exercise", title: "第4套练习题", aliases: ["第4套"], path: "exercises/set-04.json", triggerPhrases: ["调出第4套"] },
    { assetId: "exp-a9", type: "experiment", title: "A9 清关模拟实验", aliases: ["A9"], path: "experiments/a9/index.html", triggerPhrases: ["打开A9"] },
  ],
};
const set04 = { setId: "ex-004", questions: [{ text: "清关流程的正确顺序是？", options: ["A. x", "B. y"], answer: "a", concept: "C-001" }] };
const concepts = { concepts: [{ id: "C-001", name: "清关流程", explanation: "报关 → 查验 → 征税 → 放行" }] };
const rubrics = { rubrics: [{ appliesTo: "choice", scoring: { correct: 100, wrong: 0 }, feedback: { correct: "对", wrong: "错 {answer}" } }] };

describe("导入需求包格式的课件包", () => {
  const pack = parsePack([
    { name: "manifest.json", json: manifest }, { name: "set-04.json", json: set04 },
    { name: "concepts.json", json: concepts }, { name: "rubrics.json", json: rubrics },
  ]);
  it("按 manifest 顺序生成课次流程", () => {
    expect(pack.flow).toEqual(["anim-001", "ex-004", "exp-a9"]);
  });
  it("练习题从 set-04.json 读入，答案统一为大写", () => {
    const ex = pack.assets.find((a) => a.code === "ex-004")!;
    expect(ex.questions).toHaveLength(1);
    expect(ex.questions![0]!.answer).toBe("A");
    expect(ex.questions![0]!.concept_code).toBe("C-001");
  });
  it("网页课件记下需要的文件名，实验默认需要确认，占位口令“第N套”被忽略", () => {
    const anim = pack.assets.find((a) => a.code === "anim-001")!;
    expect(anim.file).toBe("clearance-flow.html");
    expect(anim.triggers).toEqual(["展示动画"]);
    expect(pack.assets.find((a) => a.code === "exp-a9")!.require_confirm).toBe(true);
  });
  it("概念与评分标准一起导入", () => {
    expect(pack.assets.find((a) => a.code === "C-001")!.type).toBe("concept");
    expect(pack.rubrics[0]).toMatchObject({ applies_to: "choice", score_correct: 100, feedback_wrong: "错 {answer}" });
  });
});
