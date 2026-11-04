import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { sessionsQuery } from "@/lib/courses";

export const Route = createFileRoute("/_authenticated/sessions")({
  head: () => ({
    meta: [
      { title: "课堂记录 · 小助教智能课堂" },
      { name: "description", content: "按日期查看历次上课时学生的作答与得分。" },
      { property: "og:title", content: "课堂记录 · 小助教智能课堂" },
      { property: "og:description", content: "历次上课的学生作答与得分。" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(sessionsQuery),
  component: SessionsPage,
});

function SessionsPage() {
  const { data } = useSuspenseQuery(sessionsQuery);
  return (
    <div className="space-y-6">
      <div className="border-b pb-4">
        <div className="label-caps">成绩册</div>
        <h1 className="mt-1 font-display text-3xl font-bold">课堂记录</h1>
      </div>
      {data.length === 0 && <p className="text-muted-foreground">还没有记录。上课时学生每次作答被评判后，会自动记到这里。</p>}
      {data.map((s) => {
        const avg = Math.round(s.answers.reduce((x, a) => x + a.score, 0) / s.answers.length);
        return (
          <section key={s.id} className="panel">
            <div className="flex flex-wrap items-baseline gap-3 border-b px-5 py-3">
              <span className="font-display text-lg font-bold">{s.lesson_name}</span>
              <span className="text-sm text-muted-foreground">{s.course_name}</span>
              <span className="ml-auto text-sm text-muted-foreground">{new Date(s.started_at).toLocaleString("zh-CN", { hour12: false })}</span>
              <span className="text-sm">平均 <b className="font-display text-xl">{avg}</b> 分 · {s.answers.length} 次作答</span>
            </div>
            <table className="w-full text-sm">
              <tbody>
                {s.answers.map((a) => (
                  <tr key={a.id} className="border-t border-dashed first:border-0">
                    <td className="w-20 p-3 text-xs text-muted-foreground">{new Date(a.created_at).toLocaleTimeString("zh-CN", { hour12: false })}</td>
                    <td className="p-3">{a.asset_title}<span className="ml-2 text-xs text-muted-foreground">{a.kind === "choice" ? "选择题" : "排序实验"}</span></td>
                    <td className="p-3 text-muted-foreground">“{a.student_text}”</td>
                    <td className="p-3">{a.comment}</td>
                    <td className={`w-16 p-3 text-right font-display text-xl font-bold ${a.score >= 60 ? "text-success" : "text-destructive"}`}>{a.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
