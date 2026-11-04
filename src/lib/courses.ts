import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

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

export const sessionsQuery = queryOptions({
  queryKey: ["sessions"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("class_sessions")
      .select("*, answers(*)")
      .order("started_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data
      .filter((s) => s.answers.length > 0)
      .map((s) => ({ ...s, answers: [...s.answers].sort((a, b) => a.created_at.localeCompare(b.created_at)) }));
  },
});

export async function signedUrl(path: string) {
  const { data, error } = await supabase.storage.from("courseware").createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}

export function splitList(s: string) {
  return s.split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean);
}
