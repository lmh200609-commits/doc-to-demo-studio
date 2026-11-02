import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LabA9 } from "@/components/LabA9";
import {
  assets, course, exercise04, judgeOral, matchIntent, speak, typeLabel, type Asset,
} from "@/lib/classroom-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "课堂控制台 · AI 智能课堂" },
      { name: "description", content: "用语音指令调用课件、展示练习、打开实验并自动评判学生作答。" },
      { property: "og:title", content: "课堂控制台 · AI 智能课堂" },
      { property: "og:description", content: "用语音指令调用课件、展示练习、打开实验并自动评判学生作答。" },
    ],
  }),
  component: Console,
});

const STATES = ["待机", "听指令", "执行", "展示", "听作答", "评判", "反馈"] as const;
type St = (typeof STATES)[number];
type Log = { t: string; who: "教师" | "学生" | "系统"; text: string };

const DEMO: { who: "教师" | "学生"; text: string }[] = [
  { who: "教师", text: "给大家展示一下对应的动画" },
  { who: "教师", text: "调出第 4 套练习题" },
  { who: "教师", text: "请同学回答" },
  { who: "学生", text: "卖家要承担国际运费、进口关税，还有目的国的清关费用" },
  { who: "教师", text: "让我们来做两个练习，帮我们打开 A9 那个实验页面" },
];

function Console() {
  const [state, setState] = useState<St>("待机");
  const [shown, setShown] = useState<Asset | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof judgeOral> | null>(null);
  const [answer, setAnswer] = useState("");
  const answerMode = useRef(false);
  const recRef = useRef<any>(null);

  const log = (who: Log["who"], text: string) =>
    setLogs((l) => [{ t: new Date().toLocaleTimeString("zh-CN"), who, text }, ...l].slice(0, 60));

  const reset = () => {
    window.speechSynthesis?.cancel();
    answerMode.current = false;
    setState("待机"); log("系统", "已回到待机");
  };

  const handle = (text: string, who: "教师" | "学生" = answerMode.current ? "学生" : "教师") => {
    if (!text.trim()) return;
    log(who, text);
    if (who === "学生") {
      setAnswer(text);
      setState("评判");
      const r = judgeOral(text);
      setTimeout(() => {
        setResult(r); setState("反馈");
        log("系统", `评判：${r.score} 分 — ${r.comment}`);
        speak(`${r.score}分。${r.comment}`);
        answerMode.current = false;
      }, 700);
      return;
    }
    setState("执行");
    const m = matchIntent(text);
    log("系统", `意图识别：${m.intent}${m.matched ? `（命中“${m.matched}”）` : ""}${m.asset ? ` → ${m.asset.id}` : ""}`);
    setTimeout(() => {
      switch (m.intent) {
        case "STOP": return reset();
        case "START_ANSWER":
          answerMode.current = true; setState("听作答"); setResult(null);
          log("系统", "请学生作答，下一句将作为学生答案"); return;
        case "JUDGE":
          if (answer) { answerMode.current = true; handle(answer, "学生"); } else log("系统", "暂无作答可评判");
          return;
        case "UNKNOWN":
          setState("待机"); log("系统", "没听懂这条指令，请换种说法"); speak("没听懂，请再说一次"); return;
        default:
          if (m.asset?.missing) {
            setState("待机"); log("系统", `⚠ 资产 ${m.asset.title} 文件缺失，已回到待机`); speak("这个课件文件缺失"); return;
          }
          setShown(m.asset ?? null); setResult(null); setState("展示");
          if (m.asset?.content) speak(m.asset.content.slice(0, 60));
      }
    }, 500);
  };

  const runDemo = async () => {
    for (const s of DEMO) {
      handle(s.text, s.who);
      await new Promise((r) => setTimeout(r, 2600));
    }
  };

  const toggleMic = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { log("系统", "当前浏览器不支持语音识别，请使用文字输入"); return; }
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR(); rec.lang = "zh-CN"; rec.interimResults = false;
    rec.onresult = (e: any) => handle(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    rec.start(); recRef.current = rec; setListening(true);
    if (!answerMode.current) setState("听指令");
  };

  useEffect(() => () => recRef.current?.stop(), []);

  return (
    <div className="grid gap-5 lg:grid-cols-[250px_1fr] xl:grid-cols-[260px_1fr_380px]">
      {/* 课程导航 */}
      <aside className="panel p-4">
        <div className="label-caps">Course · 课程</div>
        <div className="mt-1 font-display text-lg font-bold">{course.name}</div>
        {course.units.map((u) => (
          <div key={u.name} className="mt-4">
            <div className="text-sm text-primary">{u.name}</div>
            {u.lessons.map((l) => (
              <div key={l.name} className="mt-2">
                <div className="text-sm">{l.name}</div>
                <ol className="mt-2 space-y-1">
                  {l.atoms.map((a) => (
                    <li key={a.step}>
                      <button onClick={() => { const as = assets.find((x) => x.id === a.assetId)!; setShown(as); setResult(null); setState("展示"); log("教师", `点选：${a.label}`); }}
                        className={`w-full rounded-lg border-l-2 px-3 py-2 text-left text-sm transition hover:bg-secondary ${shown?.id === a.assetId ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground"}`}>
                        {a.step}. {a.label}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        ))}
      </aside>

      {/* 展示区 */}
      <section className="panel relative min-h-[600px] overflow-hidden p-7">
        {!shown ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
            <div className="font-display text-4xl font-bold text-chalk glow-text">课堂展示区</div>
            <p className="mt-2 text-sm">对右侧说出指令，或点击“按主场景演示”</p>
          </div>
        ) : (
          <div>
            <div className="mb-4 flex items-center gap-2">
              <span className="rounded-full border border-primary/50 bg-primary/10 px-3 py-0.5 text-xs text-primary">{typeLabel[shown.type]}</span>
              <h2 className="font-display text-2xl font-bold">{shown.title}</h2>
            </div>
            <Display asset={shown} onLab={(c, s) => { setState("反馈"); log("系统", `A9 评判：${s} 分 — ${c}`); }} />
            {shown.id === "EX-04" && (result || state === "听作答" || state === "评判") && (
              <div className="mt-5 rounded-lg border p-4">
                {state === "听作答" && <p className="text-sm text-accent">● 正在听学生作答…</p>}
                {state === "评判" && <p className="text-sm text-primary">评判中…</p>}
                {result && (
                  <>
                    <p className="text-sm text-muted-foreground">学生答案：“{answer}”</p>
                    <div className="mt-2 flex items-baseline gap-3">
                      <span className={`font-display text-5xl ${result.pass ? "text-success" : "text-destructive"}`}>{result.score}</span>
                      <span className="text-sm text-muted-foreground">/ 100</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {result.hits.map((h) => (
                        <span key={h.name} className={`rounded px-2 py-0.5 text-xs ${h.hit ? "bg-success text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{h.hit ? "✓" : "✗"} {h.name} {h.weight}</span>
                      ))}
                    </div>
                    <p className="mt-3 text-sm">{result.comment}</p>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 语音面板 */}
      <aside className="panel flex flex-col gap-4 p-5 lg:col-span-2 xl:col-span-1">
        <div>
          <div className="mb-2 label-caps">系统状态</div>
          <div className="grid grid-cols-4 gap-1.5">
            {STATES.map((s) => (
              <div key={s} className={`rounded-full px-1 py-1.5 text-center text-xs transition ${state === s ? "bg-primary text-primary-foreground pulse-ring" : "border bg-secondary/50 text-muted-foreground"}`}>{s}</div>
            ))}
          </div>
        </div>
        <button onClick={toggleMic}
          className={`mx-auto flex h-28 w-28 items-center justify-center rounded-full border-2 transition text-sm font-medium ${listening ? "border-primary bg-primary text-primary-foreground pulse-ring" : "border-primary/60 bg-primary/5 text-primary shadow-[var(--shadow-glow)] hover:bg-primary/15"}`}>
          {listening ? "聆听中…" : "🎙 点击说话"}
        </button>
        <form onSubmit={(e) => { e.preventDefault(); handle(input); setInput(""); }} className="flex gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={answerMode.current ? "输入学生答案…" : "输入指令，如：展示动画"}
            className="flex-1 rounded-md border bg-secondary px-3 py-2 text-sm outline-none focus:border-primary" />
          <button className="rounded-md bg-primary px-3 text-sm text-primary-foreground">发送</button>
        </form>
        <div className="flex gap-2">
          <button onClick={runDemo} className="flex-1 rounded-full bg-accent py-2.5 text-sm font-medium text-accent-foreground">▶ 按主场景演示</button>
          <button onClick={reset} className="rounded-md border px-3 text-sm hover:bg-secondary">回到待机</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["读一下逐字稿", "解释综合税", "播放视频", "评判一下"].map((q) => (
            <button key={q} onClick={() => handle(q, "教师")} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">{q}</button>
          ))}
        </div>
        <div className="min-h-0 flex-1">
          <div className="mb-2 label-caps">执行日志</div>
          <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1 text-xs">
            {logs.length === 0 && <p className="text-muted-foreground">暂无记录</p>}
            {logs.map((l, i) => (
              <div key={i} className="rounded-lg border-l-2 border-primary/40 bg-secondary/60 p-2">
                <span className={l.who === "系统" ? "text-accent" : l.who === "学生" ? "text-success" : "text-primary"}>{l.who}</span>
                <span className="ml-2 text-muted-foreground">{l.t}</span>
                <div className="mt-0.5">{l.text}</div>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

function Display({ asset, onLab }: { asset: Asset; onLab: (c: string, s: number) => void }) {
  if (asset.type === "animation")
    return (
      <div className="overflow-hidden rounded-lg border bg-secondary p-6">
        <div className="flex justify-between text-sm text-muted-foreground">
          <span>🏭 国内工厂</span><span>🚢 头程海运</span><span>🏬 海外仓</span><span>🏠 海外买家</span>
        </div>
        <div className="relative mt-6 h-16 rounded bg-muted">
          <div className="anim-ship absolute top-3 left-2 text-3xl">📦</div>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">动画演示：商品从国内工厂经头程物流进入海外仓，再由尾程派送到买家手中。</p>
      </div>
    );
  if (asset.type === "audio")
    return <div className="rounded-lg border bg-secondary p-6"><button onClick={() => speak("关税是进口国海关对进口商品征收的税。")} className="rounded-md bg-primary px-4 py-2 text-primary-foreground">▶ 播放音频</button></div>;
  if (asset.type === "script" || asset.type === "concept")
    return <p className="font-display text-2xl leading-relaxed text-chalk">{asset.content}</p>;
  if (asset.type === "exercise")
    return (
      <div>
        <p className="font-display text-2xl leading-relaxed text-chalk">{exercise04.question}</p>
        <p className="mt-3 text-sm text-muted-foreground">教师说“请同学回答”后，学生对着麦克风作答。</p>
      </div>
    );
  if (asset.type === "experiment") return <LabA9 onJudged={onLab} />;
  return <p className="text-destructive">资产文件缺失</p>;
}
