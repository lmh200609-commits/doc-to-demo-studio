import { createFileRoute } from "@tanstack/react-router";
import { rubrics } from "@/lib/classroom-data";

export const Route = createFileRoute("/rubrics")({
  head: () => ({
    meta: [
      { title: "评判标准 · AI 智能课堂" },
      { name: "description", content: "评分维度、权重、阈值、反馈模板与引导 SOP。" },
      { property: "og:title", content: "评判标准 · AI 智能课堂" },
      { property: "og:description", content: "评分维度、权重、阈值、反馈模板与引导 SOP。" },
    ],
  }),
  component: RubricsPage,
});

function RubricsPage() {
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">评判标准</h1>
      <div className="grid gap-4 md:grid-cols-2">
        {rubrics.map((r) => (
          <div key={r.id} className="panel p-5">
            <div className="text-xs text-muted-foreground">{r.id} · 适用 {r.appliesTo} · 及格线 {r.passScore}</div>
            <h2 className="mt-1 font-display text-xl">{r.title}</h2>
            <div className="mt-4 space-y-2">
              {r.dims.map((d) => (
                <div key={d.name}>
                  <div className="flex justify-between text-sm"><span>{d.name}</span><span className="text-primary">{d.weight}%</span></div>
                  <div className="mt-1 h-1.5 rounded bg-secondary"><div className="h-full rounded bg-primary" style={{ width: `${d.weight}%` }} /></div>
                  {d.keywords.length > 0 && <div className="mt-1 text-xs text-muted-foreground">关键词：{d.keywords.join("、")}</div>}
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-1 text-sm">
              <p><span className="text-success">通过反馈：</span>{r.feedback.pass}</p>
              <p><span className="text-destructive">未通过反馈：</span>{r.feedback.fail}</p>
              <p><span className="text-accent">SOP：</span>{r.sop}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
