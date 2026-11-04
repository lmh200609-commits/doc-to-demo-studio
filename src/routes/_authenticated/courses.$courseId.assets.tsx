import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Field, btnGhost, btnPrimary, inputCls, run, useCourse } from "@/components/editor";
import { isMissing, typeLabel, type AssetType } from "@/lib/engine";
import { splitList, type Asset } from "@/lib/courses";

export const Route = createFileRoute("/_authenticated/courses/$courseId/assets")({
  component: AssetsPage,
});

const TYPES = Object.keys(typeLabel) as AssetType[];
const MEDIA: AssetType[] = ["animation", "video", "audio", "image"];
const ACCEPT: Partial<Record<AssetType, string>> = { video: "video/*", audio: "audio/*", image: "image/*", animation: "video/*,image/gif,image/*,.html" };

function AssetsPage() {
  const { courseId } = Route.useParams();
  const { course } = useCourse(courseId);
  const [f, setF] = useState<AssetType | "all">("all");
  const [editing, setEditing] = useState<Asset | "new" | null>(null);
  const list = course.assets.filter((a) => f === "all" || a.type === f);
  const missing = course.assets.filter(isMissing);

  return (
    <div className="space-y-5">
      {missing.length > 0 && (
        <div className="rounded-md border border-destructive bg-destructive/5 p-3 text-sm text-destructive">
          ⚠ 有 {missing.length} 个课件还没有上传文件：{missing.map((m) => `「${m.title}」`).join("、")}。上课时调用会提示缺失。
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", ...TYPES] as const).map((k) => (
          <button key={k} onClick={() => setF(k)} className={`rounded-full px-3 py-1 text-sm ${f === k ? "bg-foreground text-background" : "bg-secondary text-muted-foreground"}`}>
            {k === "all" ? "全部" : typeLabel[k]}
          </button>
        ))}
        <button onClick={() => setEditing("new")} className={`${btnPrimary} ml-auto`}>＋ 新增课件</button>
      </div>

      {editing && <AssetForm key={editing === "new" ? "new" : editing.id} courseId={courseId} asset={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((a) => {
          const miss = isMissing(a);
          return (
            <button key={a.id} onClick={() => setEditing(a)} className={`panel p-4 text-left transition hover:border-foreground ${miss ? "border-destructive" : ""}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="rounded bg-secondary px-2 py-0.5">{typeLabel[a.type as AssetType]}</span>
                <span className="font-mono text-muted-foreground">{a.code}</span>
              </div>
              <div className="mt-2 font-display text-lg">{a.title}</div>
              <div className="mt-2 line-clamp-1 text-xs text-muted-foreground">别名：{a.aliases.join("、") || "—"}</div>
              <div className="mt-1 line-clamp-1 text-xs text-muted-foreground">口令：{a.triggers.map((t) => `“${t}”`).join(" ") || "—"}</div>
              <div className="mt-1 text-xs">
                {miss ? <span className="text-destructive">文件缺失</span>
                  : a.storage_path ? <span className="text-success">已上传文件</span>
                  : a.content.startsWith("builtin:") ? <span className="text-muted-foreground">内置动画</span>
                  : a.type === "exercise" ? <span className="text-muted-foreground">{a.questions.length} 道题</span>
                  : <span className="text-muted-foreground">文字内容</span>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AssetForm({ courseId, asset, onClose }: { courseId: string; asset: Asset | null; onClose: () => void }) {
  const { course, refresh } = useCourse(courseId);
  const [type, setType] = useState<AssetType>((asset?.type as AssetType) ?? "video");
  const [code, setCode] = useState(asset?.code ?? "");
  const [title, setTitle] = useState(asset?.title ?? "");
  const [aliases, setAliases] = useState(asset?.aliases.join("，") ?? "");
  const [triggers, setTriggers] = useState(asset?.triggers.join("，") ?? "");
  const [content, setContent] = useState(asset?.content ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const isMedia = MEDIA.includes(type);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast.error("请填写标题"); return; }
    setBusy(true);
    let storage_path = asset?.storage_path ?? null;
    let mime_type = asset?.mime_type ?? null;
    if (file) {
      const { data: u } = await supabase.auth.getUser();
      const ext = file.name.includes(".") ? file.name.split(".").pop() : "bin";
      const path = `${u.user!.id}/${courseId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("courseware").upload(path, file, file.type ? { contentType: file.type } : {});
      if (error) { setBusy(false); { toast.error("上传失败：" + error.message); return; } }
      storage_path = path;
      mime_type = file.type || (ext === "html" ? "text/html" : null);
    }
    const row = {
      type, title: title.trim(), code: code.trim() || `${type}-${course.assets.length + 1}`,
      aliases: splitList(aliases), triggers: splitList(triggers), content, storage_path, mime_type,
    };
    const ok = await run(asset ? supabase.from("assets").update(row).eq("id", asset.id) : supabase.from("assets").insert({ ...row, course_id: courseId }), refresh, "已保存");
    setBusy(false);
    if (ok) onClose();
  };

  const remove = async () => {
    if (!asset || !confirm(`删除课件「${asset.title}」？`)) return;
    if (asset.storage_path) await supabase.storage.from("courseware").remove([asset.storage_path]);
    if (await run(supabase.from("assets").delete().eq("id", asset.id), refresh, "已删除")) onClose();
  };

  const contentHint: Partial<Record<AssetType, string>> = {
    concept: "概念的解释文字，学生答错时会显示在题目下方。",
    script: "逐字稿内容，展示时以大字显示。",
    experiment: "排序实验的正确顺序，用逗号分隔，如：报关，查验，征税，放行",
    exercise: "题目请到“练习题”页添加。",
  };

  return (
    <form onSubmit={save} className="panel space-y-4 border-foreground p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-xl font-bold">{asset ? "编辑课件" : "新增课件"}</h3>
        <button type="button" onClick={onClose} className="text-sm text-muted-foreground">关闭</button>
      </div>
      <div className="grid gap-4 md:grid-cols-[160px_160px_1fr]">
        <Field label="类型">
          <select value={type} onChange={(e) => setType(e.target.value as AssetType)} className={inputCls}>
            {TYPES.map((t) => <option key={t} value={t}>{typeLabel[t]}</option>)}
          </select>
        </Field>
        <Field label="编号"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="如 C-003" className={inputCls} /></Field>
        <Field label="标题"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="别名" hint="用逗号分隔。老师说出“展示/播放 + 别名”时会匹配到这个课件。">
          <input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="如：查验视频，现场视频" className={inputCls} />
        </Field>
        <Field label="触发口令" hint="用逗号分隔。说出这些整句会直接打开这个课件。">
          <input value={triggers} onChange={(e) => setTriggers(e.target.value)} placeholder="如：播放查验视频" className={inputCls} />
        </Field>
      </div>
      {isMedia ? (
        <Field label="文件" hint={asset?.storage_path ? "已上传文件；重新选择会替换。" : content.startsWith("builtin:") ? "当前使用系统内置动画，也可以上传文件替换。" : "支持视频、音频、图片；动画可上传视频、GIF 或网页文件。单个文件不超过 50MB。"}>
          <input type="file" accept={ACCEPT[type]} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
        </Field>
      ) : type !== "exercise" ? (
        <Field label="内容" hint={contentHint[type]}>
          <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={4} className={inputCls} />
        </Field>
      ) : <p className="text-sm text-muted-foreground">{contentHint.exercise}</p>}
      <div className="flex gap-3">
        <button disabled={busy} className={btnPrimary}>{busy ? "保存中…" : "保存"}</button>
        {asset && <button type="button" onClick={remove} className={`${btnGhost} ml-auto hover:text-destructive`}>删除课件</button>}
      </div>
    </form>
  );
}
