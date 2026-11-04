import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { InlineText, btnGhost, move, reorder, run, useCourse } from "@/components/editor";
import { typeLabel, type AssetType } from "@/lib/engine";
import type { LessonFull } from "@/lib/courses";

export const Route = createFileRoute("/_authenticated/courses/$courseId/")({
  component: Outline,
});

function Outline() {
  const { courseId } = Route.useParams();
  const { course, refresh } = useCourse(courseId);

  const addUnit = () => run(supabase.from("units").insert({ course_id: courseId, name: `第${course.units.length + 1}单元`, position: course.units.length }), refresh);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">按“单元 → 课次 → 教学步骤”整理课程。每个步骤绑定一个课件，上课时点步骤或说出口令即可展示。步骤可以拖动调整顺序。</p>
      {course.units.map((u, ui) => (
        <section key={u.id} className="panel">
          <div className="flex items-center gap-3 border-b px-5 py-3">
            <span className="label-caps">单元</span>
            <InlineText value={u.name} className="font-display text-lg font-bold" onSave={(name) => run(supabase.from("units").update({ name }).eq("id", u.id), refresh)} />
            <div className="ml-auto flex gap-2">
              <button disabled={ui === 0} onClick={() => reorder("units", move(course.units, ui, ui - 1).map((x) => x.id), refresh)} className={btnGhost}>上移</button>
              <button disabled={ui === course.units.length - 1} onClick={() => reorder("units", move(course.units, ui, ui + 1).map((x) => x.id), refresh)} className={btnGhost}>下移</button>
              <button onClick={() => confirm(`删除「${u.name}」及其所有课次？`) && run(supabase.from("units").delete().eq("id", u.id), refresh)} className={`${btnGhost} hover:text-destructive`}>删除</button>
            </div>
          </div>
          <div className="divide-y">
            {u.lessons.map((l) => <LessonBlock key={l.id} lesson={l} courseId={courseId} />)}
          </div>
          <div className="px-5 py-3">
            <button onClick={() => run(supabase.from("lessons").insert({ unit_id: u.id, name: `第 ${u.lessons.length + 1} 课`, position: u.lessons.length }), refresh)} className="text-sm text-primary">＋ 添加课次</button>
          </div>
        </section>
      ))}
      <button onClick={addUnit} className="w-full rounded-md border border-dashed py-4 text-sm text-muted-foreground hover:border-foreground hover:text-foreground">＋ 添加单元</button>
    </div>
  );
}

function LessonBlock({ lesson, courseId }: { lesson: LessonFull; courseId: string }) {
  const { course, refresh } = useCourse(courseId);
  const [drag, setDrag] = useState<number | null>(null);
  const [newAsset, setNewAsset] = useState("");
  const assetById = new Map(course.assets.map((a) => [a.id, a]));

  const addStep = async () => {
    const a = assetById.get(newAsset);
    if (!a) return;
    await run(supabase.from("steps").insert({ lesson_id: lesson.id, label: a.title, asset_id: a.id, position: lesson.steps.length }), refresh);
    setNewAsset("");
  };

  const drop = (to: number) => {
    if (drag === null || drag === to) return setDrag(null);
    reorder("steps", move(lesson.steps, drag, to).map((s) => s.id), refresh);
    setDrag(null);
  };

  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <InlineText value={lesson.name} className="font-display text-lg" onSave={(name) => run(supabase.from("lessons").update({ name }).eq("id", lesson.id), refresh)} />
        <div className="ml-auto flex items-center gap-2">
          <Link to="/teach/$courseId/$lessonId" params={{ courseId, lessonId: lesson.id }} className="rounded-md bg-foreground px-3 py-1.5 text-xs text-background">开始上课 →</Link>
          <button onClick={() => confirm(`删除课次「${lesson.name}」？`) && run(supabase.from("lessons").delete().eq("id", lesson.id), refresh)} className={`${btnGhost} hover:text-destructive`}>删除</button>
        </div>
      </div>
      <ol className="mt-3 space-y-1.5">
        {lesson.steps.map((s, i) => {
          const a = s.asset_id ? assetById.get(s.asset_id) : undefined;
          return (
            <li key={s.id} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(i)}
              className={`flex items-center gap-3 rounded-md border bg-background px-3 py-2 text-sm ${drag === i ? "opacity-50" : ""}`}>
              <span className="cursor-grab text-muted-foreground" title="拖动排序">⠿</span>
              <span className="flex h-5 w-5 items-center justify-center rounded-full border text-[11px]">{i + 1}</span>
              <InlineText value={s.label} onSave={(label) => run(supabase.from("steps").update({ label }).eq("id", s.id), refresh)} />
              <select value={s.asset_id ?? ""} onChange={(e) => run(supabase.from("steps").update({ asset_id: e.target.value || null }).eq("id", s.id), refresh)}
                className="ml-auto max-w-64 rounded border bg-card px-2 py-1 text-xs">
                <option value="">（未绑定课件）</option>
                {course.assets.map((x) => <option key={x.id} value={x.id}>{typeLabel[x.type as AssetType]} · {x.title}</option>)}
              </select>
              {!a && <span className="text-xs text-destructive">未绑定</span>}
              <button onClick={() => run(supabase.from("steps").delete().eq("id", s.id), refresh)} className="text-xs text-muted-foreground hover:text-destructive">移除</button>
            </li>
          );
        })}
      </ol>
      <div className="mt-2 flex gap-2">
        <select value={newAsset} onChange={(e) => setNewAsset(e.target.value)} className="rounded-md border bg-card px-2 py-1.5 text-xs">
          <option value="">选择一个课件作为新步骤…</option>
          {course.assets.map((x) => <option key={x.id} value={x.id}>{typeLabel[x.type as AssetType]} · {x.title}</option>)}
        </select>
        <button disabled={!newAsset} onClick={addStep} className={btnGhost}>＋ 添加步骤</button>
      </div>
    </div>
  );
}
