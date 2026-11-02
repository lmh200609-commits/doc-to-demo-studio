import { useMemo, useState } from "react";
import { CLEARANCE_ORDER, judgeOrder, speak } from "@/lib/classroom-data";

const SHUFFLED = ["查验", "征税", "报关", "放行"];

export function LabA9({ onJudged }: { onJudged?: (comment: string, score: number) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const res = useMemo(() => (picked.length === 4 ? judgeOrder(picked) : null), [picked]);

  const pick = (s: string) => {
    const next = [...picked, s];
    setPicked(next);
    if (next.length === 4) {
      const r = judgeOrder(next);
      speak(r.comment);
      onJudged?.(r.comment, r.score);
    }
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">请按【正确顺序】依次点击下面四个清关步骤。</p>
      <div className="flex flex-wrap gap-3">
        {SHUFFLED.map((s) => {
          const idx = picked.indexOf(s);
          return (
            <button key={s} disabled={idx >= 0} onClick={() => pick(s)}
              className="relative min-w-28 rounded-md border-2 border-foreground/80 bg-card px-6 py-4 font-display text-xl transition hover:-translate-y-0.5 hover:border-primary disabled:translate-y-0 disabled:border-border disabled:text-muted-foreground">
              {idx >= 0 && <span className="absolute -top-2.5 -right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{idx + 1}</span>}
              {s}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 border-y border-dashed py-3 font-display text-lg">
        <span className="label-caps mr-2">你的顺序</span>
        {CLEARANCE_ORDER.map((_, i) => (
          <span key={i} className="flex items-center gap-2">
            <span className={`min-w-12 border-b-2 px-1 text-center ${picked[i] ? "border-foreground" : "border-border text-muted-foreground"}`}>{picked[i] ?? "　"}</span>
            {i < 3 && <span className="text-muted-foreground">→</span>}
          </span>
        ))}
      </div>

      {res && (
        <div className={`border-l-4 px-4 py-3 ${res.ok ? "border-success bg-success/10" : "border-destructive bg-destructive/10"}`}>
          <div className="flex items-baseline gap-3">
            <span className={`font-display text-4xl font-bold ${res.ok ? "text-success" : "text-destructive"}`}>{res.score}</span>
            <span className="text-xs text-muted-foreground">R-ORDER · 实验排序评判</span>
          </div>
          <p className="mt-1">{res.comment}</p>
        </div>
      )}
      <button onClick={() => setPicked([])} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">重新开始</button>
    </div>
  );
}
