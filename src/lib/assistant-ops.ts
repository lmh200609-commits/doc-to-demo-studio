// 助教改课程的“改动提议”：模型只产出这些结构化改动，老师确认后才写入。
// validate / describe / courseContext 是纯函数（可测试）；applyOps / undoOps 负责写库。
import { supabase } from "@/integrations/supabase/client";
import type { CourseBundle } from "@/lib/courses";
import { typeLabel, type AssetType } from "@/lib/engine";

export type Op =
  | { op: "update_course"; name?: string; description?: string }
  | { op: "add_lesson"; unit_id: string; name: string }
  | { op: "add_step"; lesson_id: string; type: AssetType; title: string; content?: string; triggers?: string[]; at?: number }
  | { op: "update_asset"; code: string; title?: string; content?: string; triggers?: string[]; aliases?: string[]; misconceptions?: string; require_confirm?: boolean; related_codes?: string[] }
  | { op: "add_exercise"; lesson_id: string; title: string; triggers?: string[]; at?: number; questions: { text: string; options: string[]; answer: string }[] }
  | { op: "remove_step"; step_id: string }
  | { op: "move_step"; step_id: string; to: number }
  | { op: "set_question"; exercise_code: string; index: number; text?: string; options?: string[]; answer?: string; concept_code?: string | null }
  | { op: "remove_question"; exercise_code: string; index: number }
  | { op: "update_rubric"; applies_to: string; score_correct?: number; score_wrong?: number; pass_threshold?: number; feedback_correct?: string; feedback_wrong?: string }
  | { op: "add_command"; intent: string; phrase: string; keywords: string[] };

export type Undo = { table: "courses" | "lessons" | "steps" | "assets" | "questions" | "rubrics" | "vocabulary"; kind: "delete" | "update" | "insert"; id: string; row?: Record<string, unknown> };

const TYPES = Object.keys(typeLabel) as AssetType[];
export const INTENTS = ["WAKE", "STOP", "CONFIRM", "NEXT", "PREV", "REPEAT", "START_ANSWER", "JUDGE", "PLAY_ASSET"];
const str = (v: unknown) => (typeof v === "string" ? v.trim() : undefined);
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && !isNaN(+v) ? +v : undefined);
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** 校验模型给出的改动：引用不到的课次/环节/课件一律丢弃并说明原因 */
export function validateOps(raw: unknown, course: CourseBundle): { ops: Op[]; dropped: string[] } {
  const ops: Op[] = [];
  const dropped: string[] = [];
  const lessons = course.units.flatMap((u) => u.lessons);
  const steps = lessons.flatMap((l) => l.steps);
  const asset = (c: unknown) => course.assets.find((a) => a.code === c);
  for (const r of Array.isArray(raw) ? raw : []) {
    const o = (r ?? {}) as Record<string, unknown>;
    const bad = (why: string) => dropped.push(why);
    switch (o["op"]) {
      case "update_course": {
        const name = str(o["name"]);
        const description = typeof o["description"] === "string" ? o["description"].trim() : undefined;
        if ((o["name"] !== undefined && !name) || (!name && description === undefined)) { bad("修改课程：名称不能为空，或没有可修改的字段"); break; }
        ops.push(clean({ op: "update_course", name, description }) as Op); break;
      }
      case "add_lesson":
        if (!course.units.some((u) => u.id === o["unit_id"]) || !str(o["name"])) { bad("新增课次：找不到单元"); break; }
        ops.push({ op: "add_lesson", unit_id: o["unit_id"] as string, name: str(o["name"])! }); break;
      case "add_step": {
        const type = o["type"] as AssetType;
        if (!lessons.some((l) => l.id === o["lesson_id"])) { bad("新增环节：找不到课次"); break; }
        if (!TYPES.includes(type) || !str(o["title"])) { bad("新增环节：类型或标题不对"); break; }
        ops.push(clean({ op: "add_step", lesson_id: o["lesson_id"] as string, type, title: str(o["title"])!, content: str(o["content"]), triggers: list(o["triggers"]), at: num(o["at"]) }) as Op); break;
      }
      case "add_exercise": {
        if (!lessons.some((l) => l.id === o["lesson_id"])) { bad("新增练习：找不到课次"); break; }
        const qs = (Array.isArray(o["questions"]) ? o["questions"] : []).map((q) => {
          const x = (q ?? {}) as Record<string, unknown>;
          return { text: str(x["text"]) ?? "", options: list(x["options"]) ?? [], answer: (str(x["answer"]) ?? "") };
        }).filter((q) => q.text && q.answer).map((q) => (q.options.length ? { ...q, answer: q.answer.toUpperCase().slice(0, 1) } : q));
        if (!str(o["title"]) || !qs.length) { bad("新增练习：缺少标题或题目"); break; }
        ops.push(clean({ op: "add_exercise", lesson_id: o["lesson_id"] as string, title: str(o["title"])!, triggers: list(o["triggers"]), at: num(o["at"]), questions: qs }) as Op); break;
      }
      case "update_asset":
        if (!asset(o["code"])) { bad(`修改：找不到编号 ${String(o["code"])}`); break; }
        ops.push(clean({ op: "update_asset", code: o["code"] as string, title: str(o["title"]), content: typeof o["content"] === "string" ? o["content"] : undefined, triggers: list(o["triggers"]), aliases: list(o["aliases"]), misconceptions: str(o["misconceptions"]), require_confirm: typeof o["require_confirm"] === "boolean" ? o["require_confirm"] : undefined, related_codes: list(o["related_codes"]) }) as Op); break;
      case "remove_step":
      case "move_step":
        if (!steps.some((s) => s.id === o["step_id"])) { bad("找不到要调整的环节"); break; }
        if (o["op"] === "remove_step") ops.push({ op: "remove_step", step_id: o["step_id"] as string });
        else if (num(o["to"]) !== undefined) ops.push({ op: "move_step", step_id: o["step_id"] as string, to: num(o["to"])! });
        else bad("移动环节：没有目标位置");
        break;
      case "set_question":
      case "remove_question": {
        const ex = asset(o["exercise_code"]);
        const i = num(o["index"]);
        if (!ex || ex.type !== "exercise" || !i || i < 1) { bad("题目：找不到练习题组或题号"); break; }
        if (o["op"] === "remove_question") { if (i > ex.questions.length) { bad(`没有第 ${i} 题`); break; } ops.push({ op: "remove_question", exercise_code: ex.code, index: i }); break; }
        const answer = str(o["answer"])?.toUpperCase();
        if (i > ex.questions.length && !str(o["text"])) { bad("新题目缺少题干"); break; }
        ops.push(clean({ op: "set_question", exercise_code: ex.code, index: Math.min(i, ex.questions.length + 1), text: str(o["text"]), options: list(o["options"]), answer, concept_code: o["concept_code"] === null ? null : str(o["concept_code"]) }) as Op); break;
      }
      case "update_rubric":
        if (!course.rubrics.some((x) => x.applies_to === o["applies_to"])) { bad("找不到这类评分标准"); break; }
        ops.push(clean({ op: "update_rubric", applies_to: o["applies_to"] as string, score_correct: num(o["score_correct"]), score_wrong: num(o["score_wrong"]), pass_threshold: num(o["pass_threshold"]), feedback_correct: str(o["feedback_correct"]), feedback_wrong: str(o["feedback_wrong"]) }) as Op); break;
      case "add_command": {
        const kw = list(o["keywords"]) ?? [];
        if (!INTENTS.includes(o["intent"] as string) || (!str(o["phrase"]) && !kw.length)) { bad("新口令：动作或说法不对"); break; }
        const phrase = str(o["phrase"]) ?? kw[0]!;
        ops.push({ op: "add_command", intent: o["intent"] as string, phrase, keywords: kw.length ? kw : [phrase] }); break;
      }
      default: bad(`不认识的操作 ${String(o["op"])}`);
    }
  }
  return { ops, dropped };
}

/** 把改动翻译成老师能看懂的一句话 */
export function describeOp(op: Op, course: CourseBundle): string {
  const lessons = course.units.flatMap((u) => u.lessons);
  const steps = lessons.flatMap((l) => l.steps);
  const title = (code: string) => course.assets.find((a) => a.code === code)?.title ?? code;
  const stepName = (id: string) => { const s = steps.find((x) => x.id === id); return s ? course.assets.find((a) => a.id === s.asset_id)?.title ?? s.label : "环节"; };
  switch (op.op) {
    case "update_course": return `「${course.name}」${[op.name && `课程名称改为「${op.name}」`, op.description !== undefined && "修改课程简介"].filter(Boolean).join("；")}`;
    case "add_lesson": return `新增课次「${op.name}」`;
    case "add_step": return `在「${lessons.find((l) => l.id === op.lesson_id)?.name}」新增${typeLabel[op.type]}「${op.title}」${op.triggers?.length ? `，口令：${op.triggers.join("、")}` : ""}`;
    case "add_exercise": return `在「${lessons.find((l) => l.id === op.lesson_id)?.name}」新增练习「${op.title}」，共 ${op.questions.length} 题：${op.questions.map((q, i) => `${i + 1}. ${q.text}${q.options.length ? `（答案 ${q.answer}）` : "（简答）"}`).join("  ")}`;
    case "update_asset": {
      const parts: string[] = [];
      if (op.title) parts.push(`标题改为「${op.title}」`);
      if (op.content !== undefined) parts.push("修改内容");
      if (op.triggers) parts.push(`口令设为：${op.triggers.join("、") || "（无）"}`);
      if (op.aliases) parts.push(`别名设为：${op.aliases.join("、") || "（无）"}`);
      if (op.misconceptions) parts.push("修改常见误解");
      if (op.require_confirm !== undefined) parts.push(op.require_confirm ? "执行前需确认" : "不再需要确认");
      if (op.related_codes) parts.push(`补救关联：${op.related_codes.map(title).join("、")}`);
      return `「${title(op.code)}」${parts.join("；")}`;
    }
    case "remove_step": return `从流程中移除「${stepName(op.step_id)}」（课件本身保留）`;
    case "move_step": return `把「${stepName(op.step_id)}」移到第 ${op.to} 位`;
    case "set_question": {
      const ex = course.assets.find((a) => a.code === op.exercise_code)!;
      const isNew = op.index > ex.questions.length;
      const parts = [op.text && `题干：${op.text}`, op.options && `选项：${op.options.join(" / ")}`, op.answer && `答案 ${op.answer}`].filter(Boolean);
      return `${ex.title} ${isNew ? "新增" : "修改"}第 ${op.index} 题${parts.length ? "：" + parts.join("；") : ""}`;
    }
    case "remove_question": return `${title(op.exercise_code)} 删除第 ${op.index} 题`;
    case "update_rubric": {
      const n = op.applies_to === "choice" ? "选择题" : op.applies_to === "experiment-order" ? "实验" : op.applies_to;
      const parts = [op.score_correct !== undefined && `答对 ${op.score_correct} 分`, op.score_wrong !== undefined && `答错 ${op.score_wrong} 分`, op.pass_threshold !== undefined && `及格线 ${op.pass_threshold}`, op.feedback_correct && "改答对评语", op.feedback_wrong && "改答错评语"].filter(Boolean);
      return `${n}评分：${parts.join("，")}`;
    }
    case "add_command": return `新增口令：说「${op.keywords.join("」或「")}」→ ${op.intent}`;
  }
}

/** 给模型看的课程概况（只含编号和必要字段，控制长度） */
export function courseContext(course: CourseBundle, lessonId?: string) {
  const cut = (s: string, n = 120) => (s.length > n ? s.slice(0, n) + "…" : s);
  return {
    course: course.name,
    description: course.description,
    current_lesson_id: lessonId ?? null,
    units: course.units.map((u) => ({
      unit_id: u.id, name: u.name,
      lessons: u.lessons.map((l) => ({
        lesson_id: l.id, name: l.name,
        steps: l.steps.map((s, i) => ({ step_id: s.id, position: i + 1, asset_code: course.assets.find((a) => a.id === s.asset_id)?.code ?? null })),
      })),
    })),
    assets: course.assets.map((a) => ({
      code: a.code, type: a.type, title: a.title, content: cut(a.content), triggers: a.triggers, aliases: a.aliases, related_codes: a.related_codes, require_confirm: a.require_confirm,
      ...(a.type === "exercise" ? { questions: a.questions.map((q, i) => ({ index: i + 1, text: cut(q.text, 80), options: q.options, answer: q.answer, concept_code: q.concept_code })) } : {}),
    })),
    rubrics: course.rubrics.map((r) => ({ applies_to: r.applies_to, score_correct: r.score_correct, score_wrong: r.score_wrong, pass_threshold: r.pass_threshold, feedback_correct: r.feedback_correct, feedback_wrong: r.feedback_wrong })),
    commands: course.vocabulary.map((v) => ({ intent: v.intent, keywords: v.keywords })),
  };
}

const PREFIX: Record<AssetType, string> = { script: "S", concept: "C", animation: "anim", video: "vid", audio: "aud", image: "img", exercise: "ex", experiment: "exp" };
async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

/** 依次执行改动，返回撤销所需的记录（倒序执行即可复原） */
export async function applyOps(ops: Op[], course: CourseBundle): Promise<Undo[]> {
  const undo: Undo[] = [];
  const added: Record<string, number> = {}; // 同一批里连续新增环节时依次往后排
  const stepsOf = (lessonId: string) => course.units.flatMap((u) => u.lessons).find((l) => l.id === lessonId)?.steps ?? [];
  const reposition = async (ids: string[], prev: { id: string; position: number }[]) => {
    for (const p of prev) undo.push({ table: "steps", kind: "update", id: p.id, row: { position: p.position } });
    await Promise.all(ids.map((id, i) => must(supabase.from("steps").update({ position: i }).eq("id", id))));
  };
  for (const op of ops) {
    switch (op.op) {
      case "update_course": {
        const { op: _, ...patch } = op;
        const previous = await must(supabase.from("courses").select("name,description").eq("id", course.id).single());
        await must(supabase.from("courses").update(patch).eq("id", course.id).select("id").single());
        undo.push({ table: "courses", kind: "update", id: course.id, row: Object.fromEntries(Object.keys(patch).map((k) => [k, previous[k as keyof typeof previous]])) });
        break;
      }
      case "add_lesson": {
        const unit = course.units.find((u) => u.id === op.unit_id)!;
        const r = await must(supabase.from("lessons").insert({ unit_id: op.unit_id, name: op.name, position: unit.lessons.length }).select("id").single());
        undo.push({ table: "lessons", kind: "delete", id: r.id }); break;
      }
      case "add_step":
      case "add_exercise": {
        const type = op.op === "add_exercise" ? "exercise" : op.type;
        const code = `${PREFIX[type]}-${Math.random().toString(36).slice(2, 6)}`;
        const content = op.op === "add_step" ? op.content ?? "" : "";
        const a = await must(supabase.from("assets").insert({ course_id: course.id, code, type, title: op.title, content, triggers: op.triggers ?? [] }).select("id").single());
        if (op.op === "add_exercise") await must(supabase.from("questions").insert(op.questions.map((q, i) => ({ asset_id: a.id, text: q.text, options: q.options, answer: q.answer, position: i }))));
        undo.push({ table: "assets", kind: "delete", id: a.id });
        const existing = stepsOf(op.lesson_id);
        const pos = existing.length + (added[op.lesson_id] ?? 0);
        added[op.lesson_id] = (added[op.lesson_id] ?? 0) + 1;
        const s = await must(supabase.from("steps").insert({ lesson_id: op.lesson_id, asset_id: a.id, label: op.title, position: pos }).select("id").single());
        undo.push({ table: "steps", kind: "delete", id: s.id });
        if (op.at && op.at <= existing.length && pos === existing.length) {
          const ids = existing.map((x) => x.id);
          ids.splice(op.at - 1, 0, s.id);
          await reposition(ids, existing);
        }
        break;
      }
      case "update_asset": {
        const a = course.assets.find((x) => x.code === op.code)!;
        const { op: _, code: __, ...patch } = op;
        undo.push({ table: "assets", kind: "update", id: a.id, row: Object.fromEntries(Object.keys(patch).map((k) => [k, (a as Record<string, unknown>)[k]])) });
        await must(supabase.from("assets").update(patch).eq("id", a.id)); break;
      }
      case "remove_step": {
        const s = course.units.flatMap((u) => u.lessons).flatMap((l) => l.steps).find((x) => x.id === op.step_id)!;
        await must(supabase.from("steps").delete().eq("id", s.id));
        undo.push({ table: "steps", kind: "insert", id: s.id, row: { id: s.id, lesson_id: s.lesson_id, asset_id: s.asset_id, label: s.label, position: s.position } }); break;
      }
      case "move_step": {
        const lesson = course.units.flatMap((u) => u.lessons).find((l) => l.steps.some((x) => x.id === op.step_id))!;
        const ids = lesson.steps.map((x) => x.id).filter((id) => id !== op.step_id);
        ids.splice(Math.max(0, Math.min(op.to - 1, ids.length)), 0, op.step_id);
        await reposition(ids, lesson.steps); break;
      }
      case "set_question": {
        const ex = course.assets.find((a) => a.code === op.exercise_code)!;
        const q = ex.questions[op.index - 1];
        const patch = clean({ text: op.text, options: op.options, answer: op.answer, concept_code: op.concept_code });
        if (q) {
          undo.push({ table: "questions", kind: "update", id: q.id, row: Object.fromEntries(Object.keys(patch).map((k) => [k, (q as Record<string, unknown>)[k]])) });
          await must(supabase.from("questions").update(patch as never).eq("id", q.id));
        } else {
          const r = await must(supabase.from("questions").insert({ asset_id: ex.id, text: op.text ?? "", options: op.options ?? [], answer: op.answer ?? "", concept_code: op.concept_code ?? null, position: ex.questions.length }).select("id").single());
          undo.push({ table: "questions", kind: "delete", id: r.id });
        }
        break;
      }
      case "remove_question": {
        const ex = course.assets.find((a) => a.code === op.exercise_code)!;
        const q = ex.questions[op.index - 1]!;
        await must(supabase.from("questions").delete().eq("id", q.id));
        undo.push({ table: "questions", kind: "insert", id: q.id, row: { id: q.id, asset_id: q.asset_id, text: q.text, options: q.options, answer: q.answer, concept_code: q.concept_code, position: q.position } }); break;
      }
      case "update_rubric": {
        const r = course.rubrics.find((x) => x.applies_to === op.applies_to)!;
        const { op: _, applies_to: __, ...patch } = op;
        undo.push({ table: "rubrics", kind: "update", id: r.id, row: Object.fromEntries(Object.keys(patch).map((k) => [k, (r as Record<string, unknown>)[k]])) });
        await must(supabase.from("rubrics").update(patch).eq("id", r.id)); break;
      }
      case "add_command": {
        const r = await must(supabase.from("vocabulary").insert({ course_id: course.id, intent: op.intent, phrase: op.phrase, keywords: op.keywords, position: course.vocabulary.length }).select("id").single());
        undo.push({ table: "vocabulary", kind: "delete", id: r.id }); break;
      }
    }
  }
  return undo;
}

export async function undoOps(undo: Undo[]) {
  for (const u of [...undo].reverse()) {
    const t = supabase.from(u.table) as any;
    if (u.kind === "delete") await must(t.delete().eq("id", u.id));
    else if (u.kind === "update") await must(t.update(u.row).eq("id", u.id));
    else await must(t.insert(u.row));
  }
}
