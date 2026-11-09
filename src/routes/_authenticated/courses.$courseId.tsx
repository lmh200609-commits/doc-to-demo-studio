import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Field, InlineText, btnGhost, btnPrimary, inputCls, move, reorder, run, useCourse } from "@/components/editor";
import { courseQuery, splitList, uploadFile, type AssetFull, type CourseBundle, type LessonFull, type Question } from "@/lib/courses";
import { intentLabel, isMissing, matchIntent, preflight, typeLabel, type AssetType, type Intent } from "@/lib/engine";
import { DEFAULT_RUBRICS, DEFAULT_VOCAB } from "@/lib/defaults";
import { applyPack, exportPack, parsePack } from "@/lib/package";
import { Assistant } from "@/components/assistant";
import { Stage } from "@/components/classroom";
import { commitUploadedFile } from "@/lib/courseware";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/courses/$courseId")({
  head: () => ({
    meta: [
      { title: "备课 · 小助教智能课堂" },
      { name: "description", content: "按上课顺序排好讲解、动画、练习和实验，并写好调出它们的口令。" },
      { property: "og:title", content: "备课 · 小助教智能课堂" },
      { property: "og:description", content: "一页完成一节课的备课。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { lesson?: string } => (typeof s["lesson"] === "string" ? { lesson: s["lesson"] } : {}),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(courseQuery(params.courseId)),
  component: PrepPage,
  errorComponent: ({ error }) => <p className="text-destructive">{(error as Error).message}</p>,
});

const ADD_TYPES: { type: AssetType; hint: string }[] = [
  { type: "script", hint: "老师要讲的话，大字展示" },
  { type: "concept", hint: "定义 + 常见误解，答错时用来补救" },
  { type: "animation", hint: "网页动画、GIF 或视频" },
  { type: "video", hint: "" }, { type: "audio", hint: "" }, { type: "image", hint: "" },
  { type: "exercise", hint: "选择题，学生口头作答自动评分" },
  { type: "experiment", hint: "排序实验或上传自研实验网页" },
];
const PREFIX: Record<AssetType, string> = { script: "S", concept: "C", animation: "anim", video: "vid", audio: "aud", image: "img", exercise: "ex", experiment: "exp" };
const ACCEPT: Partial<Record<AssetType, string>> = { video: "video/*", audio: "audio/*", image: "image/*", animation: ".html,.htm,video/*,image/gif,image/*", experiment: ".html,.htm" };

function PrepPage() {
  const { courseId } = Route.useParams();
  const { lesson: lessonParam } = Route.useSearch();
  const navigate = useNavigate();
  const { course, refresh } = useCourse(courseId);
  const lessons = course.units.flatMap((u) => u.lessons);
  const lesson = lessons.find((l) => l.id === lessonParam) ?? lessons[0];
  const [drawer, setDrawer] = useState(false);
  const [dialog, setDialog] = useState<"settings" | "import" | null>(null);
  const select = (id: string) => navigate({ to: "/courses/$courseId", params: { courseId }, search: { lesson: id }, replace: true });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 border-b pb-3">
        <div className="mr-auto">
          <Link to="/courses" className="text-xs text-muted-foreground hover:text-foreground">← 我的课程</Link>
          <div><InlineText value={course.name} className="font-display text-2xl font-bold" onSave={(name) => name && run(supabase.from("courses").update({ name }).eq("id", courseId), refresh)} /></div>
        </div>
        <button onClick={() => setDialog("import")} className={btnGhost}>导入课件包</button>
        <button onClick={() => { exportPack(course); if (course.assets.some((a) => a.storage_path)) toast.warning("已导出课程配置；上传的文件不包含在其中，请保留原始文件，重新导入时一起选择。"); }} className={btnGhost}>导出</button>
        <button onClick={() => setDialog("settings")} className={btnGhost}>课程设置（通用口令 · 评分）</button>
      </div>

      <div className={`grid gap-4 ${drawer ? "lg:grid-cols-[230px_1fr_300px]" : "lg:grid-cols-[230px_1fr]"}`}>
        <Outline course={course} current={lesson?.id} onSelect={select} refresh={refresh} />
        {lesson ? (
          <LessonFlow key={lesson.id} course={course} lesson={lesson} refresh={refresh} drawer={drawer} toggleDrawer={() => setDrawer((d) => !d)} />
        ) : (
          <div className="panel p-10 text-center text-muted-foreground">先在左边添加一个单元和课次。</div>
        )}
        {drawer && lesson && <Library course={course} lesson={lesson} refresh={refresh} onClose={() => setDrawer(false)} />}
      </div>

      <Assistant course={course} lessonId={lesson?.id} refresh={refresh} />
      {dialog === "settings" && <Settings course={course} refresh={refresh} onClose={() => setDialog(null)} />}
      {dialog === "import" && <ImportDialog course={course} refresh={refresh} onClose={() => setDialog(null)} onDone={(id) => { setDialog(null); if (id) select(id); }} />}
    </div>
  );
}

// ================= 左栏：单元与课次 =================
function Outline({ course, current, onSelect, refresh }: { course: CourseBundle; current: string | undefined; onSelect: (id: string) => void; refresh: () => unknown }) {
  const addUnit = () => run(supabase.from("units").insert({ course_id: course.id, name: `第 ${course.units.length + 1} 单元`, position: course.units.length }), refresh);
  const addLesson = async (unitId: string, n: number) => {
    const { data, error } = await supabase.from("lessons").insert({ unit_id: unitId, name: `第 ${n + 1} 课`, position: n }).select().single();
    if (error) return void toast.error("添加失败");
    await refresh(); onSelect(data.id);
  };
  return (
    <nav className="panel h-fit p-3 text-sm">
      <div className="label-caps mb-2 px-1">课程目录</div>
      {course.units.map((u, ui) => (
        <div key={u.id} className="mb-3">
          <div className="group flex items-center gap-1 px-1">
            <InlineText value={u.name} className="flex-1 font-medium" onSave={(name) => name && run(supabase.from("units").update({ name }).eq("id", u.id), refresh)} />
            <span className="hidden gap-1 text-[11px] text-muted-foreground group-hover:flex">
              <button disabled={ui === 0} onClick={() => reorder("units", move(course.units, ui, ui - 1).map((x) => x.id), refresh)} className="disabled:opacity-30">↑</button>
              <button onClick={() => { if (confirm(`删除「${u.name}」及其中所有课次？课件本身会保留在资源库。`)) run(supabase.from("units").delete().eq("id", u.id), refresh); }} className="hover:text-destructive">删</button>
            </span>
          </div>
          <ul className="mt-1">
            {u.lessons.map((l, li) => (
              <li key={l.id} className={`group flex items-center rounded-md ${current === l.id ? "bg-secondary" : "hover:bg-secondary/60"}`}>
                <button onClick={() => onSelect(l.id)} className={`flex-1 truncate px-2 py-1.5 text-left ${current === l.id ? "text-primary" : ""}`}>{l.name}<span className="ml-1 text-[11px] text-muted-foreground">{l.steps.length}</span></button>
                <span className="hidden gap-1 pr-2 text-[11px] text-muted-foreground group-hover:flex">
                  <button disabled={li === 0} onClick={() => reorder("lessons", move(u.lessons, li, li - 1).map((x) => x.id), refresh)} className="disabled:opacity-30">↑</button>
                  <button disabled={li === u.lessons.length - 1} onClick={() => reorder("lessons", move(u.lessons, li, li + 1).map((x) => x.id), refresh)} className="disabled:opacity-30">↓</button>
                </span>
              </li>
            ))}
          </ul>
          <button onClick={() => addLesson(u.id, u.lessons.length)} className="mt-1 px-2 text-xs text-muted-foreground hover:text-primary">＋ 课次</button>
        </div>
      ))}
      <button onClick={addUnit} className="mt-1 w-full rounded-md border border-dashed py-1.5 text-xs text-muted-foreground hover:text-primary">＋ 新单元</button>
    </nav>
  );
}

// ================= 中栏：一节课的流程 =================
function LessonFlow({ course, lesson, refresh, drawer, toggleDrawer }: { course: CourseBundle; lesson: LessonFull; refresh: () => unknown; drawer: boolean; toggleDrawer: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [adding, setAdding] = useState(false);
  const flow = lesson.steps.map((s) => ({ step: s, asset: course.assets.find((a) => a.id === s.asset_id) }));
  const issues = useMemo(() => preflight(flow.map((f) => f.asset).filter((a): a is AssetFull => !!a), course.assets, course.rubrics, flow.filter((f) => !f.asset).length), [flow, course]);
  const errors = issues.filter((i) => i.level === "error").length;

  const add = async (type: AssetType) => {
    setAdding(false);
    const n = course.assets.filter((a) => a.type === type).length + 1;
    const title = type === "exercise" ? `第 ${n} 套练习题` : `新${typeLabel[type]}`;
    const { data: a, error } = await supabase.from("assets").insert({
      course_id: course.id, type, title, code: `${PREFIX[type]}-${String(n).padStart(3, "0")}-${Math.random().toString(36).slice(2, 5)}`,
      aliases: type === "exercise" ? [`第${n}套`] : [], triggers: type === "exercise" ? [`调出第${n}套`] : [], require_confirm: type === "experiment",
    }).select().single();
    if (error || !a) return void toast.error("添加失败：" + error?.message);
    const { data: s } = await supabase.from("steps").insert({ lesson_id: lesson.id, asset_id: a.id, label: title, position: lesson.steps.length }).select().single();
    await refresh();
    if (s) setOpen(s.id);
  };

  return (
    <section className="space-y-3">
      <div className="panel flex flex-wrap items-center gap-3 p-4">
        <div className="mr-auto">
          <div className="label-caps">本节课</div>
          <InlineText value={lesson.name} className="font-display text-xl font-bold" onSave={(name) => name && run(supabase.from("lessons").update({ name }).eq("id", lesson.id), refresh)} />
        </div>
        <button onClick={() => setShowIssues((v) => !v)} className={`rounded-md border px-3 py-1.5 text-sm ${errors ? "border-destructive text-destructive" : issues.length ? "border-accent" : "text-success"}`}>
          {issues.length === 0 ? "✓ 已检查，可以上课" : `检查一下：${issues.length} 处要注意`}
        </button>
        <Link to="/teach/$courseId/$lessonId" params={{ courseId: course.id, lessonId: lesson.id }} className={btnPrimary}>开始上课 →</Link>
        <button onClick={() => { if (confirm(`删除课次「${lesson.name}」？里面用到的课件会保留在资源库。`)) run(supabase.from("lessons").delete().eq("id", lesson.id), refresh); }} className="text-xs text-muted-foreground hover:text-destructive">删除课次</button>
        {showIssues && issues.length > 0 && (
          <ul className="w-full space-y-1 border-t pt-3 text-sm">
            {issues.map((i, k) => <li key={k} className={i.level === "error" ? "text-destructive" : "text-accent"}>{i.level === "error" ? "✗" : "!"} {i.text}</li>)}
          </ul>
        )}
      </div>

      {flow.length === 0 && <div className="panel p-8 text-center text-sm text-muted-foreground">这节课还是空的。按上课顺序，从下面添加第一个环节。</div>}

      <ol className="space-y-2">
        {flow.map(({ step, asset }, i) => (
          <li key={step.id}>
            <StepCard index={i} total={flow.length} stepId={step.id} asset={asset} course={course} lesson={lesson} open={open === step.id}
              onToggle={() => setOpen(open === step.id ? null : step.id)} refresh={refresh} />
          </li>
        ))}
      </ol>

      <div className="panel border-dashed p-4">
        {!adding ? (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setAdding(true)} className={btnPrimary}>＋ 添加环节</button>
            <button onClick={toggleDrawer} className={btnGhost}>{drawer ? "收起资源库" : "从资源库选已有内容"}</button>
          </div>
        ) : (
          <div>
            <div className="mb-2 flex items-center justify-between"><span className="label-caps">要添加哪种环节？</span><button onClick={() => setAdding(false)} className="text-xs text-muted-foreground">取消</button></div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {ADD_TYPES.map((t) => (
                <button key={t.type} onClick={() => add(t.type)} className="rounded-md border p-3 text-left hover:border-primary">
                  <div className="font-display">{typeLabel[t.type]}</div>
                  {t.hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{t.hint}</div>}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function StepCard({ index, total, stepId, asset, course, lesson, open, onToggle, refresh }: {
  index: number; total: number; stepId: string; asset: AssetFull | undefined; course: CourseBundle; lesson: LessonFull; open: boolean; onToggle: () => void; refresh: () => unknown;
}) {
  const ids = lesson.steps.map((s) => s.id);
  const remove = () => run(supabase.from("steps").delete().eq("id", stepId), refresh);
  const miss = asset && isMissing(asset);
  const noQ = asset?.type === "exercise" && asset.questions.length === 0;
  return (
    <div className={`panel ${open ? "border-foreground" : ""}`}>
      <div className="flex items-center gap-3 p-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-display text-sm">{index + 1}</span>
        <button onClick={onToggle} className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-left">
          <span className="rounded bg-secondary px-2 py-0.5 text-xs">{asset ? typeLabel[asset.type as AssetType] : "空"}</span>
          <span className="font-display text-lg">{asset?.title ?? "（内容已被删除）"}</span>
          {asset?.triggers.slice(0, 3).map((t) => <span key={t} className="text-xs text-muted-foreground">“{t}”</span>)}
          {miss && <span className="text-xs text-destructive">缺文件</span>}
          {noQ && <span className="text-xs text-destructive">还没有题目</span>}
          {asset?.type === "exercise" && !noQ && <span className="text-xs text-muted-foreground">{asset.questions.length} 道题</span>}
          {asset?.require_confirm && <span className="text-xs text-muted-foreground">需确认</span>}
        </button>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <button disabled={index === 0} onClick={() => reorder("steps", move(ids, index, index - 1), refresh)} className="rounded px-1.5 py-1 hover:bg-secondary disabled:opacity-30" aria-label="上移">↑</button>
          <button disabled={index === total - 1} onClick={() => reorder("steps", move(ids, index, index + 1), refresh)} className="rounded px-1.5 py-1 hover:bg-secondary disabled:opacity-30" aria-label="下移">↓</button>
          <button onClick={onToggle} className="rounded px-2 py-1 text-primary hover:bg-secondary">{open ? "收起" : "编辑"}</button>
        </div>
      </div>
      {open && (asset
        ? <div className="border-t p-4"><AssetEditor key={asset.id + asset.title} asset={asset} course={course} stepId={stepId} onRemoveFromLesson={remove} refresh={refresh} /></div>
        : <div className="border-t p-4"><button onClick={remove} className={btnGhost}>移除这个空环节</button></div>)}
    </div>
  );
}

// ================= 环节编辑（内容 + 口令 + 补救） =================
function AssetEditor({ asset, course, stepId, onRemoveFromLesson, refresh }: { asset: AssetFull; course: CourseBundle; stepId: string; onRemoveFromLesson: () => void; refresh: () => unknown }) {
  const type = asset.type as AssetType;
  const [title, setTitle] = useState(asset.title);
  const [content, setContent] = useState(asset.content);
  const [misc, setMisc] = useState(asset.misconceptions);
  const [related, setRelated] = useState<string[]>(asset.related_codes);
  const [triggers, setTriggers] = useState(asset.triggers.join("，"));
  const [aliases, setAliases] = useState(asset.aliases.join("，"));
  const [confirmIt, setConfirmIt] = useState(asset.require_confirm);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const usedIn = course.units.flatMap((u) => u.lessons).filter((l) => l.steps.some((s) => s.asset_id === asset.id)).length;
  const isMedia = ["animation", "video", "audio", "image"].includes(type);

  const save = async () => {
    if (!title.trim()) return void toast.error("请填写名称");
    setBusy(true);
    try {
      const up = file ? await uploadFile(course.id, file, type) : null;
      const row = {
        title: title.trim(), content, misconceptions: misc, related_codes: related, require_confirm: confirmIt,
        triggers: splitList(triggers), aliases: splitList(aliases), ...(up ? { ...up, page_url: null } : {}),
      };
      await commitUploadedFile(up?.storage_path ?? null, asset.storage_path, async () => {
        const { error } = await supabase.from("assets").update(row).eq("id", asset.id).select("id").single();
        if (error) throw error;
      });
      const { error: labelError } = await supabase.from("steps").update({ label: row.title }).eq("id", stepId);
      if (labelError) toast.warning("课件已保存，但环节名称同步失败，请重试");
      setFile(null);
      toast.success("已保存");
      await refresh();
    } catch (e) { toast.error("保存失败：" + (e as Error).message); }
    setBusy(false);
  };
  const destroy = async () => {
    if (!confirm(`彻底删除「${asset.title}」？${usedIn > 1 ? `它还用在另外 ${usedIn - 1} 节课里，` : ""}删除后无法恢复。`)) return;
    const { error: stepError } = await supabase.from("steps").delete().eq("asset_id", asset.id);
    if (stepError) return void toast.error("删除失败：" + stepError.message);
    if (await run(supabase.from("assets").delete().eq("id", asset.id), refresh, "已删除")) {
      if (asset.storage_path) await supabase.storage.from("courseware").remove([asset.storage_path]);
    }
  };

  const remediable = course.assets.filter((a) => a.id !== asset.id && a.type !== "concept" && a.type !== "exercise");
  const fileStatus = asset.page_url ? "使用平台内置页面" : asset.storage_path ? "已上传文件" : asset.content.startsWith("builtin:") ? "使用内置动画" : "还没有文件";

  return (
    <div className="space-y-4">
      <Field label="名称"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>

      {type === "script" && <Field label="讲稿内容"><textarea rows={5} value={content} onChange={(e) => setContent(e.target.value)} className={inputCls} /></Field>}
      {type === "concept" && (
        <>
          <Field label="概念解释" hint="学生答错关联题目时，会显示这段解释"><textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} className={inputCls} /></Field>
          <Field label="常见误解"><input value={misc} onChange={(e) => setMisc(e.target.value)} placeholder="如：把报关当成清关" className={inputCls} /></Field>
          <Field label="学生没理解时，推荐打开" hint="上课时答错这个概念，助教会建议打开这些内容">
            <div className="flex flex-wrap gap-2">
              {remediable.length === 0 && <span className="text-xs text-muted-foreground">本课程还没有动画、视频或实验</span>}
              {remediable.map((a) => (
                <label key={a.id} className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs ${related.includes(a.code) ? "border-primary text-primary" : ""}`}>
                  <input type="checkbox" className="hidden" checked={related.includes(a.code)} onChange={(e) => setRelated(e.target.checked ? [...related, a.code] : related.filter((c) => c !== a.code))} />
                  {typeLabel[a.type as AssetType]} · {a.title}
                </label>
              ))}
            </div>
          </Field>
        </>
      )}
      {(isMedia || type === "experiment") && (
        <Field label={type === "experiment" ? "实验网页（可选）" : "文件"} hint={`${fileStatus}。${type === "experiment" ? "请上传包含全部脚本与样式的单个 HTML 实验网页。" : type === "animation" ? "支持独立 HTML 网页、GIF 或视频。" : ""}单个文件不超过 50MB。`}>
          <input type="file" accept={ACCEPT[type]} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
        </Field>
      )}
      {type === "experiment" && (
        <Field label="正确顺序" hint="用逗号分隔。没有上传网页时，会生成点击排序实验；上传了网页时用来核对回传结果。">
          <input value={content} onChange={(e) => setContent(e.target.value)} placeholder="如：报关，查验，征税，放行" className={inputCls} />
        </Field>
      )}

      <div className="grid gap-4 rounded-md bg-secondary/60 p-3 md:grid-cols-2">
        <Field label="老师说这些话会直接调出它" hint="用逗号分隔，如：展示动画，播放动画">
          <input value={triggers} onChange={(e) => setTriggers(e.target.value)} className={inputCls} />
        </Field>
        <Field label="它的其他叫法" hint="说“展示 / 打开 + 叫法”也能找到，如：清关动画，A9">
          <input value={aliases} onChange={(e) => setAliases(e.target.value)} className={inputCls} />
        </Field>
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input type="checkbox" checked={confirmIt} onChange={(e) => setConfirmIt(e.target.checked)} className="accent-primary" />
          调出前先让我确认一下（防止说错话误打开）
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} onClick={save} className={btnPrimary}>{busy ? "保存中…" : "保存"}</button>
        <Button variant="outline" size="sm" onClick={() => setPreview(true)} disabled={busy || !!file}>预览已保存课件</Button>
        {usedIn > 1 && <span className="text-xs text-muted-foreground">这个内容用在 {usedIn} 节课里，修改会同步</span>}
        <button onClick={onRemoveFromLesson} className={`${btnGhost} ml-auto`}>从本课移除</button>
        <button onClick={destroy} className={`${btnGhost} hover:text-destructive`}>彻底删除</button>
      </div>

      {type === "exercise" && <Questions set={asset} course={course} refresh={refresh} />}
      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-4xl">
          <DialogTitle>课件预览</DialogTitle>
          <Stage asset={asset} result={null} answer="" listening={false} lab={null} nonce={0} onLabResult={() => {}} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Questions({ set, course, refresh }: { set: AssetFull; course: CourseBundle; refresh: () => unknown }) {
  const [editing, setEditing] = useState<Question | "new" | null>(set.questions.length ? null : "new");
  const concepts = course.assets.filter((a) => a.type === "concept");
  const qs = set.questions;
  return (
    <div className="border-t pt-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="label-caps">题目（{qs.length}）</span>
        <button onClick={() => setEditing("new")} className={btnGhost}>＋ 添加题目</button>
      </div>
      <ol className="divide-y divide-dashed rounded-md border">
        {qs.map((q, i) => (
          <li key={q.id} className="p-3">
            {editing !== "new" && editing?.id === q.id ? (
              <QuestionForm setId={set.id} q={q} position={i} concepts={concepts} onDone={() => setEditing(null)} refresh={refresh} />
            ) : (
              <div className="flex gap-3">
                <span className="font-display text-primary">{i + 1}.</span>
                <div className="flex-1">
                  <p>{q.text}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    {q.options.map((o) => <span key={o} className={`rounded border px-2 py-0.5 ${o.trim().toUpperCase().startsWith(q.answer) ? "border-success bg-success/10" : ""}`}>{o}</span>)}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">答案 {q.answer}{q.concept_code && ` · 考查「${concepts.find((c) => c.code === q.concept_code)?.title ?? q.concept_code}」`}</p>
                </div>
                <div className="flex shrink-0 flex-col gap-0.5 text-xs">
                  <button onClick={() => setEditing(q)} className="text-primary">编辑</button>
                  <button disabled={i === 0} onClick={() => reorder("questions", move(qs, i, i - 1).map((x) => x.id), refresh)} className="text-muted-foreground disabled:opacity-30">上移</button>
                  <button onClick={() => run(supabase.from("questions").delete().eq("id", q.id), refresh)} className="text-muted-foreground hover:text-destructive">删除</button>
                </div>
              </div>
            )}
          </li>
        ))}
        {editing === "new" && <li className="p-3"><QuestionForm setId={set.id} q={null} position={qs.length} concepts={concepts} onDone={() => setEditing(null)} refresh={refresh} /></li>}
      </ol>
    </div>
  );
}

function QuestionForm({ setId, q, position, concepts, onDone, refresh }: { setId: string; q: Question | null; position: number; concepts: AssetFull[]; onDone: () => void; refresh: () => unknown }) {
  const [text, setText] = useState(q?.text ?? "");
  const [options, setOptions] = useState(q?.options.join("\n") ?? "A. \nB. \nC. ");
  const [answer, setAnswer] = useState(q?.answer ?? "A");
  const [concept, setConcept] = useState(q?.concept_code ?? "");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = options.split("\n").map((s) => s.trim()).filter((s) => s.replace(/^[A-Fa-f][.、．]?\s*/, "").length > 0);
    if (!text.trim() || opts.length < 2) return void toast.error("请填写题目和至少两个选项");
    const row = { text: text.trim(), options: opts, answer, concept_code: concept || null };
    if (await run(q ? supabase.from("questions").update(row).eq("id", q.id) : supabase.from("questions").insert({ ...row, asset_id: setId, position }), refresh)) onDone();
  };
  return (
    <form onSubmit={save} className="space-y-3">
      <Field label="题目"><input value={text} onChange={(e) => setText(e.target.value)} className={inputCls} /></Field>
      <div className="grid gap-3 md:grid-cols-[1fr_110px_200px]">
        <Field label="选项（每行一个，以字母开头）"><textarea rows={4} value={options} onChange={(e) => setOptions(e.target.value)} className={inputCls} /></Field>
        <Field label="正确答案">
          <select value={answer} onChange={(e) => setAnswer(e.target.value)} className={inputCls}>{["A", "B", "C", "D", "E", "F"].map((l) => <option key={l}>{l}</option>)}</select>
        </Field>
        <Field label="考查的概念" hint="答错时显示解释并推荐补救">
          <select value={concept} onChange={(e) => setConcept(e.target.value)} className={inputCls}>
            <option value="">不关联</option>
            {concepts.map((c) => <option key={c.id} value={c.code}>{c.title}</option>)}
          </select>
        </Field>
      </div>
      <div className="flex gap-2"><button className={btnPrimary}>保存题目</button><button type="button" onClick={onDone} className={btnGhost}>取消</button></div>
    </form>
  );
}

// ================= 右栏：资源库 =================
function Library({ course, lesson, refresh, onClose }: { course: CourseBundle; lesson: LessonFull; refresh: () => unknown; onClose: () => void }) {
  const [q, setQ] = useState("");
  const used = new Set(course.units.flatMap((u) => u.lessons.flatMap((l) => l.steps.map((s) => s.asset_id))));
  const inLesson = new Set(lesson.steps.map((s) => s.asset_id));
  const list = course.assets.filter((a) => !q || a.title.includes(q) || a.aliases.some((x) => x.includes(q)));
  const add = (a: AssetFull) => run(supabase.from("steps").insert({ lesson_id: lesson.id, asset_id: a.id, label: a.title, position: lesson.steps.length }), refresh, `已加入：${a.title}`);
  return (
    <aside className="panel h-fit p-3">
      <div className="mb-2 flex items-center justify-between"><span className="label-caps">资源库 · 本课程全部内容</span><button onClick={onClose} className="text-xs text-muted-foreground">收起</button></div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索" className={`${inputCls} mb-2`} />
      <ul className="max-h-[70vh] space-y-1 overflow-y-auto text-sm">
        {list.map((a) => (
          <li key={a.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-secondary">
            <span className="flex-1">
              <span className="block">{a.title}</span>
              <span className="text-[11px] text-muted-foreground">{typeLabel[a.type as AssetType]}{!used.has(a.id) && " · 未使用"}{isMissing(a) && " · 缺文件"}</span>
            </span>
            {inLesson.has(a.id) ? <span className="text-[11px] text-muted-foreground">已在本课</span> : <button onClick={() => add(a)} className="text-xs text-primary">加入</button>}
          </li>
        ))}
      </ul>
    </aside>
  );
}

// ================= 课程设置弹窗 =================
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-foreground/30 p-6" onClick={onClose}>
      <div className="panel w-full max-w-3xl bg-background p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between border-b pb-3"><h2 className="font-display text-2xl font-bold">{title}</h2><button onClick={onClose} className="text-sm text-muted-foreground">关闭</button></div>
        {children}
      </div>
    </div>
  );
}

const CONTROL_INTENTS: Intent[] = ["WAKE", "STOP", "CONFIRM", "NEXT", "PREV", "REPEAT", "START_ANSWER", "JUDGE", "SHOW_EXERCISE", "OPEN_EXPERIMENT", "PLAY_ASSET"];

function Settings({ course, refresh, onClose }: { course: CourseBundle; refresh: () => unknown; onClose: () => void }) {
  const [desc, setDesc] = useState(course.description);
  const [test, setTest] = useState("");
  const m = test ? matchIntent(test, course.vocabulary, course.assets) : null;
  const restore = async () => {
    const missingV = DEFAULT_VOCAB.filter((d) => !course.vocabulary.some((v) => v.intent === d.intent));
    const missingR = DEFAULT_RUBRICS.filter((d) => !course.rubrics.some((r) => r.applies_to === d.applies_to));
    if (missingV.length) await supabase.from("vocabulary").insert(missingV.map((v, i) => ({ ...v, course_id: course.id, position: course.vocabulary.length + i })));
    if (missingR.length) await supabase.from("rubrics").insert(missingR.map((r) => ({ ...r, course_id: course.id })));
    toast.success(missingV.length + missingR.length ? "已补齐默认设置" : "设置已齐全");
    refresh();
  };
  const vocab = [...course.vocabulary].sort((a, b) => CONTROL_INTENTS.indexOf(a.intent as Intent) - CONTROL_INTENTS.indexOf(b.intent as Intent));
  return (
    <Modal title="课程设置" onClose={onClose}>
      <div className="space-y-6">
        <Field label="课程简介">
          <div className="flex gap-2">
            <input value={desc} onChange={(e) => setDesc(e.target.value)} className={inputCls} />
            <button onClick={() => run(supabase.from("courses").update({ description: desc }).eq("id", course.id), refresh, "已保存")} className={btnGhost}>保存</button>
          </div>
        </Field>

        <section>
          <div className="flex items-center justify-between"><span className="label-caps">通用口令（整门课通用）</span><button onClick={restore} className="text-xs text-primary">补齐默认设置</button></div>
          <p className="mt-1 text-xs text-muted-foreground">每个具体课件的口令在备课页的环节里写。这里是唤醒、停止、下一个、请同学回答等通用说法，用逗号分隔多种说法。</p>
          <table className="mt-2 w-full text-sm">
            <tbody className="divide-y divide-dashed">
              {vocab.map((v) => (
                <tr key={v.id}>
                  <td className="w-36 py-2 pr-3 font-medium">{intentLabel[v.intent as Exclude<Intent, "UNKNOWN">] ?? v.intent}</td>
                  <td className="py-2"><InlineText value={v.keywords.join("，")} className="w-full" onSave={(s) => run(supabase.from("vocabulary").update({ keywords: splitList(s) }).eq("id", v.id), refresh)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 rounded-md bg-secondary p-3">
            <span className="label-caps">试一试</span>
            <input value={test} onChange={(e) => setTest(e.target.value)} placeholder="输入一句老师可能说的话，如：帮我们打开A九那个实验" className={`${inputCls} mt-1`} />
            {m && <p className="mt-2 text-sm">助教会：<b>{m.intent === "UNKNOWN" ? "听不懂（请补充口令）" : intentLabel[m.intent]}</b>{m.asset && ` → 「${m.asset.title}」`}{m.woke && "（含唤醒词）"}</p>}
          </div>
        </section>

        <section>
          <span className="label-caps">评分标准</span>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            {course.rubrics.map((r) => (
              <div key={r.id} className="rounded-md border p-3 text-sm">
                <div className="font-display text-lg">{r.applies_to === "choice" ? "选择题" : r.applies_to === "experiment-order" ? "实验" : r.title}</div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {([["score_correct", "答对得分"], ["score_wrong", "答错得分"], ["pass_threshold", "及格线"]] as const).map(([k, label]) => (
                    <label key={k} className="text-xs text-muted-foreground">{label}
                      <input type="number" defaultValue={r[k]} onBlur={(e) => { const n = Number(e.target.value); if (n !== r[k]) run(supabase.from("rubrics").update({ [k]: n } as { score_correct?: number }).eq("id", r.id), refresh); }} className={inputCls} />
                    </label>
                  ))}
                </div>
                <label className="mt-2 block text-xs text-muted-foreground">答对时说
                  <input defaultValue={r.feedback_correct} onBlur={(e) => e.target.value !== r.feedback_correct && run(supabase.from("rubrics").update({ feedback_correct: e.target.value }).eq("id", r.id), refresh)} className={inputCls} />
                </label>
                <label className="mt-2 block text-xs text-muted-foreground">答错时说
                  <input defaultValue={r.feedback_wrong} onBlur={(e) => e.target.value !== r.feedback_wrong && run(supabase.from("rubrics").update({ feedback_wrong: e.target.value }).eq("id", r.id), refresh)} className={inputCls} />
                </label>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  可用占位：{r.applies_to === "choice" ? "{answer} 正确答案、{explanation} 概念解释" : "{correct} 正确顺序、{student} 学生顺序"}；每题得分取平均为总分。
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}

function ImportDialog({ course, refresh, onClose, onDone }: { course: CourseBundle; refresh: () => unknown; onClose: () => void; onDone: (lessonId: string | null) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState("导入的课次");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const jsons = files.filter((f) => f.name.toLowerCase().endsWith(".json"));
    if (!jsons.length) return void toast.error("请至少选择一个课件索引文件（.json）");
    setBusy(true);
    try {
      const parsed = await Promise.all(jsons.map(async (f) => ({ name: f.name, json: JSON.parse(await f.text()) })));
      const pack = parsePack(parsed);
      if (!pack.assets.length) throw new Error("没有在文件里找到课件");
      const r = await applyPack(course, pack, files.filter((f) => !f.name.toLowerCase().endsWith(".json")), name.trim() || "导入的课次");
      await refresh();
      toast.success(`已导入 ${r.count} 个内容`);
      r.warnings.forEach((w) => toast.warning(w));
      onDone(r.lessonId);
    } catch (e) { toast.error("导入失败：" + (e as Error).message); }
    setBusy(false);
  };
  return (
    <Modal title="导入课件包" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">一次选择课件包里的所有文件：课件索引（manifest.json）、练习题（如 set-04.json）、概念（concepts.json）、评分标准（rubrics.json），以及动画/实验网页、视频等文件。也可以选择从本平台导出的课程文件。同编号的内容会被更新，并按索引顺序新建一节课。</p>
        <input type="file" multiple accept=".json,.html,.htm,video/*,audio/*,image/*" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        {files.length > 0 && <p className="text-xs text-muted-foreground">已选 {files.length} 个文件：{files.map((f) => f.name).join("、")}</p>}
        <Field label="新课次名称"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
        <button disabled={busy} onClick={go} className={btnPrimary}>{busy ? "导入中…" : "开始导入"}</button>
      </div>
    </Modal>
  );
}
