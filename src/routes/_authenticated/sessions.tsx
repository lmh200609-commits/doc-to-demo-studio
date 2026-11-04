import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { sessionsQuery, type SessionFull } from "@/lib/courses";

export const Route = createFileRoute("/_authenticated/sessions")({
  head: () => ({
    meta: [
      { title: "课堂记录 · 小助教智能课堂" },
      { name: "description", content: "查看每节课的指令、作答、得分和最常出错的知识点，可导出表格。" },
      { property: "og:title", content: "课堂记录 · 小助教智能课堂" },
      { property: "og:description", content: "每节课的完整记录与成绩。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { id?: string } => (typeof s["id"] === "string" ? { id: s["id"] } : {}),
  loader: ({ context }) => context.queryClient.ensureQueryData(sessionsQuery),
  component: SessionsPage,
});

const fmt = (d: string) => new Date(d).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const time = (d: string) => new Date(d).toLocaleTimeString("zh-CN", { hour12: false });

function stats(s: SessionFull) {
  const cmds = s.session_events.filter((e) => e.kind === "command").length;
  const actions = s.session_events.filter((e) => e.kind === "action").length;
  const avg = s.answers.length ? Math.round(s.answers.reduce((x, a) => x + a.score, 0) / s.answers.length) : null;
  const mins = s.ended_at ? Math.max(1, Math.round((+new Date(s.ended_at) - +new Date(s.started_at)) / 60000)) : null;
  return { cmds, actions, avg, mins };
}

function exportCsv(s: SessionFull) {
  const rows = [["时间", "谁", "类型", "内容"]];
  const merged = [
    ...s.session_events.map((e) => [time(e.created_at), e.who, e.kind, e.text, e.created_at]),
    ...s.answers.map((a) => [time(a.created_at), "学生", "作答", `${a.asset_title}｜回答：${a.student_text}｜${a.score} 分｜${a.comment}`, a.created_at]),
  ].sort((a, b) => a[4]!.localeCompare(b[4]!));
  for (const r of merged) rows.push(r.slice(0, 4) as string[]);
  const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `${s.lesson_name}-${s.started_at.slice(0, 10)}.csv`;
  a.click();
}

function SessionsPage() {
  const { data } = useSuspenseQuery(sessionsQuery);
  const { id } = Route.useSearch();
  const cur = data.find((s) => s.id === id) ?? data[0];

  if (data.length === 0)
    return (
      <div className="py-16 text-center">
        <h1 className="font-display text-3xl font-bold">还没有课堂记录</h1>
        <p className="mt-2 text-muted-foreground">上完一节课后，这里会自动出现指令、作答和成绩。</p>
        <Link to="/courses" className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">去上课</Link>
      </div>
    );

  return (
    <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
      <aside>
        <h1 className="mb-3 font-display text-2xl font-bold">课堂记录</h1>
        <ul className="panel divide-y">
          {data.map((s) => {
            const st = stats(s);
            return (
              <li key={s.id}>
                <Link to="/sessions" search={{ id: s.id }} className={`block p-3 text-sm hover:bg-secondary ${cur?.id === s.id ? "bg-secondary" : ""}`}>
                  <div className="font-medium">{s.lesson_name}</div>
                  <div className="text-xs text-muted-foreground">{fmt(s.started_at)} · {s.answers.length} 次作答{st.avg !== null && ` · 平均 ${st.avg} 分`}</div>
                </Link>
              </li>
            );
          })}
        </ul>
      </aside>
      {cur && <Detail s={cur} />}
    </div>
  );
}

function Detail({ s }: { s: SessionFull }) {
  const st = stats(s);
  const wrong = new Map<string, number>();
  for (const a of s.answers) if (a.score < 100) wrong.set(a.asset_title, (wrong.get(a.asset_title) ?? 0) + 1);
  const timeline = [
    ...s.session_events.map((e) => ({ at: e.created_at, who: e.who, text: e.text })),
    ...s.answers.map((a) => ({ at: a.created_at, who: "评判", text: `${a.asset_title}：同学回答“${a.student_text}”，${a.score} 分。${a.comment}` })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 border-b pb-3">
        <div className="mr-auto">
          <div className="label-caps">{s.course_name} · {fmt(s.started_at)}</div>
          <h2 className="font-display text-2xl font-bold">{s.lesson_name}</h2>
        </div>
        <button onClick={() => exportCsv(s)} className="rounded-md border px-3 py-1.5 text-sm hover:bg-secondary">导出表格</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["上课时长", st.mins !== null ? `${st.mins} 分钟` : "未点下课"],
          ["老师指令", `${st.cmds} 条`],
          ["展示环节", `${st.actions} 次`],
          ["平均得分", st.avg !== null ? `${st.avg} 分` : "—"],
        ].map(([k, v]) => (
          <div key={k} className="panel p-4"><div className="label-caps">{k}</div><div className="mt-1 font-display text-2xl">{v}</div></div>
        ))}
      </div>
      {wrong.size > 0 && (
        <div className="panel p-4 text-sm">
          <span className="label-caps">最需要复习</span>
          <p className="mt-1">{[...wrong].sort((a, b) => b[1] - a[1]).map(([t, n]) => `「${t}」有 ${n} 次未得满分`).join("；")}</p>
        </div>
      )}
      <div className="panel p-4">
        <span className="label-caps">完整过程</span>
        <ol className="mt-2 text-sm">
          {timeline.map((e, i) => (
            <li key={i} className="grid grid-cols-[72px_48px_1fr] gap-2 border-b border-dashed py-2 last:border-0">
              <span className="text-xs text-muted-foreground">{time(e.at)}</span>
              <span className={e.who === "评判" ? "text-success" : e.who === "助教" ? "text-accent" : e.who === "教师" ? "text-primary" : "text-muted-foreground"}>{e.who}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
