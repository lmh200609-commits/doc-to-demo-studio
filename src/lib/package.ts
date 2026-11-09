// 课件包导入/导出：支持需求包格式（manifest.json + 题组 + concepts.json + rubrics.json + 网页文件）和本平台导出的整课包
import { supabase } from "@/integrations/supabase/client";
import { uploadFile, type CourseBundle } from "@/lib/courses";
import { commitUploadedFile } from "@/lib/courseware";

export type NQuestion = { text: string; options: string[]; answer: string; concept_code: string | null };
export type NAsset = {
  code: string; type: string; title: string; aliases: string[]; triggers: string[]; content: string;
  misconceptions: string; related_codes: string[]; require_confirm: boolean; questions: NQuestion[] | null; file: string | null;
  page_url?: string | null;
};
export type NRubric = { applies_to: string; score_correct?: number; score_wrong?: number; pass_threshold?: number; feedback_correct?: string; feedback_wrong?: string; description?: string };
export type NPack = { name: string | null; assets: NAsset[]; rubrics: NRubric[]; flow: string[] };

const arr = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : []);
const base = (p: string) => p.split("/").pop()?.toLowerCase() ?? "";

/** 把读到的若干 JSON 文件合并解析成一个统一的课件包（纯函数，便于测试） */
export function parsePack(files: { name: string; json: any }[]): NPack {
  const pack: NPack = { name: null, assets: [], rubrics: [], flow: [] };
  const sets = new Map<string, any>();
  for (const f of files) if (Array.isArray(f.json?.questions)) { sets.set(base(f.name), f.json); if (f.json.setId) sets.set(String(f.json.setId), f.json); }
  const qs = (set: any): NQuestion[] =>
    (set?.questions ?? []).map((q: any) => ({ text: String(q.text ?? ""), options: arr(q.options), answer: String(q.answer ?? "A").toUpperCase(), concept_code: q.concept ?? q.concept_code ?? null }));

  for (const { name, json } of files) {
    if (json?.format === "xiaozhujiao-course") {
      pack.name = json.course?.name ?? null;
      pack.assets.push(...(json.assets as NAsset[]));
      pack.rubrics.push(...(json.rubrics as NRubric[]));
      pack.flow.push(...arr(json.lessonFlow));
      continue;
    }
    if (Array.isArray(json?.assets)) {
      pack.name ??= json.course?.name ?? null;
      for (const a of json.assets) {
        const code = String(a.assetId ?? a.code ?? a.title);
        const path = typeof a.path === "string" ? a.path : "";
        const set = a.type === "exercise" ? sets.get(code) ?? sets.get(base(path)) : null;
        pack.assets.push({
          code, type: String(a.type), title: String(a.title ?? code), aliases: arr(a.aliases),
          triggers: arr(a.triggerPhrases ?? a.triggers).filter((t) => !/N/.test(t)),
          content: String(a.content ?? ""), misconceptions: "", related_codes: arr(a.concepts ?? a.related),
          require_confirm: a.type === "experiment", questions: set ? qs(set) : a.type === "exercise" ? [] : null,
          file: path && a.type !== "exercise" ? base(path) : null,
        });
        pack.flow.push(code);
      }
    }
    if (Array.isArray(json?.concepts)) {
      json.concepts.forEach((c: any, i: number) =>
        pack.assets.splice(i, 0, {
          code: String(c.id), type: "concept", title: String(c.name), aliases: [String(c.name)], triggers: [`解释${c.name}`],
          content: String(c.explanation ?? ""), misconceptions: arr(c.misconceptions).join("；"), related_codes: arr(c.related),
          require_confirm: false, questions: null, file: null,
        }));
    }
    if (Array.isArray(json?.rubrics)) {
      for (const r of json.rubrics)
        pack.rubrics.push({
          applies_to: String(r.appliesTo ?? r.applies_to), description: r.description,
          score_correct: r.scoring?.correct ?? r.score_correct, score_wrong: r.scoring?.wrong ?? r.score_wrong, pass_threshold: r.pass_threshold,
          feedback_correct: r.feedback?.correct ?? r.feedback_correct, feedback_wrong: r.feedback?.wrong ?? r.feedback_wrong,
        });
    }
    void name;
  }
  return pack;
}

/** 写入数据库：同编号的内容会被更新，新内容会新增；按 manifest 顺序新建一节课 */
export async function applyPack(course: CourseBundle, pack: NPack, rawFiles: File[], lessonName: string) {
  const fileByName = new Map(rawFiles.map((f) => [f.name.toLowerCase(), f]));
  const ids = new Map<string, string>();
  const warnings: string[] = [];
  for (const a of pack.assets) {
    const existing = course.assets.find((x) => x.code === a.code);
    let file: { storage_path: string; mime_type: string | null } | null = null;
    if (a.file) {
      const f = fileByName.get(base(a.file));
      if (f) file = await uploadFile(course.id, f, a.type);
      else if (!existing?.storage_path) warnings.push(`「${a.title}」需要的文件 ${a.file} 没有一起选择，导入后请补传`);
    }
    const row = {
      type: a.type, title: a.title, aliases: a.aliases, triggers: a.triggers, content: a.content,
      misconceptions: a.misconceptions, related_codes: a.related_codes, require_confirm: a.require_confirm,
      ...(file ? { ...file, page_url: null } : a.page_url?.startsWith("/courseware/") ? { page_url: a.page_url } : {}),
    };
    const saved = await commitUploadedFile(file?.storage_path ?? null, existing?.storage_path ?? null, async () => {
      const res = existing
        ? await supabase.from("assets").update(row).eq("id", existing.id).select("id").single()
        : await supabase.from("assets").insert({ ...row, code: a.code, course_id: course.id }).select("id").single();
      if (res.error || !res.data) throw new Error(`「${a.title}」保存失败：${res.error?.message}`);
      return res.data;
    });
    ids.set(a.code, saved.id);
    if (a.questions) {
      const { error: deleteError } = await supabase.from("questions").delete().eq("asset_id", saved.id);
      if (deleteError) throw new Error(`「${a.title}」题目更新失败：${deleteError.message}`);
      if (a.questions.length) {
        const { error } = await supabase.from("questions").insert(a.questions.map((q, i) => ({ ...q, asset_id: saved.id, position: i })));
        if (error) throw new Error(`「${a.title}」题目保存失败：${error.message}`);
      }
    }
  }
  for (const r of pack.rubrics) {
    const ex = course.rubrics.find((x) => x.applies_to === r.applies_to);
    const clean = Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== null)) as NRubric;
    const { error } = ex ? await supabase.from("rubrics").update(clean).eq("id", ex.id)
      : await supabase.from("rubrics").insert({ ...clean, course_id: course.id, code: `import-${crypto.randomUUID()}`, title: r.applies_to });
    if (error) throw new Error(`评分标准保存失败：${error.message}`);
  }
  const flow = pack.flow.filter((c) => ids.has(c));
  if (flow.length) {
    let unit = course.units[0];
    if (!unit) {
      const { data, error } = await supabase.from("units").insert({ course_id: course.id, name: "第一单元", position: 0 }).select().single();
      if (error || !data) throw new Error(`单元保存失败：${error?.message}`);
      unit = data ? { ...data, lessons: [] } : undefined;
    }
    if (unit) {
      const { data: l, error } = await supabase.from("lessons").insert({ unit_id: unit.id, name: lessonName, position: unit.lessons.length }).select().single();
      if (error || !l) throw new Error(`课次保存失败：${error?.message}`);
      if (l) {
        const concepts = pack.assets.filter((a) => a.type === "concept" && !flow.includes(a.code)).map((a) => a.code);
        const all = [...concepts.slice(0, 1), ...flow];
        const { error: stepError } = await supabase.from("steps").insert(all.map((c, i) => ({ lesson_id: l.id, asset_id: ids.get(c) ?? null, label: pack.assets.find((a) => a.code === c)?.title ?? c, position: i })));
        if (stepError) {
          await supabase.from("lessons").delete().eq("id", l.id);
          throw new Error(`教学环节保存失败：${stepError.message}`);
        }
        return { lessonId: l.id, count: ids.size, warnings };
      }
    }
  }
  return { lessonId: null, count: ids.size, warnings };
}

export function exportPack(course: CourseBundle) {
  const flow = course.units.flatMap((u) => u.lessons.flatMap((l) => l.steps.map((s) => course.assets.find((a) => a.id === s.asset_id)?.code))).filter(Boolean);
  const data = {
    format: "xiaozhujiao-course", schemaVersion: "1.0",
    course: { name: course.name, description: course.description },
    assets: course.assets.map<NAsset>((a) => ({
      code: a.code, type: a.type, title: a.title, aliases: a.aliases, triggers: a.triggers, content: a.content,
      misconceptions: a.misconceptions, related_codes: a.related_codes, require_confirm: a.require_confirm,
      questions: a.type === "exercise" ? a.questions.map((q) => ({ text: q.text, options: q.options, answer: q.answer, concept_code: q.concept_code })) : null,
      file: a.storage_path?.split("/").pop() ?? null, page_url: a.page_url,
    })),
    lessonFlow: [...new Set(flow)],
    rubrics: course.rubrics.map(({ applies_to, score_correct, score_wrong, pass_threshold, feedback_correct, feedback_wrong, description }) => ({ applies_to, score_correct, score_wrong, pass_threshold, feedback_correct, feedback_wrong, description })),
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = `${course.name}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
