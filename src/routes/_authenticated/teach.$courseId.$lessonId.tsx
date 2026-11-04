import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ClearanceFlow, MediaView, OrderLab } from "@/components/classroom";
import { courseQuery, type AssetFull } from "@/lib/courses";
import { isMissing, judgeChoices, matchIntent, typeLabel, type AssetType, type ChoiceResult } from "@/lib/engine";
import { setTTS, speak } from "@/lib/speech";
import { ASSISTANT_REPLY } from "@/lib/defaults";

export const Route = createFileRoute("/_authenticated/teach/$courseId/$lessonId")({
  head: () => ({
    meta: [
      { title: "课堂播控台 · 小助教智能课堂" },
      { name: "description", content: "对助教说出指令，调出课件与练习题，并自动评判学生作答。" },
      { property: "og:title", content: "课堂播控台 · 小助教智能课堂" },
      { property: "og:description", content: "语音调用课件，自动评判学生作答。" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(courseQuery(params.courseId)),
  component: Console,
  errorComponent: ({ error }) => <p className="text-destructive">{(error as Error).message}</p>,
});

const STATES = ["待机", "听指令", "执行", "展示", "听作答", "评判", "反馈"] as const;
type St = (typeof STATES)[number];
type Who = "教师" | "学生" | "助教";
type Log = { t: string; who: Who; text: string };

function Console() {
  const { courseId, lessonId } = Route.useParams();
  const { data: course } = useSuspenseQuery(courseQuery(courseId));
  const qc = useQueryClient();
  const unit = course.units.find((u) => u.lessons.some((l) => l.id === lessonId));
  const lesson = unit?.lessons.find((l) => l.id === lessonId);
  const assets = course.assets;
  const choiceRubric = course.rubrics.find((r) => r.applies_to === "choice");
  const orderRubric = course.rubrics.find((r) => r.applies_to === "experiment-order");
  const concepts = assets.filter((a) => a.type === "concept");

  const [state, setState] = useState<St>("待机");
  const [shown, setShown] = useState<AssetFull | null>(null);
  const [exercise, setExercise] = useState<AssetFull | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<ChoiceResult | null>(null);
  const [answer, setAnswer] = useState("");
  const [bubble, setBubble] = useState("说“你好，助教”唤醒我");
  const [tts, setTts] = useState(false);
  const answerMode = useRef(false);
  const recRef = useRef<any>(null);
  const sessionId = useRef<Promise<string | null> | null>(null);

  useEffect(() => setTTS(tts), [tts]);
  useEffect(() => () => recRef.current?.stop(), []);

  if (!lesson || !unit) return <p className="text-destructive">没有找到这节课。<Link to="/courses" className="underline">返回我的课程</Link></p>;

  const log = (who: Who, text: string) =>
    setLogs((l) => [{ t: new Date().toLocaleTimeString("zh-CN", { hour12: false }), who, text }, ...l].slice(0, 80));
  const say = (text: string) => { setBubble(text); log("助教", text); speak(text); };

  const record = async (kind: "choice" | "order", asset_title: string, student_text: string, score: number, comment: string) => {
    if (!sessionId.current) {
      sessionId.current = (async () => {
        const { data } = await supabase.from("class_sessions").insert({ lesson_id: lesson.id, lesson_name: lesson.name, course_name: course.name }).select("id").single();
        return data?.id ?? null;
      })();
    }
    const sid = await sessionId.current;
    if (!sid) return;
    await supabase.from("answers").insert({ session_id: sid, kind, asset_title, student_text, score, comment });
    qc.invalidateQueries({ queryKey: ["sessions"] });
  };

  const show = (a: AssetFull) => {
    if (isMissing(a)) { setState("待机"); say(`「${a.title}」还没有上传文件，请到课件库检查`); return; }
    setShown(a); setResult(null); setState("展示");
    if (a.type === "exercise") setExercise(a);
  };

  const reset = () => {
    window.speechSynthesis?.cancel();
    answerMode.current = false;
    setState("待机"); say("已回到待机");
  };

  const firstExercise = () =>
    lesson.steps.map((s) => assets.find((a) => a.id === s.asset_id)).find((a) => a?.type === "exercise") ?? assets.find((a) => a.type === "exercise");

  const judge = (text: string, ex: AssetFull) => {
    if (!choiceRubric) return say("本课程缺少选择题评判标准，请到评判标准页补上");
    setAnswer(text); setState("评判");
    const r = judgeChoices(text, ex.questions, concepts, choiceRubric);
    setTimeout(() => {
      setResult(r); setState("反馈");
      say(`${r.comment}，得分 ${r.score}。`);
      answerMode.current = false;
      record("choice", ex.title, text, r.score, r.comment);
    }, 600);
  };

  const handle = (text: string, who: "教师" | "学生" = answerMode.current ? "学生" : "教师") => {
    if (!text.trim()) return;
    log(who, text);
    if (who === "学生") {
      const ex = exercise ?? firstExercise();
      if (!ex) return say("本课还没有练习题");
      return judge(text, ex);
    }
    setState("执行");
    const m = matchIntent(text, course.vocabulary, assets);
    setTimeout(() => {
      switch (m.intent) {
        case "WAKE": setState("听指令"); return say(ASSISTANT_REPLY);
        case "STOP": return reset();
        case "START_ANSWER": {
          const ex = shown?.type === "exercise" ? shown : exercise ?? firstExercise();
          if (!ex) { setState("待机"); return say("本课还没有练习题"); }
          if (shown?.id !== ex.id) show(ex);
          answerMode.current = true; setState("听作答"); setResult(null);
          return say("请同学作答，例如：第一题选 A");
        }
        case "JUDGE":
          if (answer && exercise) judge(answer, exercise); else say("还没有收到学生作答");
          return;
        case "UNKNOWN":
          setState("待机"); return say("没听懂，请换种说法");
        default:
          if (m.asset) { show(m.asset); if (!isMissing(m.asset)) say(`已打开：${m.asset.title}`); }
          else { setState("待机"); say("本课程里没有找到对应的课件"); }
      }
    }, 400);
  };

  const toggleMic = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { say("当前浏览器不支持语音识别，请用文字输入（推荐使用 Chrome）"); return; }
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR(); rec.lang = "zh-CN"; rec.interimResults = false;
    rec.onresult = (e: any) => handle(e.results[0][0].transcript);
    rec.onerror = () => say("没有听清，请再说一次");
    rec.onend = () => setListening(false);
    rec.start(); recRef.current = rec; setListening(true);
    if (!answerMode.current) setState("听指令");
  };

  const activeIdx = lesson.steps.findIndex((s) => s.asset_id === shown?.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4">
        <div>
          <Link to="/courses/$courseId" params={{ courseId }} className="label-caps hover:text-foreground">{course.name} · {unit.name}</Link>
          <h1 className="mt-1 font-display text-3xl font-bold">{lesson.name}</h1>
        </div>
        <ol className="flex flex-wrap items-center gap-1">
          {lesson.steps.map((s, i) => {
            const a = assets.find((x) => x.id === s.asset_id);
            return (
              <li key={s.id} className="flex items-center gap-1">
                <button disabled={!a} onClick={() => { if (a) { log("教师", `点选：${s.label}`); show(a); } }}
                  className={`flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm transition hover:bg-secondary disabled:opacity-40 ${activeIdx === i ? "text-primary" : activeIdx > i ? "text-foreground" : "text-muted-foreground"}`}>
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] ${activeIdx === i ? "border-primary bg-primary text-primary-foreground" : activeIdx > i ? "border-foreground" : ""}`}>{i + 1}</span>
                  {s.label}
                </button>
                {i < lesson.steps.length - 1 && <span className="h-px w-4 bg-border" />}
              </li>
            );
          })}
          {lesson.steps.length === 0 && <li className="text-sm text-muted-foreground">本课还没有教学步骤，<Link to="/courses/$courseId" params={{ courseId }} className="underline">去添加</Link></li>}
        </ol>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <section className="panel relative min-h-[620px] overflow-hidden">
          <div className="flex items-center justify-between border-b px-7 py-3 text-xs text-muted-foreground">
            <span>{shown ? `${typeLabel[shown.type as AssetType]} · ${shown.code}` : "课堂展示区"}</span>
            <span>{lesson.name}</span>
          </div>
          <div className="p-8">
            {!shown ? (
              <div className="flex min-h-[480px] flex-col items-center justify-center text-center">
                <div className="seal mb-6">助教</div>
                <p className="font-display text-3xl font-bold">等待老师的指令</p>
                <p className="mt-3 max-w-sm text-sm text-muted-foreground">先说“你好，助教”，再说出要展示的内容；也可以点上方的教学步骤。</p>
              </div>
            ) : (
              <>
                <h2 className="mb-6 font-display text-3xl font-bold">{shown.title}</h2>
                {shown.type === "exercise" ? (
                  <ExerciseView ex={shown} result={result} state={state} answer={answer} />
                ) : shown.type === "experiment" ? (
                  <OrderLab key={shown.id} asset={shown} rubric={orderRubric} onJudged={(r, st) => {
                    setState("反馈"); log("助教", `实验评判 ${r.score} 分：${r.comment}`); setBubble(r.comment);
                    record("order", shown.title, st.join(" → "), r.score, r.comment);
                  }} />
                ) : shown.storage_path ? (
                  <MediaView asset={shown} />
                ) : shown.content === "builtin:clearance-flow" ? (
                  <ClearanceFlow />
                ) : (
                  <p className="max-w-3xl whitespace-pre-wrap font-display text-2xl leading-[1.9]">{shown.content || "（这个课件还没有内容）"}</p>
                )}
              </>
            )}
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          <div className="panel p-5">
            <div className="flex items-center justify-between">
              <span className="label-caps">系统状态</span>
              <span className="font-display text-lg text-primary">{state}</span>
            </div>
            <div className="mt-3 flex gap-1">
              {STATES.map((s) => <div key={s} title={s} className={`h-1.5 flex-1 rounded-full transition ${state === s ? "bg-primary" : "bg-muted"}`} />)}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">{STATES.map((s) => <span key={s}>{s}</span>)}</div>

            <div className="mt-5 flex items-center gap-4">
              <button onClick={toggleMic} aria-label="点击说话"
                className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-2 border-primary text-xs font-medium transition ${listening ? "pulse-ring bg-primary text-primary-foreground" : "text-primary hover:bg-secondary"}`}>
                <span className="text-2xl">🎙</span>{listening ? "聆听中" : "说话"}
              </button>
              <div className="flex-1 rounded-md border bg-secondary px-3 py-2.5 text-sm">
                <span className="label-caps block">助教</span>
                <span className="font-display">{bubble}</span>
              </div>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handle(input); setInput(""); }} className="mt-4 flex gap-2">
              <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="指令输入"
                placeholder={state === "听作答" ? "输入学生答案，如：1A 2B 3C" : "输入指令，如：展示动画"}
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
              <button className="rounded-md bg-foreground px-3 text-sm text-background">发送</button>
            </form>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["你好，助教", "请同学回答", "评判一下", "停一下"].map((q) => (
                <button key={q} onClick={() => handle(q, "教师")} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:border-foreground hover:text-foreground">{q}</button>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={tts} onChange={(e) => setTts(e.target.checked)} className="accent-primary" />朗读评语
              </label>
              <button onClick={reset} className="rounded-md border px-3 py-1.5 text-sm hover:bg-secondary">回到待机</button>
            </div>
          </div>

          <div className="panel min-h-0 flex-1 p-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="label-caps">课堂记录</span>
              <Link to="/sessions" className="text-xs text-muted-foreground hover:text-foreground">历次成绩 →</Link>
            </div>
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

function ExerciseView({ ex, result, state, answer }: { ex: AssetFull; result: ChoiceResult | null; state: St; answer: string }) {
  if (ex.questions.length === 0) return <p className="text-muted-foreground">这套练习题还没有题目。</p>;
  return (
    <div className="space-y-6">
      {ex.questions.map((q, n) => {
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
                const letter = o.trim()[0]?.toUpperCase();
                const isAns = it && letter === q.answer;
                const isWrongPick = it && !it.ok && letter === it.pick;
                return <div key={o} className={`rounded-md border px-3 py-2 text-sm ${isAns ? "border-success bg-success/10" : isWrongPick ? "border-destructive bg-destructive/10 line-through" : ""}`}>{o}</div>;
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
            <div className="text-xs text-muted-foreground">学生答案：“{answer}”</div>
          </div>
        </div>
      )}
    </div>
  );
}
