import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "小助教 · 智能课堂课件调用系统" },
      { name: "description", content: "老师自己编排课程、课件、口令和评判标准；上课时对助教说一句话，就能调出课件并自动评判学生作答。" },
      { property: "og:title", content: "小助教 · 智能课堂课件调用系统" },
      { property: "og:description", content: "编排课件与评判标准，课堂上用语音调用课件、自动评判作答。" },
    ],
  }),
  component: Home,
});

const FEATURES = [
  { n: "一", t: "编排课程", d: "按 课程 → 单元 → 课次 → 教学步骤 整理，每一步绑定一个课件。" },
  { n: "二", t: "上传课件", d: "动画、视频、音频、图片、逐字稿、概念解释、练习题和实验，统一放进课件库。" },
  { n: "三", t: "配好口令", d: "给课件写上别名和触发短语，上课时说出来就能调出，还能当场测试。" },
  { n: "四", t: "自动评判", d: "按您定的分值和反馈话术给学生作答打分，每节课的成绩自动记录。" },
];

function Home() {
  return (
    <div className="mx-auto max-w-5xl py-6">
      <div className="grid items-end gap-10 border-b pb-12 md:grid-cols-[1fr_auto]">
        <div>
          <div className="label-caps">AI 智能课堂 · 正式版</div>
          <h1 className="mt-3 font-display text-5xl font-bold leading-[1.2]">说一句话，<br />课件就到讲台上。</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
            内容由老师编排，助教负责调度。换一门课只需要换课程内容，系统本身不用改。
          </p>
          <div className="mt-8 flex gap-3">
            <Link to="/courses" className="rounded-md bg-primary px-5 py-3 text-sm font-medium text-primary-foreground">进入我的课程</Link>
            <Link to="/auth" className="rounded-md border px-5 py-3 text-sm hover:bg-secondary">注册老师账号</Link>
          </div>
        </div>
        <div className="seal hidden md:inline-flex">助教</div>
      </div>
      <div className="grid gap-px overflow-hidden rounded-md border bg-border md:grid-cols-4">
        {FEATURES.map((f) => (
          <div key={f.n} className="bg-card p-6">
            <div className="font-display text-3xl text-primary">{f.n}</div>
            <div className="mt-3 font-display text-lg font-bold">{f.t}</div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.d}</p>
          </div>
        ))}
      </div>
      <p className="mt-8 text-sm text-muted-foreground">新注册的老师会自动获得一门示例课程「进口清关」，可以直接上课体验。</p>
    </div>
  );
}
