import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { coursesQuery } from "@/lib/courses";
import { DEFAULT_RUBRICS, DEFAULT_VOCAB } from "@/lib/defaults";
import { useVoiceAgent } from "@/components/voice-bot";

export const Route = createFileRoute("/_authenticated/courses/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "我的课程 · 小助教智能课堂" },
      { name: "description", content: "管理您的课程、单元与课次，选择一节课开始上课。" },
      { property: "og:title", content: "我的课程 · 小助教智能课堂" },
      { property: "og:description", content: "管理课程并开始上课。" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(coursesQuery),
  component: CoursesPage,
});

function CoursesPage() {
  const { data: courses } = useSuspenseQuery(coursesQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["courses"] });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await createNamed(name);
  };
  const createNamed = async (raw: string): Promise<string | null> => {
    if (!raw.trim()) return null;
    setBusy(true);
    const { data: c, error } = await supabase.from("courses").insert({ name: raw.trim() }).select().single();
    if (error || !c) { setBusy(false); toast.error("创建失败：" + error?.message); return null; }
    const { data: u } = await supabase.from("units").insert({ course_id: c.id, name: "第一单元", position: 0 }).select().single();
    if (u) await supabase.from("lessons").insert({ unit_id: u.id, name: "第 1 课", position: 0 });
    await supabase.from("vocabulary").insert(DEFAULT_VOCAB.map((v, i) => ({ ...v, course_id: c.id, position: i })));
    await supabase.from("rubrics").insert(DEFAULT_RUBRICS.map((r) => ({ ...r, course_id: c.id })));
    setBusy(false);
    setName("");
    await refresh();
    navigate({ to: "/courses/$courseId", params: { courseId: c.id } });
    return c.id;
  };

  const duplicate = async (id: string) => {
    const { error } = await supabase.rpc("duplicate_course", { _src: id });
    if (error) { toast.error("复制失败"); return false; }
    toast.success("已复制课程");
    await refresh();
    return true;
  };

  useVoiceAgent({
    screen: () => JSON.stringify({ page: "我的课程", courses: courses.map((c) => ({ name: c.name, assets: c.assets.length, lessons: c.units.flatMap((u) => u.lessons.map((l) => l.name)) })) }),
    tools: {
      list_courses: () => JSON.stringify({ count: courses.length, courses: courses.map((c) => ({ name: c.name, units: c.units.map((u) => ({ unit: u.name, lessons: u.lessons.map((l) => l.name) })), assets: c.assets.length })) }),
      create_course: async (a) => {
        const n = String(a["name"] ?? "").trim();
        if (!n) return JSON.stringify({ ok: false, error: "没有课程名称" });
        const id = await createNamed(n);
        return id ? JSON.stringify({ ok: true, created: n, note: "已打开备课页，可以接着说讲义或大纲让我排课" }) : JSON.stringify({ ok: false, error: "创建失败" });
      },
      duplicate_course: async (a) => {
        const n = String(a["name"] ?? "").trim();
        const c = courses.find((x) => x.name === n) ?? courses.find((x) => n && (x.name.includes(n) || n.includes(x.name)));
        if (!c) return JSON.stringify({ ok: false, error: `没找到课程「${n}」`, have: courses.map((x) => x.name) });
        return (await duplicate(c.id)) ? JSON.stringify({ ok: true, copied: c.name }) : JSON.stringify({ ok: false, error: "复制失败" });
      },
    },
  });

  const remove = async (id: string, n: string) => {
    if (!confirm(`确定删除「${n}」？课程下的所有课件、练习题和口令都会一起删除。`)) return;
    const { error } = await supabase.from("courses").delete().eq("id", id);
    if (error) { toast.error("删除失败"); return; }
    toast.success("已删除");
    refresh();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
        <div>
          <div className="label-caps">课程库</div>
          <h1 className="mt-1 font-display text-3xl font-bold">我的课程</h1>
        </div>
        <form onSubmit={create} className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="新课程名称，如：国际贸易实务"
            className="w-72 rounded-md border bg-card px-3 py-2 text-sm outline-none focus:border-primary" />
          <button disabled={busy} className="rounded-md bg-primary px-4 text-sm text-primary-foreground disabled:opacity-60">新建课程</button>
        </form>
      </div>

      {courses.length === 0 && <p className="text-muted-foreground">还没有课程，先在右上角新建一门吧。</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        {courses.map((c) => (
          <div key={c.id} className="panel flex flex-col p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold">{c.name}</h2>
                {c.description && <p className="mt-1 text-sm text-muted-foreground">{c.description}</p>}
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">{c.assets.length} 个课件</span>
            </div>
            <div className="mt-5 flex-1 space-y-3">
              {c.units.map((u) => (
                <div key={u.id}>
                  <div className="label-caps">{u.name}</div>
                  <ul className="mt-1 divide-y divide-dashed border-y border-dashed">
                    {u.lessons.map((l) => (
                      <li key={l.id} className="flex items-center justify-between py-2">
                        <span className="font-display">{l.name}</span>
                        <span className="flex items-center gap-3">
                          <Link to="/courses/$courseId" params={{ courseId: c.id }} search={{ lesson: l.id }} className="text-xs text-muted-foreground hover:text-foreground">备课</Link>
                          <Link to="/teach/$courseId/$lessonId" params={{ courseId: c.id, lessonId: l.id }}
                            className="rounded-md bg-foreground px-3 py-1 text-xs text-background">上课 →</Link>
                        </span>
                      </li>
                    ))}
                    {u.lessons.length === 0 && <li className="py-2 text-xs text-muted-foreground">暂无课次</li>}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mt-5 flex gap-4 border-t pt-4 text-sm">
              <Link to="/courses/$courseId" params={{ courseId: c.id }} className="font-medium text-primary">打开备课</Link>
              <button onClick={() => duplicate(c.id)} className="text-muted-foreground hover:text-foreground">复制</button>
              <button onClick={() => remove(c.id, c.name)} className="ml-auto text-muted-foreground hover:text-destructive">删除</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
