import { createFileRoute } from "@tanstack/react-router";
import { LabA9 } from "@/components/LabA9";

export const Route = createFileRoute("/lab/a9")({
  head: () => ({
    meta: [
      { title: "实验 A9 · 清关流程排序" },
      { name: "description", content: "学生按顺序点击清关四个步骤，系统按评判标准判断对错。" },
      { property: "og:title", content: "实验 A9 · 清关流程排序" },
      { property: "og:description", content: "学生排序清关步骤，系统自动评判。" },
    ],
  }),
  component: () => (
    <div className="panel mx-auto max-w-3xl p-6">
      <h1 className="mb-4 font-display text-3xl font-bold">实验 A9 · 清关流程排序</h1>
      <LabA9 />
    </div>
  ),
});
