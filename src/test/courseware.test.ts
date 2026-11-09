import { describe, expect, it, vi, beforeEach } from "vitest";
const { remove } = vi.hoisted(() => ({ remove: vi.fn().mockResolvedValue({ error: null }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: () => ({ remove }) } } }));
import { commitUploadedFile, fileMime, validateCourseware } from "@/lib/courseware";

describe("课件文件保存", () => {
  beforeEach(() => vi.clearAllMocks());
  it("无浏览器 MIME 时仍识别 HTML 和视频", () => {
    expect(fileMime({ name: "实验.HTML", type: "" })).toBe("text/html");
    expect(fileMime({ name: "教学.mp4", type: "" })).toBe("video/mp4");
  });
  it("不把 PDF 当视频课件保存", () => {
    expect(() => validateCourseware({ name: "课件.pdf", type: "application/pdf", size: 5 }, "video")).toThrow("格式");
  });
  it("允许 50MB，拒绝超过 50MB 的课件", () => {
    expect(validateCourseware({ name: "教学.mp4", type: "video/mp4", size: 50 * 1024 * 1024 }, "video")).toBe("video/mp4");
    expect(() => validateCourseware({ name: "教学.mp4", type: "video/mp4", size: 50 * 1024 * 1024 + 1 }, "video")).toThrow("50MB");
  });
  it("旧课件仅在新路径保存成功之后删除", async () => {
    await commitUploadedFile("new", "old", async () => {
      expect(remove).not.toHaveBeenCalled();
      return "saved";
    });
    expect(remove).toHaveBeenCalledWith(["old"]);
  });
  it("保存失败保留旧文件并清理新文件", async () => {
    await expect(commitUploadedFile("new", "old", async () => { throw new Error("write failed"); })).rejects.toThrow("write failed");
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(["new"]);
  });
  it("只修改名称不删除文件", async () => {
    await commitUploadedFile(null, "old", async () => "saved");
    expect(remove).not.toHaveBeenCalled();
  });
});