import { describe, expect, it, vi, beforeEach } from "vitest";
const { from, uploadFile } = vi.hoisted(() => ({ from: vi.fn(), uploadFile: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
vi.mock("@/lib/courses", () => ({ uploadFile }));
vi.mock("@/lib/courseware", () => ({ commitUploadedFile: async (_new: string, _old: string, save: () => unknown) => save() }));
import { applyPack, type NPack } from "@/lib/package";
import type { CourseBundle } from "@/lib/courses";

const course = { id: "course", assets: [], rubrics: [], units: [] } as unknown as CourseBundle;
const pack: NPack = { name: null, rubrics: [], flow: [], assets: [{ code: "img", title: "图片", type: "image", file: "IMAGE.PNG", aliases: [], triggers: [], content: "", misconceptions: "", related_codes: [], require_confirm: false, questions: null }] };
describe("课件包实际写入", () => {
  beforeEach(() => { vi.clearAllMocks(); uploadFile.mockResolvedValue({ storage_path: "new", mime_type: "image/png" }); });
  it("导入匹配文件名不区分大小写", async () => {
    from.mockReturnValue({ insert: () => ({ select: () => ({ single: async () => ({ data: { id: "asset" }, error: null }) }) }) });
    const file = new File(["image"], "image.png", { type: "image/png" });
    await applyPack(course, pack, [file], "导入课次");
    expect(uploadFile).toHaveBeenCalledWith("course", file, "image");
  });
  it("题目写入失败不能返回导入成功", async () => {
    from.mockImplementation((table: string) => table === "assets"
      ? { insert: () => ({ select: () => ({ single: async () => ({ data: { id: "asset" }, error: null }) }) }) }
      : { delete: () => ({ eq: async () => ({ error: { message: "denied" } }) }) });
    const exercise = { ...pack.assets[0], code: "ex", title: "练习", type: "exercise", file: null, questions: [] } as NPack["assets"][number];
    await expect(applyPack(course, { ...pack, assets: [exercise] }, [], "导入课次")).rejects.toThrow("题目更新失败");
  });
});