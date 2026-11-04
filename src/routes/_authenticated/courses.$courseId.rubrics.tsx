import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Field, btnPrimary, inputCls, run, useCourse } from "@/components/editor";
import { DEFAULT_RUBRICS } from "@/lib/defaults";
import type { Rubric } from "@/lib/courses";

export const Route = createFileRoute("/_authenticated/courses/$courseId/rubrics")({
  component: RubricsPage,
});

function RubricsPage() {
  const { courseId } = Route.useParams();
  const { course, refresh } = useCourse(courseId);
  const missing = DEFAULT_RUBRICS.filter((d) => !course.rubrics.some((r) => r.applies_to === d.applies_to));

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        反馈话术里可以用占位符：选择题用 <code>{"{answer}"}</code>（正确答案）、<code>{"{explanation}"}</code>（关联概念解释）；排序实验用 <code>{"{correct}"}</code>、<code>{"{student}"}</code>。
      </p>
      {missing.length > 0 && (
        <button onClick={() => run(supabase.from("rubrics").insert(missing.map((m) => ({ ...m, course_id: courseId }))), refresh)} className={btnPrimary}>补上缺少的默认评判标准</button>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        {course.rubrics.map((r) => <RubricCard key={r.id} r={r} refresh={refresh} />)}
      </div>
    </div>
  );
}

function RubricCard({ r, refresh }: { r: Rubric; refresh: () => unknown }) {
  const [v, setV] = useState(r);
  const set = <K extends keyof Rubric>(k: K, val: Rubric[K]) => setV((x) => ({ ...x, [k]: val }));
  const dirty = JSON.stringify(v) !== JSON.stringify(r);
  const save = () => run(supabase.from("rubrics").update({
    title: v.title, description: v.description, score_correct: v.score_correct, score_wrong: v.score_wrong,
    pass_threshold: v.pass_threshold, feedback_correct: v.feedback_correct, feedback_wrong: v.feedback_wrong,
  }).eq("id", r.id), refresh, "评判标准已保存");

  return (
    <div className="panel space-y-4 p-6">
      <div className="flex items-baseline justify-between gap-3">
        <input value={v.title} onChange={(e) => set("title", e.target.value)} className="flex-1 bg-transparent font-display text-xl font-bold outline-none" />
        <span className="font-mono text-xs text-muted-foreground">{r.code} · {r.applies_to === "choice" ? "选择题" : "排序实验"}</span>
      </div>
      <Field label="说明"><textarea rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} className={inputCls} /></Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="答对得分"><input type="number" value={v.score_correct} onChange={(e) => set("score_correct", Number(e.target.value))} className={inputCls} /></Field>
        <Field label="答错得分"><input type="number" value={v.score_wrong} onChange={(e) => set("score_wrong", Number(e.target.value))} className={inputCls} /></Field>
        <Field label="及格线"><input type="number" value={v.pass_threshold} onChange={(e) => set("pass_threshold", Number(e.target.value))} className={inputCls} /></Field>
      </div>
      <Field label="答对时的反馈"><textarea rows={2} value={v.feedback_correct} onChange={(e) => set("feedback_correct", e.target.value)} className={inputCls} /></Field>
      <Field label="答错时的反馈"><textarea rows={2} value={v.feedback_wrong} onChange={(e) => set("feedback_wrong", e.target.value)} className={inputCls} /></Field>
      <button disabled={!dirty} onClick={save} className={btnPrimary}>保存</button>
    </div>
  );
}
