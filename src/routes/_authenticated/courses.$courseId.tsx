import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { courseQuery } from "@/lib/courses";
import { isMissing } from "@/lib/engine";

export const Route = createFileRoute("/_authenticated/courses/$courseId")({
  head: () => ({
    meta: [
      { title: "编辑课程 · 小助教智能课堂" },
      { name: "description", content: "编排课程目录、课件、练习题、口令和评判标准。" },
      { property: "og:title", content: "编辑课程 · 小助教智能课堂" },
      { property: "og:description", content: "编排课程目录、课件、练习题、口令和评判标准。" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(courseQuery(params.courseId)),
  component: CourseLayout,
  errorComponent: ({ error }) => <p className="text-destructive">{(error as Error).message}</p>,
});

function CourseLayout() {
  const { courseId } = Route.useParams();
  const { data: c } = useSuspenseQuery(courseQuery(courseId));
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const [desc, setDesc] = useState(c.description);
  const missing = c.assets.filter(isMissing).length;

  const save = async () => {
    const { error } = await supabase.from("courses").update({ name, description: desc }).eq("id", c.id);
    if (error) { toast.error("保存失败"); return; }
    setEditing(false);
    qc.invalidateQueries({ queryKey: ["course", c.id] });
    qc.invalidateQueries({ queryKey: ["courses"] });
  };

  const tabs = [
    { to: "/courses/$courseId", label: "课程目录", exact: true },
    { to: "/courses/$courseId/assets", label: `课件库 · ${c.assets.length}${missing ? `（${missing} 缺失）` : ""}` },
    { to: "/courses/$courseId/exercises", label: "练习题" },
    { to: "/courses/$courseId/vocabulary", label: "口令词表" },
    { to: "/courses/$courseId/rubrics", label: "评判标准" },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="border-b pb-4">
        <Link to="/courses" className="text-xs text-muted-foreground hover:text-foreground">← 我的课程</Link>
        {editing ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border bg-card px-3 py-2 font-display text-xl" />
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="课程简介" className="min-w-80 flex-1 rounded-md border bg-card px-3 py-2 text-sm" />
            <button onClick={save} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">保存</button>
            <button onClick={() => setEditing(false)} className="text-sm text-muted-foreground">取消</button>
          </div>
        ) : (
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="font-display text-3xl font-bold">{c.name}</h1>
            <button onClick={() => setEditing(true)} className="text-xs text-muted-foreground underline underline-offset-4">改名</button>
          </div>
        )}
        <nav className="mt-4 flex flex-wrap gap-5 text-sm">
          {tabs.map((t) => (
            <Link key={t.to} to={t.to} params={{ courseId }} activeOptions={{ exact: "exact" in t }}
              className="border-b-2 border-transparent pb-1.5 text-muted-foreground hover:text-foreground"
              activeProps={{ className: "border-primary! text-foreground font-medium" }}>{t.label}</Link>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
