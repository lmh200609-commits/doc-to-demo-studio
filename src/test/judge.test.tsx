import { describe, expect, it } from "vitest";
import { judgeChoices, judgeOrder, matchIntent } from "@/lib/classroom-data";

describe("评判规则", () => {
  it("选择题：答对 2/3 得 67 分", () => {
    expect(judgeChoices("第一题选A，第二题选C，第三题选C").score).toBe(67);
  });
  it("选择题：ABC 全对得 100 分", () => {
    expect(judgeChoices("A B C").score).toBe(100);
  });
  it("实验排序：报关→查验→征税→放行 得 100 分", () => {
    expect(judgeOrder(["报关", "查验", "征税", "放行"]).score).toBe(100);
    expect(judgeOrder(["查验", "报关", "征税", "放行"]).score).toBe(0);
  });
  it("“你好，助教”唤醒；“A九”归一为 A9 实验", () => {
    expect(matchIntent("你好，助教").intent).toBe("WAKE");
    expect(matchIntent("帮我们打开A九那个实验页面").asset?.id).toBe("exp-a9");
  });
});
