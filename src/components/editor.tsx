import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { courseQuery } from "@/lib/courses";

export function useCourse(courseId: string) {
  const { data } = useSuspenseQuery(courseQuery(courseId));
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["courses"] });
    return qc.invalidateQueries({ queryKey: ["course", courseId] });
  };
  return { course: data, refresh };
}

/** 执行一次写入，失败时提示，成功后刷新课程数据 */
export async function run(p: PromiseLike<{ error: { message: string } | null }>, refresh: () => unknown, ok?: string) {
  const { error } = await p;
  if (error) { toast.error("保存失败：" + error.message); return false; }
  if (ok) toast.success(ok);
  await refresh();
  return true;
}

type PosTable = "units" | "lessons" | "steps" | "questions" | "vocabulary";
/** 按新顺序重写 position */
export async function reorder(table: PosTable, ids: string[], refresh: () => unknown) {
  const results = await Promise.all(ids.map((id, i) => supabase.from(table).update({ position: i }).eq("id", id)));
  if (results.some((r) => r.error)) toast.error("排序保存失败");
  await refresh();
}
export function move<T>(arr: T[], from: number, to: number) {
  const next = [...arr];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x!);
  return next;
}

export function InlineText({ value, onSave, className = "", placeholder }: { value: string; onSave: (v: string) => unknown; className?: string; placeholder?: string }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  if (!editing)
    return (
      <button type="button" onClick={() => { setV(value); setEditing(true); }} title="点击修改"
        className={`text-left hover:underline hover:decoration-dashed hover:underline-offset-4 ${className}`}>
        {value || <span className="text-muted-foreground">{placeholder ?? "点击填写"}</span>}
      </button>
    );
  const commit = () => { setEditing(false); if (v.trim() !== value) onSave(v.trim()); };
  return (
    <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
      className={`rounded border bg-background px-2 py-0.5 outline-none focus:border-primary ${className}`} />
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string | undefined }) {
  return (
    <label className="block text-sm">
      <span className="label-caps">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
export const btnPrimary = "rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60";
export const btnGhost = "rounded-md border px-3 py-1.5 text-xs hover:bg-secondary";
