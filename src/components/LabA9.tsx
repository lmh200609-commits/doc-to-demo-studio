import { useState } from "react";
import { judgeA9, speak } from "@/lib/classroom-data";

export function LabA9({ onJudged }: { onJudged?: (comment: string, score: number) => void }) {
  const [v, setV] = useState({ cost: 60, ship: 25, rate: 7.2, commission: 15, margin: 20, price: 16 });
  const [res, setRes] = useState<ReturnType<typeof judgeA9> | null>(null);
  const fields: [keyof typeof v, string][] = [
    ["cost", "商品成本 (¥)"], ["ship", "头程+尾程运费 (¥)"], ["rate", "汇率 (¥/$)"],
    ["commission", "平台佣金率 (%)"], ["margin", "目标利润率 (%)"], ["price", "学生算出的售价 ($)"],
  ];
  const run = () => {
    const r = judgeA9(v, v.price);
    setRes(r);
    speak(r.comment);
    onJudged?.(r.comment, r.score);
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">请学生根据下列条件计算亚马逊美国站售价，填入结果后由系统评判。</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {fields.map(([k, label]) => (
          <label key={k} className="text-xs text-muted-foreground">
            {label}
            <input type="number" step="any" value={v[k]}
              onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}
              className={`mt-1 w-full rounded-md border bg-secondary px-3 py-2 text-base text-foreground outline-none focus:border-primary ${k === "price" ? "border-primary" : ""}`} />
          </label>
        ))}
      </div>
      <button onClick={run} className="rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:opacity-90">提交并评判</button>
      {res && (
        <div className={`rounded-lg border p-4 ${res.pass ? "border-success" : "border-destructive"}`}>
          <div className="flex items-baseline gap-3">
            <span className={`font-display text-4xl ${res.pass ? "text-success" : "text-destructive"}`}>{res.score}</span>
            <span className="text-sm text-muted-foreground">/ 100 · {res.pass ? "通过" : "未通过"}</span>
          </div>
          <p className="mt-2 text-sm">{res.comment}</p>
        </div>
      )}
    </div>
  );
}
