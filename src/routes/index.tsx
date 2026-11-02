import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LabA9 } from "@/components/LabA9";
import {
  ASSISTANT, CLEARANCE_ORDER, assets, course, exercise04, judgeChoices, matchIntent, setTTS, speak, typeLabel, type Asset,
} from "@/lib/classroom-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "课堂控制台 · AI 智能课堂" },
      { name: "description", content: "对助教说出指令，调出清关动画、练习题和 A9 实验，并在屏幕上评判学生作答。" },
      { property: "og:title", content: "课堂控制台 · AI 智能课堂" },
      { property: "og:description", content: "对助教说出指令，调出课件、练习题和实验，并自动评判学生作答。" },
    ],
  }),
  component: Console,
});

const STATES = ["待机", "听指令", "执行", "展示", "听作答", "评判", "反馈"] as const;
type St = (typeof STATES)[number];
type Who = "教师" | "学生" | "助教";
type Log = { t: string; who: Who; text: string };
type Judged = ReturnType<typeof judgeChoices>;

const DEMO: { who: "教师" | "学生"; text: string }[] = [
  { who: "教师", text: "你好，助教" },
  { who: "教师", text: "给大家展示一下对应的动画" },
  { who: "教师", text: "调出第四套练习题" },
  { who: "教师", text: "请同学回答" },
  { who: "学生", text: "第一题选A，第二题选C，第三题选C" },
  { who: "教师", text: "让我们来做两个练习，帮我们打开A九那个实验页面" },
];

function Console() {
  const [state, setState] = useState<St>("待机");
  const [shown, setShown] = useState<Asset | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<Judged | null>(null);
  const [answer, setAnswer] = useState("");
  const [bubble, setBubble] = useState<string>("说“你好，助教”唤醒我");
  const [tts, setTts] = useState(false);
  const [demoRunning, setDemoRunning] = useState(false);
  const answerMode = useRef(false);
  const recRef = useRef<any>(null);

  useEffect(() => setTTS(tts), [tts]);

  const log = (who: Who, text: string) =>
    setLogs((l) => [{ t: new Date().toLocaleTimeString("zh-CN", { hour12: false }), who, text }, ...l].slice(0, 60));
  const say = (text: string) => { setBubble(text); log("助教", text); speak(text); };

  const show = (a: Asset) => { setShown(a); setResult(null); setState("展示"); };

  const reset = () => {
    window.speechSynthesis?.cancel();
    answerMode.current = false;
    setState("待机"); setBubble("已回到待机"); log("助教", "已回到待机");
  };

  const handle = (text: string, who: "教师" | "学生" = answerMode.current ? "学生" : "教师") => {
    if (!text.trim()) return;
    log(who, text);
    if (who === "学生") {
      setAnswer(text); setState("评判");
      const r = judgeChoices(text);
      setTimeout(() => {
        setResult(r); setState("反馈");
        say(`${r.comment}，得分 ${r.score}。`);
        answerMode.current = false;
      }, 700);
      return;
    }
    setState("执行");
    const m = matchIntent(text);
    log("助教", `理解为 ${m.intent}${m.matched ? `（命中“${m.matched}”）` : ""}${m.asset ? ` → ${m.asset.id}` : ""}`);
    setTimeout(() => {
      switch (m.intent) {
        case "WAKE": setState("听指令"); return say(ASSISTANT.reply);
        case "STOP": return reset();
        case "START_ANSWER":
          if (shown?.id !== "ex-004") show(assets.find((a) => a.id === "ex-004")!);
          answerMode.current = true; setState("听作答"); setResult(null);
          return say("请同学作答，例如：第一题选 A");
        case "JUDGE":
          if (answer) { answerMode.current = true; handle(answer, "学生"); } else say("还没有收到作答");
          return;
        case "UNKNOWN":
          setState("待机"); return say("没听懂，请换种说法");
        default:
          if (m.asset?.missing) { setState("待机"); return say(`「${m.asset.title}」文件缺失，请检查课件`); }
          if (m.asset) { show(m.asset); setBubble(`已打开：${m.asset.title}`); }
      }
    }, 500);
  };

  const runDemo = async () => {
    setDemoRunning(true);
    for (const s of DEMO) {
      handle(s.text, s.who);
      await new Promise((r) => setTimeout(r, 2400));
    }
    setDemoRunning(false);
  };

  const toggleMic = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { say("当前浏览器不支持语音识别，请用文字输入"); return; }
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR(); rec.lang = "zh-CN"; rec.interimResults = false;
    rec.onresult = (e: any) => handle(e.results[0][0].transcript);
    rec.onend = () => setListening(false);
    rec.start(); recRef.current = rec; setListening(true);
    if (!answerMode.current) setState("听指令");
  };

  useEffect(() => () => recRef.current?.stop(), []);

  const lesson = course.units[0]!.lessons[0]!;
  const activeStep = lesson.atoms.find((a) => a.assetId === shown?.id)?.step ?? 0;

  return (
    <div className="space-y-5">
      {/* 课次进度条 */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4">
        <div>
          <div className="label-caps">{course.units[0]!.name}</div>
          <h1 className="mt-1 font-display text-3xl font-bold">{lesson.name}</h1>
        </div>
        <ol className="flex flex-wrap items-center gap-1">
          {lesson.atoms.map((a, i) => (
            <li key={a.step} className="flex items-center gap-1">
              <button onClick={() => { show(assets.find((x) => x.id === a.assetId)!); log("教师", `点选：${a.label}`); }}
                className={`flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm transition hover:bg-secondary ${activeStep === a.step ? "text-primary" : activeStep > a.step ? "text-foreground" : "text-muted-foreground"}`}>
                <span className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] ${activeStep === a.step ? "border-primary bg-primary text-primary-foreground" : activeStep > a.step ? "border-foreground" : ""}`}>{a.step}</span>
                {a.label}
              </button>
              {i < lesson.atoms.length - 1 && <span className="h-px w-4 bg-border" />}
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        {/* 展示区：像一页教材 */}
        <section className="panel relative min-h-[620px] overflow-hidden">
          <div className="flex items-center justify-between border-b px-7 py-3 text-xs text-muted-foreground">
            <span>{shown ? `${typeLabel[shown.type]} · ${shown.id}` : "课堂展示区"}</span>
            <span className="font-mono">{shown?.path ?? "—"}</span>
          </div>
          <div className="p-8">
            {!shown ? (
              <div className="flex min-h-[480px] flex-col items-center justify-center text-center">
                <div className="seal mb-6">助教</div>
                <p className="font-display text-3xl font-bold">等待老师的指令</p>
                <p className="mt-3 max-w-sm text-sm text-muted-foreground">先说“你好，助教”，再说出要展示的内容；也可以点上方的课次步骤或“按主场景演示”。</p>
              </div>
            ) : (
              <>
                <h2 className="mb-6 font-display text-3xl font-bold">{shown.title}</h2>
                <Display asset={shown} result={result} state={state} answer={answer}
                  onLab={(c, s) => { setState("反馈"); log("助教", `A9 评判 ${s} 分：${c}`); setBubble(c); }} />
              </>
            )}
          </div>
        </section>

        {/* 助教面板 */}
        <aside className="flex flex-col gap-4">
          <div className="panel p-5">
            <div className="flex items-center justify-between">
              <span className="label-caps">系统状态</span>
              <span className="font-display text-lg text-primary">{state}</span>
            </div>
            <div className="mt-3 flex gap-1">
              {STATES.map((s) => (
                <div key={s} title={s} className={`h-1.5 flex-1 rounded-full transition ${state === s ? "bg-primary" : "bg-muted"}`} />
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
              {STATES.map((s) => <span key={s}>{s}</span>)}
            </div>

            <div className="mt-5 flex items-center gap-4">
              <button onClick={toggleMic} aria-label="点击说话"
                className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-2 border-primary text-xs font-medium transition ${listening ? "bg-primary text-primary-foreground pulse-ring" : "text-primary hover:bg-secondary"}`}>
                <span className="text-2xl">🎙</span>{listening ? "聆听中" : "说话"}
              </button>
              <div className="relative flex-1 rounded-md border bg-secondary px-3 py-2.5 text-sm">
                <span className="label-caps block">助教</span>
                <span className="font-display">{bubble}</span>
              </div>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handle(input); setInput(""); }} className="mt-4 flex gap-2">
              <input value={input} onChange={(e) => setInput(e.target.value)}
                placeholder={state === "听作答" ? "输入学生答案，如：1A 2B 3C" : "输入指令，如：展示动画"}
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
              <button className="rounded-md bg-foreground px-3 text-sm text-background">发送</button>
            </form>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["你好，助教", "解释清关流程", "播放视频", "评判一下"].map((q) => (
                <button key={q} onClick={() => handle(q, "教师")} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:border-foreground hover:text-foreground">{q}</button>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button onClick={runDemo} disabled={demoRunning} className="flex-1 rounded-md bg-primary py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-60">
                {demoRunning ? "演示进行中…" : "▶ 按主场景演示"}
              </button>
              <button onClick={reset} className="rounded-md border px-3 text-sm hover:bg-secondary">回到待机</button>
            </div>
            <label className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={tts} onChange={(e) => setTts(e.target.checked)} className="accent-primary" />
              朗读评语（预留功能，第一版以屏幕输出为主）
            </label>
          </div>

          <div className="panel min-h-0 flex-1 p-5">
            <div className="mb-2 label-caps">课堂记录</div>
            <div className="max-h-[300px] overflow-y-auto pr-1 text-xs">
              {logs.length === 0 && <p className="py-2 text-muted-foreground">暂无记录</p>}
              {logs.map((l, i) => (
                <div key={i} className="grid grid-cols-[36px_1fr] gap-2 border-b border-dashed py-2">
                  <span className={l.who === "助教" ? "text-accent" : l.who === "学生" ? "text-success" : "text-primary"}>{l.who}</span>
                  <div><div>{l.text}</div><div className="mt-0.5 text-[10px] text-muted-foreground">{l.t}</div></div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ClearanceFlow() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % 5), 1200); return () => clearInterval(t); }, []);
  const desc = ["向海关申报货物信息并提交单证", "海关核对货物与单证是否一致", "按税则缴纳关税及进口环节税", "海关准予货物放行提离"];
  return (
    <div>
      <div className="grid grid-cols-4 gap-0">
        {CLEARANCE_ORDER.map((s, k) => (
          <div key={s} className="relative">
            <div className={`mx-2 rounded-md border-2 p-4 text-center transition-all duration-500 ${k < i ? "border-foreground" : k === i ? "border-primary bg-primary/5 -translate-y-1" : "border-border text-muted-foreground"}`}>
              <div className="text-xs text-muted-foreground">第 {k + 1} 步</div>
              <div className={`mt-1 font-display text-2xl font-bold ${k === i ? "text-primary" : ""}`}>{s}</div>
              <div className="mt-2 text-xs leading-relaxed text-muted-foreground">{desc[k]}</div>
            </div>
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

function Display({ asset, result, state, answer, onLab }: { asset: Asset; result: Judged | null; state: St; answer: string; onLab: (c: string, s: number) => void }) {
  if (asset.type === "animation") return <ClearanceFlow />;
  if (asset.type === "concept")
    return <p className="max-w-3xl font-display text-2xl leading-[1.9]">{asset.content}</p>;
  if (asset.type === "experiment") return <LabA9 onJudged={onLab} />;
  if (asset.type === "exercise")
    return (
      <div className="space-y-6">
        {exercise04.questions.map((q, n) => {
          const it = result?.items[n];
          return (
            <div key={q.id} className="border-b border-dashed pb-5 last:border-0">
              <div className="flex items-baseline gap-3">
                <span className="font-display text-xl text-primary">{n + 1}.</span>
                <p className="font-display text-xl">{q.text}</p>
                {it && <span className={`ml-auto shrink-0 text-sm ${it.ok ? "text-success" : "text-destructive"}`}>{it.ok ? "✓ 正确" : `✗ 学生选 ${it.pick ?? "未答"}`}</span>}
              </div>
              <div className="mt-3 grid gap-2 pl-7 sm:grid-cols-3">
                {q.options.map((o) => {
                  const letter = o[0];
                  const isAns = it && letter === q.answer;
                  const isWrongPick = it && !it.ok && letter === it.pick;
                  return (
                    <div key={o} className={`rounded-md border px-3 py-2 text-sm ${isAns ? "border-success bg-success/10" : isWrongPick ? "border-destructive bg-destructive/10 line-through" : ""}`}>{o}</div>
                  );
                })}
              </div>
              {it && !it.ok && <p className="mt-2 pl-7 text-sm text-muted-foreground">{it.feedback}</p>}
            </div>
          );
        })}
        {state === "听作答" && <p className="text-sm text-primary">● 正在听学生作答…</p>}
        {state === "评判" && <p className="text-sm text-muted-foreground">评判中…</p>}
        {result && (
          <div className="flex items-center gap-5 border-t-2 border-foreground pt-4">
            <span className={`font-display text-6xl font-bold ${result.pass ? "text-success" : "text-destructive"}`}>{result.score}</span>
            <div>
              <div className="font-display text-lg">{result.comment}</div>
              <div className="text-xs text-muted-foreground">学生答案：“{answer}” · 依据 R-CHOICE</div>
            </div>
          </div>
        )}
      </div>
    );
  return <p className="text-destructive">资产文件缺失</p>;
}
