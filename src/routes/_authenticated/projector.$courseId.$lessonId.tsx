import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Stage } from "@/components/classroom";
import { courseQuery } from "@/lib/courses";
import type { BroadcastState } from "./teach.$courseId.$lessonId";

export const Route = createFileRoute("/_authenticated/projector/$courseId/$lessonId")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "投影 · 小助教智能课堂" },
      { name: "description", content: "给学生看的大屏，只显示课件内容。" },
      { property: "og:title", content: "投影 · 小助教智能课堂" },
      { property: "og:description", content: "给学生看的大屏。" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(courseQuery(params.courseId)),
  component: Projector,
});

function Projector() {
  const { courseId, lessonId } = Route.useParams();
  const { data: course } = useSuspenseQuery(courseQuery(courseId));
  const [s, setS] = useState<BroadcastState | null>(null);
  const chan = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const c = new BroadcastChannel(`classroom-${lessonId}`);
    chan.current = c;
    c.onmessage = (e) => { if (e.data?.t === "state") setS(e.data); };
    c.postMessage({ t: "hello" });
    // 实验页面在投影窗口里操作时，把结果转给老师控制台评判
    const onMsg = (e: MessageEvent) => { if (e.data?.type === "lab-result") c.postMessage({ t: "lab", student: e.data.student, ok: e.data.ok }); };
    window.addEventListener("message", onMsg);
    return () => { c.close(); window.removeEventListener("message", onMsg); };
  }, [lessonId]);

  const asset = course.assets.find((a) => a.id === s?.shownId) ?? null;
  return (
    <div className="fixed inset-0 z-50 overflow-auto bg-background p-10">
      <button onClick={() => document.documentElement.requestFullscreen?.()} className="absolute right-4 top-4 rounded-md border px-3 py-1 text-xs text-muted-foreground hover:bg-secondary">全屏</button>
      {!s && <p className="text-muted-foreground">正在连接老师的控制台…（请在上课页点“打开投影窗口”）</p>}
      <Stage asset={asset} result={s?.result ?? null} answer={s?.answer ?? ""} listening={!!s?.listening} lab={s?.lab ?? null} nonce={s?.nonce ?? 0} tall
        onLabResult={(student) => chan.current?.postMessage({ t: "lab", student })} />
    </div>
  );
}
