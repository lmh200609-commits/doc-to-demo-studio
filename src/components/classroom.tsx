import { useEffect, useMemo, useState } from "react";
import { parseOrder, typeLabel, type AssetType, type ChoiceResult } from "@/lib/engine";
import { signedUrl, type AssetFull } from "@/lib/courses";
import { Button } from "@/components/ui/button";
import { fileMime } from "@/lib/courseware";

/** 旧版内置动画：清关流程图（新课程使用需求包里的网页动画） */
export function ClearanceFlow() {
  const steps = ["报关", "查验", "征税", "放行"];
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % 5), 1200); return () => clearInterval(t); }, []);
  return (
    <div className="grid grid-cols-4">
      {steps.map((s, k) => (
        <div key={s} className={`mx-2 rounded-md border-2 p-4 text-center transition-all duration-500 ${k < i ? "border-foreground" : k === i ? "border-primary bg-primary/5" : "border-border text-muted-foreground"}`}>
          <div className="text-xs text-muted-foreground">第 {k + 1} 步</div>
          <div className={`mt-1 font-display text-2xl font-bold ${k === i ? "text-primary" : ""}`}>{s}</div>
        </div>
      ))}
    </div>
  );
}

/** 网页课件（动画/实验）：内置页面直接打开；上传的网页读出内容后在隔离框里运行 */
function HtmlFrame({ asset, tall }: { asset: AssetFull; tall?: boolean | undefined }) {
  const [doc, setDoc] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (asset.page_url || !asset.storage_path) return;
    let alive = true;
    setDoc(null); setErr(false);
    signedUrl(asset.storage_path).then((u) => fetch(u)).then((r) => {
      if (!r.ok) throw new Error("网页读取失败");
      return r.text();
    }).then((t) => alive && setDoc(t)).catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, [asset.page_url, asset.storage_path, retry]);
  const cls = `w-full rounded-md border bg-card ${tall ? "h-[72vh]" : "h-[520px]"}`;
  if (asset.page_url) return <iframe src={asset.page_url} title={asset.title} sandbox="allow-scripts" className={cls} />;
  if (err) return <div className="space-y-3"><p className="text-destructive">网页读取失败，请检查网络或重新上传。</p><Button variant="outline" onClick={() => setRetry((n) => n + 1)}>重新加载</Button></div>;
  if (doc === null) return <p className="text-muted-foreground">正在载入…</p>;
  return <iframe srcDoc={doc} title={asset.title} sandbox="allow-scripts" className={cls} />;
}

function MediaView({ asset, tall }: { asset: AssetFull; tall?: boolean | undefined }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setUrl(null); setErr(false);
    if (asset.storage_path) signedUrl(asset.storage_path).then((u) => alive && setUrl(u)).catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, [asset.storage_path, retry]);
  if (err) return <div className="space-y-3"><p className="text-destructive">文件无法播放或读取，请检查格式或重新上传。</p><Button variant="outline" onClick={() => setRetry((n) => n + 1)}>重新加载</Button></div>;
  if (!url) return <p className="text-muted-foreground">正在载入…</p>;
  const mime = fileMime({ name: asset.storage_path ?? "", type: asset.mime_type ?? "" });
  const h = tall ? "max-h-[72vh]" : "max-h-[520px]";
  if (asset.type === "audio" || mime.startsWith("audio")) return <audio src={url} controls autoPlay onError={() => setErr(true)} className="w-full" />;
  if (asset.type === "video" || mime.startsWith("video")) return <video src={url} controls autoPlay onError={() => setErr(true)} className={`${h} w-full rounded-md bg-foreground`} />;
  if (asset.type === "image" || mime.startsWith("image")) return <img src={url} alt={asset.title} onError={() => setErr(true)} className={`mx-auto ${h} rounded-md`} />;
  return <p className="text-muted-foreground">无法直接展示这种文件。</p>;
}

const isHtml = (a: AssetFull) => !!a.page_url || fileMime({ name: a.storage_path ?? "", type: a.mime_type ?? "" }).includes("html");

/** 排序实验（没有上传实验网页时使用）：学生按正确顺序点击 */
function OrderLab({ asset, onResult }: { asset: AssetFull; onResult: (student: string[]) => void }) {
  const correct = useMemo(() => parseOrder(asset.content), [asset.content]);
  const shuffled = useMemo(() => {
    const s = [...correct.slice(1), correct[0]!].filter(Boolean);
    if (s.length > 2) [s[0], s[1]] = [s[1]!, s[0]!];
    return s;
  }, [correct]);
  const [picked, setPicked] = useState<string[]>([]);
  if (correct.length < 2) return <p className="text-destructive">这个实验还没有设置正确顺序。</p>;
  const pick = (s: string) => {
    const next = [...picked, s];
    setPicked(next);
    if (next.length === correct.length) onResult(next);
  };
  return (
    <div className="space-y-6">
      <p className="text-muted-foreground">请按正确顺序依次点击下面的步骤。</p>
      <div className="flex flex-wrap gap-3">
        {shuffled.map((s) => {
          const idx = picked.indexOf(s);
          return (
            <button key={s} disabled={idx >= 0} onClick={() => pick(s)}
              className="relative min-w-28 rounded-md border-2 border-foreground/80 bg-card px-6 py-4 font-display text-xl transition hover:border-primary disabled:border-border disabled:text-muted-foreground">
              {idx >= 0 && <span className="absolute -top-2.5 -right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{idx + 1}</span>}
              {s}
            </button>
          );
        })}
      </div>
      <button onClick={() => setPicked([])} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">重新开始</button>
    </div>
  );
}

export type LabResult = { score: number; comment: string; ok: boolean };

/** 课堂展示区：老师控制台和投影窗口共用，保证两边看到的一样 */
export function Stage({ asset, result, answer, listening, lab, nonce, tall, onLabResult }: {
  asset: AssetFull | null; result: ChoiceResult | null; answer: string; listening: boolean;
  lab: LabResult | null; nonce: number; tall?: boolean; onLabResult: (student: string[]) => void;
}) {
  if (!asset)
    return (
      <div className="flex min-h-[480px] flex-col items-center justify-center text-center">
        <div className="seal mb-6">助教</div>
        <p className="font-display text-3xl font-bold">等待老师的指令</p>
        <p className="mt-3 max-w-sm text-sm text-muted-foreground">说“你好，助教”后说出要展示的内容，或点左侧的教学环节。</p>
      </div>
    );
  return (
    <div key={`${asset.id}-${nonce}`}>
      <div className="label-caps mb-2">{typeLabel[asset.type as AssetType] ?? asset.type}</div>
      <h2 className={`mb-6 font-display font-bold ${tall ? "text-5xl" : "text-3xl"}`}>{asset.title}</h2>
      {asset.type === "exercise" ? (
        <ExerciseView ex={asset} result={result} answer={answer} listening={listening} big={tall} />
      ) : asset.type === "experiment" ? (
        <div className="space-y-4">
          {isHtml(asset) ? <HtmlFrame asset={asset} tall={tall} /> : <OrderLab asset={asset} onResult={onLabResult} />}
          {lab && (
            <div className={`border-l-4 px-4 py-3 ${lab.ok ? "border-success bg-success/10" : "border-destructive bg-destructive/10"}`}>
              <span className={`font-display text-4xl font-bold ${lab.ok ? "text-success" : "text-destructive"}`}>{lab.score}</span>
              <p className="mt-1 text-lg">{lab.comment}</p>
            </div>
          )}
        </div>
      ) : isHtml(asset) ? (
        <HtmlFrame asset={asset} tall={tall} />
      ) : asset.storage_path ? (
        <MediaView asset={asset} tall={tall} />
      ) : asset.content === "builtin:clearance-flow" ? (
        <ClearanceFlow />
      ) : (
        <div className="max-w-4xl space-y-6">
          <p className={`whitespace-pre-wrap font-display leading-[1.9] ${tall ? "text-4xl" : "text-2xl"}`}>{asset.content || "（这个环节还没有内容）"}</p>
          {asset.type === "concept" && asset.misconceptions && (
            <p className="border-l-4 border-accent bg-secondary px-4 py-3 text-lg"><span className="label-caps mr-2">常见误解</span>{asset.misconceptions}</p>
          )}
        </div>
      )}
    </div>
  );
}

function ExerciseView({ ex, result, answer, listening, big }: { ex: AssetFull; result: ChoiceResult | null; answer: string; listening: boolean; big?: boolean | undefined }) {
  if (ex.questions.length === 0) return <p className="text-muted-foreground">这套练习题还没有题目。</p>;
  const t = big ? "text-3xl" : "text-xl";
  return (
    <div className="space-y-6">
      {ex.questions.map((q, n) => {
        const it = result?.items[n];
        return (
          <div key={q.id} className="border-b border-dashed pb-5 last:border-0">
            <div className="flex items-baseline gap-3">
              <span className={`font-display text-primary ${t}`}>{n + 1}.</span>
              <p className={`font-display ${t}`}>{q.text}</p>
              {it && <span className={`ml-auto shrink-0 text-sm ${it.ok ? "text-success" : "text-destructive"}`}>{it.ok ? "✓ 正确" : `✗ 学生选 ${it.pick ?? "未答"}`}</span>}
            </div>
            <div className="mt-3 grid gap-2 pl-7 sm:grid-cols-3">
              {q.options.map((o) => {
                const letter = o.trim()[0]?.toUpperCase();
                const isAns = it && letter === q.answer;
                const isWrongPick = it && !it.ok && letter === it.pick;
                return <div key={o} className={`rounded-md border px-3 py-2 ${big ? "text-xl" : "text-sm"} ${isAns ? "border-success bg-success/10" : isWrongPick ? "border-destructive bg-destructive/10 line-through" : ""}`}>{o}</div>;
              })}
            </div>
            {it && !it.ok && <p className="mt-2 pl-7 text-sm text-muted-foreground">{it.feedback}</p>}
          </div>
        );
      })}
      {listening && <p className="text-primary">● 正在听同学作答…</p>}
      {result && (
        <div className="flex items-center gap-5 border-t-2 border-foreground pt-4">
          <span className={`font-display text-6xl font-bold ${result.pass ? "text-success" : "text-destructive"}`}>{result.score}</span>
          <div>
            <div className="font-display text-lg">{result.comment}</div>
            {answer && <div className="text-xs text-muted-foreground">同学的回答：“{answer}”</div>}
          </div>
        </div>
      )}
    </div>
  );
}
