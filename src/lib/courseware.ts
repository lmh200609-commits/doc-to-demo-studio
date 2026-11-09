import { supabase } from "@/integrations/supabase/client";

const MIME_BY_EXTENSION: Record<string, string> = {
  html: "text/html", htm: "text/html", mp4: "video/mp4", webm: "video/webm",
  mov: "video/quicktime", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
  m4a: "audio/mp4", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif",
};

export function fileMime(file: Pick<File, "name" | "type">) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[ext] ?? file.type;
}

export function validateCourseware(file: Pick<File, "name" | "type" | "size">, assetType?: string) {
  if (!file.size) throw new Error("文件为空，请重新选择");
  if (file.size > 50 * 1024 * 1024) throw new Error("单个文件不能超过 50MB");
  const mime = fileMime(file);
  const allowed = assetType === "experiment" ? mime === "text/html"
    : assetType === "animation" ? mime === "text/html" || /^(video|image)\//.test(mime)
    : ["video", "audio", "image"].includes(assetType ?? "") ? mime.startsWith(`${assetType}/`)
    : mime === "text/html" || /^(video|audio|image)\//.test(mime);
  if (!allowed) throw new Error("文件格式与课件类型不符；支持网页 HTML、视频、音频和图片，PPT 或 PDF 请先转换");
  return mime;
}

/** Switch the database reference before removing old bytes; roll back new bytes on failure. */
export async function commitUploadedFile<T>(newPath: string | null, oldPath: string | null, save: () => Promise<T>) {
  let result: T;
  try { result = await save(); }
  catch (error) {
    if (newPath && newPath !== oldPath) await supabase.storage.from("courseware").remove([newPath]);
    throw error;
  }
  if (newPath && oldPath && newPath !== oldPath) await supabase.storage.from("courseware").remove([oldPath]);
  return result;
}