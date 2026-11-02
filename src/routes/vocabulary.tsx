import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { matchIntent, vocabulary } from "@/lib/classroom-data";

export const Route = createFileRoute("/vocabulary")({
  head: () => ({
    meta: [
      { title: "口令词表 · AI 智能课堂" },
      { name: "description", content: "自然语言触发短语到意图与动作的映射，可在线测试。" },
      { property: "og:title", content: "口令词表 · AI 智能课堂" },
      { property: "og:description", content: "触发短语 → 意图 → 动作 映射表。" },
    ],
  }),
  component: VocabPage,
});

function VocabPage() {
  const [q, setQ] = useState("帮我们打开 A9 那个实验页面");
  const m = matchIntent(q);
  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl">口令词表</h1>
      <div className="panel p-4">
        <div className="text-sm text-muted-foreground">测试一句话</div>
        <input value={q} onChange={(e) => setQ(e.target.value)} className="mt-2 w-full rounded-md border bg-secondary px-3 py-2 outline-none focus:border-primary" />
        <div className="mt-3 text-sm">意图：<span className="text-primary">{m.intent}</span>{m.matched && <> · 命中词“{m.matched}”</>}{m.asset && <> · 资产 {m.asset.id} {m.asset.title}</>}</div>
      </div>
      <div className="panel overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-muted-foreground">
            <tr><th className="p-3">触发短语</th><th className="p-3">意图</th><th className="p-3">动作</th><th className="p-3">关键词</th></tr>
          </thead>
          <tbody>
            {vocabulary.map((v) => (
              <tr key={v.intent} className="border-t"><td className="p-3">{v.phrase}</td><td className="p-3 text-primary">{v.intent}</td><td className="p-3">{v.action}</td><td className="p-3 text-muted-foreground">{v.keywords.join(" / ")}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
