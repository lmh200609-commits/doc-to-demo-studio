import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { assets, typeLabel, type AssetType } from "@/lib/classroom-data";

export const Route = createFileRoute("/assets")({
  head: () => ({
    meta: [
      { title: "课件资产库 · AI 智能课堂" },
      { name: "description", content: "所有已登记的音频、视频、动画、逐字稿、练习题与实验模块。" },
      { property: "og:title", content: "课件资产库 · AI 智能课堂" },
      { property: "og:description", content: "所有已登记的课件资产及其别名与触发短语。" },
    ],
  }),
  component: AssetsPage,
});

function AssetsPage() {
  const [f, setF] = useState<AssetType | "all">("all");
  const list = assets.filter((a) => f === "all" || a.type === f);
  const missing = assets.filter((a) => a.missing);
  return (
    <div>
      <h1 className="font-display text-3xl">课件资产库</h1>
      {missing.length > 0 && (
        <div className="mt-3 rounded-md border border-destructive p-3 text-sm text-destructive">⚠ 校验告警：{missing.map((m) => `${m.id}（${m.path}）文件缺失`).join("；")}</div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {(["all", ...Object.keys(typeLabel)] as const).map((k) => (
          <button key={k} onClick={() => setF(k as any)} className={`rounded-full px-3 py-1 text-sm ${f === k ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>
            {k === "all" ? "全部" : typeLabel[k as AssetType]}
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((a) => (
          <div key={a.id} className={`panel p-4 ${a.missing ? "border-destructive" : ""}`}>
            <div className="flex items-center justify-between text-xs">
              <span className="rounded bg-secondary px-2 py-0.5">{typeLabel[a.type]}</span>
              <span className="text-muted-foreground">{a.id}</span>
            </div>
            <div className="mt-2 font-medium">{a.title}</div>
            <div className="mt-2 text-xs text-muted-foreground">别名：{a.aliases.join("、")}</div>
            <div className="mt-1 text-xs text-muted-foreground">触发：{a.triggers.map((t) => `“${t}”`).join(" ")}</div>
            <div className="mt-1 text-xs text-muted-foreground">路径：{a.path} {a.missing && <span className="text-destructive">· 缺失</span>}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
