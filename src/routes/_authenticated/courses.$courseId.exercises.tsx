import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Field, InlineText, btnGhost, btnPrimary, inputCls, move, reorder, run, useCourse } from "@/components/editor";
import type { AssetFull, Question } from "@/lib/courses";

export const Route = createFileRoute("/_authenticated/courses/$courseId/exercises")({
  component: ExercisesPage,
});

function ExercisesPage() {
  const { courseId } = Route.useParams();
  const { course, refresh } = useCourse(courseId);
  const sets = course.assets.filter((a) => a.type === "exercise");

  const addSet = () => {
    const n = sets.length + 1;
    run(supabase.from("assets").insert({ course_id: courseId, type: "exercise", code: `ex-${String(n).padStart(3, "0")}`, title: `第 ${n} 套练习题`, aliases: [`第${n}套`], triggers: [`调出第${n}套`] }), refresh);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">每套练习题是一个课件，可以绑定到教学步骤。学生口头作答后按“选择题评判”标准打分。</p>
        <button onClick={addSet} className={btnPrimary}>＋ 新建一套</button>
      </div>
      {sets.length === 0 && <p className="text-muted-foreground">还没有练习题。</p>}
      {sets.map((s) => <SetBlock key={s.id} set={s} courseId={courseId} />)}
    </div>
  );
}

function SetBlock({ set, courseId }: { set: AssetFull; courseId: string }) {
  const { course, refresh } = useCourse(courseId);
  const [editing, setEditing] = useState<Question | "new" | null>(null);
  const concepts = course.assets.filter((a) => a.type === "concept");
  const qs = set.questions;

  return (
    <section className="panel">
      <div className="flex items-center gap-3 border-b px-5 py-3">
        <InlineText value={set.title} className="font-display text-xl font-bold" onSave={(title) => run(supabase.from("assets").update({ title }).eq("id", set.id), refresh)} />
        <span className="font-mono text-xs text-muted-foreground">{set.code}</span>
        <button onClick={() => setEditing("new")} className={`${btnGhost} ml-auto`}>＋ 添加题目</button>
      </div>
      <ol className="divide-y divide-dashed">
        {qs.map((q, i) => (
          <li key={q.id} className="px-5 py-4">
            {editing !== "new" && editing?.id === q.id ? (
              <QuestionForm setId={set.id} q={q} position={i} concepts={concepts} onDone={() => setEditing(null)} refresh={refresh} />
            ) : (
              <div className="flex gap-4">
                <span className="font-display text-xl text-primary">{i + 1}.</span>
                <div className="flex-1">
                  <p className="font-display text-lg">{q.text}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-sm">
                    {q.options.map((o) => <span key={o} className={`rounded border px-2 py-1 ${o.trim().toUpperCase().startsWith(q.answer) ? "border-success bg-success/10" : ""}`}>{o}</span>)}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">答案 {q.answer}{q.concept_code && ` · 关联概念 ${q.concept_code}`}</p>
                </div>
                <div className="flex shrink-0 flex-col gap-1 text-xs">
                  <button onClick={() => setEditing(q)} className="text-primary">编辑</button>
                  <button disabled={i === 0} onClick={() => reorder("questions", move(qs, i, i - 1).map((x) => x.id), refresh)} className="text-muted-foreground disabled:opacity-30">上移</button>
                  <button disabled={i === qs.length - 1} onClick={() => reorder("questions", move(qs, i, i + 1).map((x) => x.id), refresh)} className="text-muted-foreground disabled:opacity-30">下移</button>
                  <button onClick={() => run(supabase.from("questions").delete().eq("id", q.id), refresh)} className="text-muted-foreground hover:text-destructive">删除</button>
                </div>
              </div>
            )}
          </li>
        ))}
        {editing === "new" && (
          <li className="px-5 py-4"><QuestionForm setId={set.id} q={null} position={qs.length} concepts={concepts} onDone={() => setEditing(null)} refresh={refresh} /></li>
        )}
      </ol>
      {qs.length === 0 && editing !== "new" && <p className="px-5 py-4 text-sm text-muted-foreground">这套还没有题目。</p>}
    </section>
  );
}

function QuestionForm({ setId, q, position, concepts, onDone, refresh }: {
  setId: string; q: Question | null; position: number; concepts: AssetFull[]; onDone: () => void; refresh: () => unknown;
}) {
  const [text, setText] = useState(q?.text ?? "");
  const [options, setOptions] = useState(q?.options.join("\n") ?? "A. \nB. \nC. ");
  const [answer, setAnswer] = useState(q?.answer ?? "A");
  const [concept, setConcept] = useState(q?.concept_code ?? "");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = options.split("\n").map((s) => s.trim()).filter(Boolean);
    if (!text.trim() || opts.length < 2) { toast.error("请填写题干和至少两个选项"); return; }
    const row = { text: text.trim(), options: opts, answer: answer.trim().toUpperCase(), concept_code: concept || null };
    const ok = await run(q ? supabase.from("questions").update(row).eq("id", q.id) : supabase.from("questions").insert({ ...row, asset_id: setId, position }), refresh);
    if (ok) onDone();
  };

  return (
    <form onSubmit={save} className="space-y-3">
      <Field label="题干"><input value={text} onChange={(e) => setText(e.target.value)} className={inputCls} /></Field>
      <div className="grid gap-3 md:grid-cols-[1fr_120px_200px]">
        <Field label="选项（每行一个，以字母开头）"><textarea rows={4} value={options} onChange={(e) => setOptions(e.target.value)} className={inputCls} /></Field>
        <Field label="正确答案">
          <select value={answer} onChange={(e) => setAnswer(e.target.value)} className={inputCls}>
            {["A", "B", "C", "D", "E", "F"].map((l) => <option key={l}>{l}</option>)}
          </select>
        </Field>
        <Field label="关联概念" hint="答错时显示这条解释">
          <select value={concept} onChange={(e) => setConcept(e.target.value)} className={inputCls}>
            <option value="">不关联</option>
            {concepts.map((c) => <option key={c.id} value={c.code}>{c.code} · {c.title}</option>)}
          </select>
        </Field>
      </div>
      <div className="flex gap-2">
        <button className={btnPrimary}>保存题目</button>
        <button type="button" onClick={onDone} className={btnGhost}>取消</button>
      </div>
    </form>
  );
}
