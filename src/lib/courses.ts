import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { validateCourseware } from "@/lib/courseware";

export type Course = Tables<"courses">;
export type Unit = Tables<"units">;
export type Lesson = Tables<"lessons">;
export type Step = Tables<"steps">;
export type Asset = Tables<"assets">;
export type Question = Tables<"questions">;
export type Vocab = Tables<"vocabulary">;
export type Rubric = Tables<"rubrics">;

export type LessonFull = Lesson & { steps: Step[] };
export type UnitFull = Unit & { lessons: LessonFull[] };
export type AssetFull = Asset & { questions: Question[] };
export type CourseBundle = Course & { units: UnitFull[]; assets: AssetFull[]; vocabulary: Vocab[]; rubrics: Rubric[] };

const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

export const coursesQuery = queryOptions({
  queryKey: ["courses"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("courses")
      .select("*, units(id, name, position, lessons(id, name, position)), assets(id)")
      .order("created_at", { ascending: true });
    if (error) throw error;
    return data.map((c) => ({
      ...c,
      units: [...c.units].sort(byPos).map((u) => ({ ...u, lessons: [...u.lessons].sort(byPos) })),
    }));
  },
});

export const courseQuery = (id: string) =>
  queryOptions({
    queryKey: ["course", id],
    queryFn: async (): Promise<CourseBundle> => {
      const { data, error } = await supabase
        .from("courses")
        .select("*, units(*, lessons(*, steps(*))), assets(*, questions(*)), vocabulary(*), rubrics(*)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("没有找到这门课程，或您没有权限查看");
      return {
        ...data,
        units: [...data.units].sort(byPos).map((u) => ({
          ...u,
          lessons: [...u.lessons].sort(byPos).map((l) => ({ ...l, steps: [...l.steps].sort(byPos) })),
        })),
        assets: [...data.assets]
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((a) => ({ ...a, questions: [...a.questions].sort(byPos) })),
        vocabulary: [...data.vocabulary].sort(byPos),
        rubrics: data.rubrics,
      };
    },
  });

export type SessionEvent = Tables<"session_events">;
export type Answer = Tables<"answers">;
export type SessionFull = Tables<"class_sessions"> & { answers: Answer[]; session_events: SessionEvent[] };

export const sessionsQuery = queryOptions({
  queryKey: ["sessions"],
  queryFn: async (): Promise<SessionFull[]> => {
    const { data, error } = await supabase
      .from("class_sessions")
      .select("*, answers(*), session_events(*)")
      .order("started_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    const byTime = <T extends { created_at: string }>(a: T, b: T) => a.created_at.localeCompare(b.created_at);
    return data
      .filter((s) => s.answers.length > 0 || s.session_events.length > 0)
      .map((s) => ({ ...s, answers: [...s.answers].sort(byTime), session_events: [...s.session_events].sort(byTime) }));
  },
});

/** 上传课件文件到老师自己的私有文件夹 */
export async function uploadFile(courseId: string, file: File, assetType?: string) {
  const mime = validateCourseware(file, assetType);
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("请先登录");
  const ext = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() ?? "bin" : "bin";
  const path = `${u.user.id}/${courseId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("courseware").upload(path, file, { contentType: mime });
  if (error) throw error;
  return { storage_path: path, mime_type: mime };
}

export async function signedUrl(path: string) {
  const { data, error } = await supabase.storage.from("courseware").createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}

export function splitList(s: string) {
  return s.split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean);
}
