import { createFileRoute } from "@tanstack/react-router";
import { concepts, rubrics } from "@/lib/classroom-data";

export const Route = createFileRoute("/rubrics")({
  head: () => ({
    meta: [
      { title: "评判标准 · AI 智能课堂" },
      { name: "description", content: "选择题与实验排序的评判规则、分值、反馈模板及概念库。" },
      { property: "og:title", content: "评判标准 · AI 智能课堂" },
      { property: "og:description", content: "选择题与实验排序的评判规则、分值、反馈模板及概念库。" },
    ],
  }),
  component: RubricsPage,
});

function RubricsPage() {
  return (
    <div className="space-y-8">
      <div className="border-b pb-4">
        <div className="label-caps">规则层</div>
        <h1 className="mt-1 font-display text-3xl font-bold">评判标准与概念库</h1>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {rubrics.map((r) => (
          <div key={r.id} className="panel p-6">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl font-bold">{r.title}</h2>
              <span className="font-mono text-xs text-muted-foreground">{r.id} · {r.appliesTo}</span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{r.description}</p>
            <div className="mt-4 flex gap-6 border-y border-dashed py-3 text-sm">
              <span>正确 <b className="font-display text-xl text-success">{r.scoring.correct}</b></span>
              <span>错误 <b className="font-display text-xl text-destructive">{r.scoring.wrong}</b></span>
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <p><span className="label-caps mr-2">正确反馈</span>{r.feedback.correct}</p>
              <p><span className="label-caps mr-2">错误反馈</span>{r.feedback.wrong}</p>
            </div>
          </div>
        ))}
      </div>
      <div>
        <h2 className="mb-3 font-display text-xl font-bold">概念库</h2>
        <div className="panel divide-y">
          {concepts.map((c) => (
            <div key={c.id} className="grid gap-2 p-5 md:grid-cols-[160px_1fr]">
              <div><div className="font-mono text-xs text-muted-foreground">{c.id}</div><div className="font-display text-lg">{c.name}</div></div>
              <p className="text-sm leading-relaxed">{c.explanation}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
