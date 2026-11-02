import { createFileRoute } from "@tanstack/react-router";
import { LabA9 } from "@/components/LabA9";

export const Route = createFileRoute("/lab/a9")({
  head: () => ({
    meta: [
      { title: "实验模块 A9 · 跨境定价计算" },
      { name: "description", content: "学生计算跨境商品售价，系统按评判标准判断对错并解释。" },
      { property: "og:title", content: "实验模块 A9 · 跨境定价计算" },
      { property: "og:description", content: "学生计算跨境商品售价，系统自动评判。" },
    ],
  }),
  component: () => (
    <div className="panel mx-auto max-w-3xl p-6">
      <h1 className="mb-4 font-display text-3xl">实验模块 A9 · 跨境定价计算</h1>
      <LabA9 />
    </div>
  ),
});
