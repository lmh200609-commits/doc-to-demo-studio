import { useEffect, useMemo, useState } from "react";
import { judgeOrder, parseOrder, type ERubric } from "@/lib/engine";
import { signedUrl, type Asset } from "@/lib/courses";
import { speak } from "@/lib/speech";

/** 内置动画：清关流程图 */
export function ClearanceFlow() {
  const steps = ["报关", "查验", "征税", "放行"];
  const desc = ["向海关申报货物信息并提交单证", "海关核对货物与单证是否一致", "按税则缴纳关税及进口环节税", "海关准予货物放行提离"];
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % 5), 1200); return () => clearInterval(t); }, []);
  return (
    <div>
      <div className="grid grid-cols-4">
        {steps.map((s, k) => (
          <div key={s} className={`mx-2 rounded-md border-2 p-4 text-center transition-all duration-500 ${k < i ? "border-foreground" : k === i ? "-translate-y-1 border-primary bg-primary/5" : "border-border text-muted-foreground"}`}>
            <div className="text-xs text-muted-foreground">第 {k + 1} 步</div>
            <div className={`mt-1 font-display text-2xl font-bold ${k === i ? "text-primary" : ""}`}>{s}</div>
            <div className="mt-2 text-xs leading-relaxed text-muted-foreground">{desc[k]}</div>
          </div>
        ))}
      </div>
      <div className="relative mx-2 mt-6 h-1 rounded bg-muted">
        <div className="absolute inset-y-0 left-0 rounded bg-primary transition-all duration-700" style={{ width: `${Math.min(i, 4) * 25}%` }} />
      </div>
      <p className="mt-6 font-display text-lg leading-relaxed">报关 → 查验 → 征税 → 放行。报关只是清关的第一个环节。</p>
    </div>
  );
}

/** 已上传的媒体文件 */
export function MediaView({ asset }: { asset: Asset }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    setUrl(null); setErr(false);
    if (asset.storage_path) signedUrl(asset.storage_path).then((u) => alive && setUrl(u)).catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, [asset.storage_path]);
  if (err) return <p className="text-destructive">文件读取失败，请到课件库重新上传。</p>;
  if (!url) return <p className="text-muted-foreground">正在载入…</p>;
  const mime = asset.mime_type ?? "";
  if (asset.type === "audio" || mime.startsWith("audio")) return <audio src={url} controls autoPlay className="w-full" />;
  if (mime.startsWith("video")) return <video src={url} controls autoPlay className="max-h-[520px] w-full rounded-md bg-foreground" />;
  if (mime.startsWith("image")) return <img src={url} alt={asset.title} className="mx-auto max-h-[520px] rounded-md" />;
  return <iframe src={url} title={asset.title} sandbox="allow-scripts" className="h-[520px] w-full rounded-md border" />;
}

/** 排序实验：学生按正确顺序点击 */
export function OrderLab({ asset, rubric, onJudged }: { asset: Asset; rubric: ERubric | undefined; onJudged?: (r: { comment: string; score: number }, student: string[]) => void }) {
  const correct = useMemo(() => parseOrder(asset.content), [asset.content]);
  // 固定打乱：轮转 + 交换，保证与正确顺序不同
  const shuffled = useMemo(() => {
    const s = [...correct.slice(1), correct[0]!].filter(Boolean);
    if (s.length > 2) [s[0], s[1]] = [s[1]!, s[0]!];
    return s;
  }, [correct]);
  const [picked, setPicked] = useState<string[]>([]);
  const res = picked.length === correct.length && rubric ? judgeOrder(picked, correct, rubric) : null;

  if (correct.length < 2) return <p className="text-destructive">这个实验还没有设置正确顺序，请到课件库填写。</p>;
  if (!rubric) return <p className="text-destructive">本课程缺少“排序实验”评判标准，请到评判标准页补上。</p>;

  const pick = (s: string) => {
    const next = [...picked, s];
    setPicked(next);
    if (next.length === correct.length) {
      const r = judgeOrder(next, correct, rubric);
      speak(r.comment);
      onJudged?.(r, next);
    }
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">请按正确顺序依次点击下面的步骤。</p>
      <div className="flex flex-wrap gap-3">
        {shuffled.map((s) => {
          const idx = picked.indexOf(s);
          return (
            <button key={s} disabled={idx >= 0 || !!res} onClick={() => pick(s)}
              className="relative min-w-28 rounded-md border-2 border-foreground/80 bg-card px-6 py-4 font-display text-xl transition hover:-translate-y-0.5 hover:border-primary disabled:translate-y-0 disabled:border-border disabled:text-muted-foreground">
              {idx >= 0 && <span className="absolute -top-2.5 -right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{idx + 1}</span>}
              {s}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-y border-dashed py-3 font-display text-lg">
        <span className="label-caps mr-2">学生的顺序</span>
        {correct.map((_, i) => (
          <span key={i} className="flex items-center gap-2">
            <span className={`min-w-12 border-b-2 px-1 text-center ${picked[i] ? "border-foreground" : "border-border text-muted-foreground"}`}>{picked[i] ?? "　"}</span>
            {i < correct.length - 1 && <span className="text-muted-foreground">→</span>}
          </span>
        ))}
      </div>
      {res && (
        <div className={`border-l-4 px-4 py-3 ${res.ok ? "border-success bg-success/10" : "border-destructive bg-destructive/10"}`}>
          <span className={`font-display text-4xl font-bold ${res.ok ? "text-success" : "text-destructive"}`}>{res.score}</span>
          <p className="mt-1">{res.comment}</p>
        </div>
      )}
      <button onClick={() => setPicked([])} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">重新开始</button>
    </div>
  );
}
