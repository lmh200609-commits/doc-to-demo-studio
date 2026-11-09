import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Stage, type LabResult } from "@/components/classroom";
import { courseQuery, type AssetFull } from "@/lib/courses";
import {
  isMissing, judgeChoices, judgeOrder, matchIntent, parseOrder, preflight, remedies, routeInput, suggest,
  typeLabel, type AssetType, type ChoiceResult, type ClassState,
} from "@/lib/engine";
import { setTTS, speak } from "@/lib/speech";
import { useServerFn } from "@tanstack/react-start";
import { gradeOpen, understandCommand } from "@/lib/assistant.functions";
import { ASSISTANT_REPLY } from "@/lib/defaults";
import { useVoice, useVoiceAgent } from "@/components/voice-bot";

export const Route = createFileRoute("/_authenticated/teach/$courseId/$lessonId")({
  head: () => ({
    meta: [
      { title: "上课 · 小助教智能课堂" },
      { name: "description", content: "对助教说出指令，调出课件与练习题，并自动评判学生作答。" },
      { property: "og:title", content: "上课 · 小助教智能课堂" },
      { property: "og:description", content: "语音调用课件，自动评判学生作答。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(courseQuery(params.courseId)),
  component: Console,
  errorComponent: ({ error }) => <p className="text-destructive">{(error as Error).message}</p>,
});

type Who = "教师" | "学生" | "助教" | "系统";
type Log = { t: string; who: Who; text: string };
const AWAKE_MS = 30_000;
const STATES: ClassState[] = ["待机", "听指令", "展示中", "待确认", "听作答", "评判"];

export type BroadcastState = { t: "state"; shownId: string | null; nonce: number; result: ChoiceResult | null; answer: string; listening: boolean; lab: LabResult | null };

function Console() {
  const { courseId, lessonId } = Route.useParams();
  const { data: course } = useSuspenseQuery(courseQuery(courseId));
  const qc = useQueryClient();
  const navigate = useNavigate();
  const understand = useServerFn(understandCommand);
  const gradeOpenFn = useServerFn(gradeOpen);
  const unit = course.units.find((u) => u.lessons.some((l) => l.id === lessonId));
  const lesson = unit?.lessons.find((l) => l.id === lessonId);
  const assets = course.assets;
  const flow = useMemo(
    () => (lesson?.steps ?? []).map((s) => assets.find((a) => a.id === s.asset_id)).filter((a): a is AssetFull => !!a),
    [lesson, assets],
  );
  const choiceRubric = course.rubrics.find((r) => r.applies_to === "choice");
  const orderRubric = course.rubrics.find((r) => r.applies_to === "experiment-order");
  const concepts = assets.filter((a) => a.type === "concept");
  const issues = useMemo(
    () => preflight(flow, assets, course.rubrics, (lesson?.steps ?? []).filter((s) => !s.asset_id).length),
    [flow, assets, course.rubrics, lesson],
  );

  const [started, setStarted] = useState(false);
  const [state, setState] = useState<ClassState>("待机");
  const [shown, setShown] = useState<AssetFull | null>(null);
  const [nonce, setNonce] = useState(0);
  const [pending, setPending] = useState<AssetFull | null>(null);
  const [candidates, setCandidates] = useState<AssetFull[]>([]);
  const [result, setResult] = useState<ChoiceResult | null>(null);
  const [lab, setLab] = useState<LabResult | null>(null);
  const [answer, setAnswer] = useState("");
  const [logs, setLogs] = useState<Log[]>([]);
  const [input, setInput] = useState("");
  const [labInput, setLabInput] = useState("");
  const [listening, setListening] = useState(false);
  const [bubble, setBubble] = useState("说“你好，助教”唤醒我");
  const [tts, setTts] = useState(false);
  const [mic, setMic] = useState<"unknown" | "ok" | "none">("unknown");
  const awakeUntil = useRef(0);
  const recRef = useRef<any>(null);
  const sessionId = useRef<Promise<string | null> | null>(null);
  const chan = useRef<BroadcastChannel | null>(null);
  const handleRef = useRef<(t: string, voice: boolean) => void>(() => {});
  const beginRef = useRef<() => Promise<void>>(async () => {});
  const endRef = useRef<(skip?: boolean) => Promise<void>>(async () => {});
  const labRef = useRef<(s: string[], ok?: boolean) => void>(() => {});

  useEffect(() => setTTS(tts), [tts]);
  useEffect(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setMic(SR ? "ok" : "none");
    return () => recRef.current?.stop();
  }, []);

  // ===== 课堂记录 =====
  const ensureSession = () => {
    if (!sessionId.current && lesson)
      sessionId.current = (async () => {
        const { data } = await supabase.from("class_sessions").insert({ lesson_id: lesson.id, lesson_name: lesson.name, course_name: course.name }).select("id").single();
        return data?.id ?? null;
      })();
    return sessionId.current!;
  };
  // 按发生顺序依次写入，保证课后记录的先后顺序正确
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const persist = (who: Who, kind: string, text: string) => {
    const at = new Date().toISOString();
    queue.current = queue.current.then(async () => {
      const sid = await ensureSession();
      if (sid) await supabase.from("session_events").insert({ session_id: sid, who, kind, text, created_at: at });
    });
    return queue.current;
  };
  const log = (who: Who, text: string, kind = "info") => {
    setLogs((l) => [{ t: new Date().toLocaleTimeString("zh-CN", { hour12: false }), who, text }, ...l].slice(0, 120));
    if (started) persist(who, kind, text);
  };
  const voice = useVoice();
  const heard = useRef<string[] | null>(null); // 语音通话调用时收集屏幕上的回应，交给助教说出来
  const say = (text: string) => {
    setBubble(text); log("助教", text, "reply");
    if (heard.current) heard.current.push(text);
    else if (voice.live) voice.announce(text); // 异步结果（如 AI 评判）由通话里的助教直接播报
    else speak(text);
  };
  const recordAnswer = async (kind: "choice" | "order", asset_title: string, student_text: string, score: number, comment: string) => {
    const sid = await ensureSession();
    if (sid) await supabase.from("answers").insert({ session_id: sid, kind, asset_title, student_text, score, comment });
  };

  // ===== 投影窗口同步 =====
  useEffect(() => {
    const c = new BroadcastChannel(`classroom-${lessonId}`);
    chan.current = c;
    c.onmessage = (e) => {
      if (e.data?.t === "hello") setNonce((n) => n + 0.0001); // 触发重新广播
      if (e.data?.t === "lab" && Array.isArray(e.data.student)) labRef.current(e.data.student, e.data.ok);
    };
    const onMsg = (e: MessageEvent) => { if (e.data?.type === "lab-result" && Array.isArray(e.data.student)) labRef.current(e.data.student, e.data.ok); };
    window.addEventListener("message", onMsg);
    return () => { c.close(); window.removeEventListener("message", onMsg); };
  }, [lessonId]);
  useEffect(() => {
    const msg: BroadcastState = { t: "state", shownId: shown?.id ?? null, nonce: Math.floor(nonce), result, answer, listening: state === "听作答", lab };
    chan.current?.postMessage(msg);
  }, [shown, nonce, result, answer, state, lab]);

  // ===== 动作 =====
  const show = (a: AssetFull, confirmed = false) => {
    setCandidates([]);
    if (isMissing(a)) { setState("待机"); say(`「${a.title}」还没有上传文件，请到备课页补上`); return; }
    if (a.require_confirm && !confirmed) {
      setPending(a); setState("待确认");
      say(`要打开「${a.title}」吗？说“确定”或按回车`);
      return;
    }
    setPending(null);
    setShown(a); setNonce((n) => Math.floor(n) + 1); setResult(null); setLab(null); setAnswer("");
    setState("展示中");
    log("系统", `展示：${a.title}`, "action");
    say(a.type === "exercise" ? `已调出${a.title}，说“请同学回答”开始作答` : `好的，${a.title}`);
  };

  const stop = () => {
    window.speechSynthesis?.cancel();
    document.querySelectorAll("video,audio").forEach((m) => (m as HTMLMediaElement).pause());
    setPending(null); setCandidates([]); awakeUntil.current = 0;
    setState("待机"); say("好的，已停下");
  };

  const step = (d: number) => {
    const i = shown ? flow.indexOf(shown) : -1;
    const next = flow[Math.max(0, Math.min(flow.length - 1, i + d))];
    if (!next || (shown && next.id === shown.id)) return say(d > 0 ? "已经是最后一个环节" : "已经是第一个环节");
    show(next);
  };

  const currentExercise = () => (shown?.type === "exercise" ? shown : flow.find((a) => a.type === "exercise"));

  const judge = (text: string, ex: AssetFull) => {
    if (!choiceRubric) return say("缺少选择题评分标准，请在课程设置里恢复默认");
    setAnswer(text); setState("评判");
    // 简答题（没有选项）交给助教按参考答案评判
    if (ex.questions.length && ex.questions.every((q) => q.options.length === 0)) {
      say("助教正在评判…");
      gradeOpenFn({ data: { questions: ex.questions.map((q) => ({ text: q.text, reference: q.answer, concept_code: q.concept_code })), answer: text, pass: choiceRubric.pass_threshold, concepts: concepts.map((c) => ({ code: c.code, content: c.content })) } })
        .then((g) => {
          const items = ex.questions.map((q, i) => { const s = g.items[i]!.score; return { q, pick: null, ok: s >= choiceRubric.pass_threshold, score: s, feedback: g.items[i]!.feedback }; });
          const score = Math.round(items.reduce((s, x) => s + x.score, 0) / items.length);
          const weakConcepts = [...new Set(items.filter((x) => !x.ok && x.q.concept_code).map((x) => x.q.concept_code!))];
          const r: ChoiceResult = { items, score, pass: score >= choiceRubric.pass_threshold, dimensions: [], weakConcepts, comment: g.comment || `平均 ${score} 分` };
          setResult(r); setState("展示中");
          say(`${r.comment}，得分 ${r.score}。`);
          log("系统", `评判「${ex.title}」：${r.score} 分（${r.comment}）`, "judge");
          recordAnswer("choice", ex.title, text, r.score, r.comment);
        })
        .catch((e) => { setState("展示中"); say("助教评判失败：" + (e as Error).message); });
      return;
    }
    const r = judgeChoices(text, ex.questions, concepts, choiceRubric);
    setResult(r); setState("展示中");
    say(`${r.comment}，得分 ${r.score}。`);
    log("系统", `评判「${ex.title}」：${r.score} 分（${r.comment}）`, "judge");
    recordAnswer("choice", ex.title, text, r.score, r.comment);
  };

  const judgeLab = (student: string[], pageOk?: boolean) => {
    const a = shown;
    if (!a || a.type !== "experiment") return;
    if (!orderRubric) return say("缺少实验评分标准，请在课程设置里恢复默认");
    const correct = parseOrder(a.content);
    // 实验网页自己判了对错、但备课时没填正确顺序时，以网页回传的结果为准
    const r = correct.length < 2 && typeof pageOk === "boolean"
      ? { ok: pageOk, score: pageOk ? orderRubric.score_correct : orderRubric.score_wrong, comment: pageOk ? `操作正确！顺序：${student.join(" → ")}` : `顺序有误。你的顺序：${student.join(" → ")}` }
      : judgeOrder(student, correct, orderRubric);
    setLab({ score: r.score, comment: r.comment, ok: r.ok });
    say(r.comment);
    log("系统", `实验评判「${a.title}」：${r.score} 分`, "judge");
    recordAnswer("order", a.title, student.join(" → "), r.score, r.comment);
  };
  labRef.current = judgeLab;

  const handle = (text: string, viaVoice: boolean) => {
    if (!text.trim()) return;
    const m = matchIntent(text, course.vocabulary, assets, { lessonAssets: flow, current: shown });
    const awake = Date.now() < awakeUntil.current;
    const effective: ClassState = state === "听作答" || state === "待确认" ? state : awake ? "听指令" : "待机";
    const route = routeInput(effective, m, viaVoice);
    if (route === "ignore") { log("教师", `（未唤醒，忽略）${text}`); setBubble("先说“你好，助教”唤醒我"); return; }
    if (route === "answer") {
      log("学生", text, "answer");
      const ex = currentExercise();
      if (!ex) return say("本课还没有练习题");
      setAnswer(text);
      return say("收到。说“作答结束”或“评判一下”出结果");
    }
    log("教师", text, "command");
    if (m.woke || viaVoice) awakeUntil.current = Date.now() + AWAKE_MS;
    if (state === "待确认" && pending) {
      if (m.intent === "CONFIRM") return show(pending, true);
      setPending(null);
    }
    switch (m.intent) {
      case "WAKE": setState("听指令"); return say(ASSISTANT_REPLY);
      case "STOP": return stop();
      case "CONFIRM": return say("现在没有需要确认的操作");
      case "NEXT": return step(1);
      case "PREV": return step(-1);
      case "REPEAT": return shown ? show(shown, true) : say("还没有展示任何内容");
      case "START_ANSWER": {
        const ex = currentExercise();
        if (!ex) return say("本课还没有练习题");
        if (shown?.id !== ex.id) show(ex, true);
        setResult(null); setAnswer(""); setState("听作答");
        return say("请同学作答，例如：第一题选 A");
      }
      case "JUDGE": {
        const ex = currentExercise();
        if (!ex || !answer) { setState(shown ? "展示中" : "待机"); return say("还没有收到同学的回答"); }
        return judge(answer, ex);
      }
      case "UNKNOWN": {
        const c = suggest(text, assets);
        setCandidates(c);
        setBubble("让我想一想…");
        // 关键词没命中时交给助教理解；失败就保留候选列表，课堂不中断
        understand({ data: { text, assets: assets.map((a) => ({ code: a.code, title: a.title, type: a.type })), current: shown?.code ?? null } })
          .then((r) => {
            const a = r.code ? assets.find((x) => x.code === r.code) : undefined;
            if (r.intent === "PLAY_ASSET" && a) { setCandidates([]); log("系统", `助教理解为：打开「${a.title}」`); return show(a); }
            const map: Record<string, string> = { NEXT: "下一个", PREV: "上一个", REPEAT: "再放一遍", STOP: "停一下", START_ANSWER: "开始作答", JUDGE: "作答结束" };
            if (map[r.intent]) { setCandidates([]); return handleRef.current(map[r.intent]!, false); }
            say(c.length ? "没有完全听懂，您是要打开下面哪一个？" : r.reply || "没听懂，请换种说法");
          })
          .catch(() => say(c.length ? "没有完全听懂，您是要打开下面哪一个？" : "没听懂，请换种说法"));
        return;
      }
      default:
        if (m.asset) return show(m.asset);
        return say("本课程里没有找到对应的内容");
    }
  };
  handleRef.current = handle;

  // ===== 语音通话：助教直接操作课堂 =====
  const collect = async (fn: () => unknown) => {
    heard.current = [];
    try {
      await fn();
      // 关键词没命中时会交给 AI 理解，最多等几秒拿到结果
      for (let i = 0; i < 40 && !heard.current.length; i++) await new Promise((r) => setTimeout(r, 200));
      await new Promise((r) => setTimeout(r, 200));
      return heard.current.join("；") || "已执行";
    }
    finally { heard.current = null; }
  };
  useVoiceAgent({
    screen: () => JSON.stringify({
      page: "上课", lesson: lesson?.name, started, state,
      showing: shown ? { code: shown.code, title: shown.title, type: shown.type } : null,
      flow: flow.map((a, i) => `${i + 1}. ${a.title}（${a.type}，口令：${a.triggers.join("/")}）`),
      waiting_confirm: pending?.title ?? null,
      collected_answer: answer || null,
      last_result: result ? { score: result.score, pass: result.pass, comment: result.comment, wrong_items: result.items.filter((x) => !x.ok).map((x) => x.q.text), weak_concepts: result.weakConcepts.map((c) => concepts.find((x) => x.code === c)?.title ?? c) } : null,
      remedies: result ? remedies(result.weakConcepts, assets).map((a) => a.title) : [],
      lab: lab ?? null,
      preflight_issues: issues.length,
    }),
    tools: {
      start_class: async () => { if (started) return "已经在上课了"; await beginRef.current(); return `开始上课：${lesson?.name}。可以说“打开第一个环节”`; },
      class_command: (a) => {
        const c = String(a["command"] ?? "").trim();
        if (!started) return JSON.stringify({ ok: false, error: "还没开始上课，先调用 start_class" });
        if (/下课/.test(c)) { void endRef.current(true); return "已下课，正在打开本节课的课堂记录"; }
        if (/投影|大屏|第二屏/.test(c)) { openProjector(); return "已尝试打开投影窗口；如被浏览器拦截，请老师点一下“打开投影”按钮"; }
        awakeUntil.current = Date.now() + AWAKE_MS;
        return collect(() => handleRef.current(c, false));
      },
      remediate: (a) => {
        if (!started) return JSON.stringify({ ok: false, error: "还没开始上课" });
        if (!result) return JSON.stringify({ ok: false, error: "还没有评判结果，先组织作答并评判" });
        const list = remedies(result.weakConcepts, assets);
        const wrong = result.items.filter((x) => !x.ok);
        const want = String(a["which"] ?? "").trim();
        const pick = (want && list.find((x) => x.title.includes(want) || want.includes(x.title))) || list[0];
        if (pick) {
          log("教师", `补救：${pick.title}`); show(pick, true);
          return JSON.stringify({ ok: true, showing: pick.title, weak: result.weakConcepts.map((c) => concepts.find((x) => x.code === c)?.title ?? c), others: list.filter((x) => x !== pick).map((x) => x.title), hint: "用一两句话点出同学错在哪，再引导看大屏" });
        }
        // 没配补救课件：把错题对应的概念讲解直接打到大屏
        const c = concepts.find((x) => result.weakConcepts.includes(x.code));
        if (c) { log("教师", `补救：${c.title}`); show(c, true); return JSON.stringify({ ok: true, showing: c.title, note: "没有配置补救课件，已打开对应概念" }); }
        return JSON.stringify({ ok: true, showing: null, wrong_questions: wrong.map((x) => ({ question: x.q.text, answer: x.q.answer })), note: "没有关联课件，请你口头讲解这些错题的正确答案和理由" });
      },
      student_answer: (a) => {
        const t = String(a["text"] ?? "").trim();
        if (state !== "听作答") { setState("听作答"); setResult(null); }
        setAnswer(t); log("学生", t, "answer");
        return `已记下作答：${t}。老师说“评判一下”出结果`;
      },
    },
  });

  const toggleMic = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { say("当前浏览器不支持语音识别，请用打字输入（推荐使用 Chrome）"); return; }
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR(); rec.lang = "zh-CN"; rec.interimResults = false; rec.continuous = true;
    rec.onresult = (e: any) => { const r = e.results[e.results.length - 1]; if (r?.isFinal) handleRef.current(r[0].transcript, true); };
    rec.onerror = (e: any) => { if (e.error === "not-allowed") { setMic("none"); say("没有麦克风权限，请在浏览器地址栏允许麦克风"); } };
    rec.onend = () => setListening(false);
    rec.start(); recRef.current = rec; setListening(true);
  };

  // ===== 快捷键兜底（FR-C5） =====
  useEffect(() => {
    if (!started) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") { e.preventDefault(); handleRef.current("停一下", false); }
      else if (e.key === "ArrowRight") handleRef.current("下一个", false);
      else if (e.key === "ArrowLeft") handleRef.current("上一个", false);
      else if (e.key === "Enter") handleRef.current("确定", false);
      else if (e.key === " ") {
        e.preventDefault();
        document.querySelectorAll("video,audio").forEach((m) => { const v = m as HTMLMediaElement; v.paused ? v.play() : v.pause(); });
      } else if (/^[1-9]$/.test(e.key)) { const a = flow[Number(e.key) - 1]; if (a) { log("教师", `按键 ${e.key}`); show(a); } }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!lesson || !unit) return <p className="text-destructive">没有找到这节课。<Link to="/courses" className="underline">返回我的课程</Link></p>;

  const begin = async () => {
    setStarted(true);
    await ensureSession();
    persist("系统", "start", `开始上课：${lesson.name}`);
    setLogs([{ t: new Date().toLocaleTimeString("zh-CN", { hour12: false }), who: "系统", text: "开始上课" }]);
  };
  const end = async (skipAsk = false) => {
    if (!skipAsk && !confirm("确定下课吗？本节课的记录会保存下来。")) return;
    recRef.current?.stop();
    const sid = await ensureSession();
    if (sid) {
      await persist("系统", "end", "下课");
      await supabase.from("class_sessions").update({ ended_at: new Date().toISOString() }).eq("id", sid);
    }
    await qc.invalidateQueries({ queryKey: ["sessions"] });
    navigate({ to: "/sessions", search: sid ? { id: sid } : {} });
  };
  beginRef.current = begin; endRef.current = end;
  const openProjector = () => window.open(`/projector/${courseId}/${lessonId}`, `projector-${lessonId}`, "popup,width=1280,height=800");

  if (!started)
    return <Preflight lessonName={lesson.name} courseId={courseId} issues={issues} mic={mic} onStart={begin} />;

  const activeIdx = shown ? flow.indexOf(shown) : -1;
  const weak = result ? remedies(result.weakConcepts, assets) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 border-b pb-3">
        <div className="mr-auto">
          <div className="label-caps">{course.name} · {unit.name}</div>
          <h1 className="font-display text-2xl font-bold">{lesson.name}</h1>
        </div>
        <span className="rounded-full border border-primary px-3 py-1 text-sm text-primary">● {state}</span>
        <button onClick={openProjector} className="rounded-md border px-3 py-1.5 text-sm hover:bg-secondary">打开投影窗口</button>
        <button onClick={() => end()} className="rounded-md bg-foreground px-3 py-1.5 text-sm text-background">下课</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[220px_1fr_340px]">
        <nav className="panel h-fit p-3">
          <div className="label-caps mb-2 px-1">本节课流程</div>
          <ol className="space-y-1">
            {flow.map((a, i) => (
              <li key={a.id}>
                <button onClick={() => { log("教师", `点选：${a.title}`); show(a); }}
                  className={`flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm transition hover:bg-secondary ${activeIdx === i ? "bg-secondary text-primary" : ""}`}>
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${activeIdx === i ? "border-primary bg-primary text-primary-foreground" : ""}`}>{i + 1}</span>
                  <span>
                    <span className="block">{a.title}</span>
                    <span className="text-[11px] text-muted-foreground">{typeLabel[a.type as AssetType]}{a.triggers[0] && ` · “${a.triggers[0]}”`}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-3 border-t pt-2 px-1 text-[11px] leading-relaxed text-muted-foreground">快捷键：数字键跳环节 · ← → 上下一个 · 空格暂停 · Esc 停止 · 回车确认</p>
        </nav>

        <section className="panel min-h-[600px] overflow-hidden p-7">
          <Stage asset={shown} result={result} answer={answer} listening={state === "听作答"} lab={lab} nonce={nonce} onLabResult={judgeLab} />
        </section>

        <aside className="flex flex-col gap-4">
          <div className="panel p-5">
            <div className="flex gap-1">
              {STATES.map((s) => <div key={s} title={s} className={`h-1.5 flex-1 rounded-full ${state === s ? "bg-primary" : "bg-muted"}`} />)}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">{STATES.map((s) => <span key={s}>{s}</span>)}</div>

            <div className="mt-4 flex items-center gap-4">
              <button onClick={toggleMic} aria-label={listening ? "停止收音" : "开始收音"}
                className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-2 border-primary text-xs font-medium transition ${listening ? "pulse-ring bg-primary text-primary-foreground" : "text-primary hover:bg-secondary"}`}>
                <span className="text-2xl">🎙</span>{listening ? "收音中" : "开始收音"}
              </button>
              <div className="flex-1 rounded-md border bg-secondary px-3 py-2.5 text-sm">
                <span className="label-caps block">助教</span>
                <span className="font-display">{bubble}</span>
              </div>
            </div>

            {pending && (
              <div className="mt-4 flex items-center gap-2 rounded-md border border-primary p-3 text-sm">
                <span className="flex-1">打开「{pending.title}」？</span>
                <button onClick={() => handle("确定", false)} className="rounded-md bg-primary px-3 py-1 text-primary-foreground">确定</button>
                <button onClick={() => { setPending(null); setState("待机"); }} className="rounded-md border px-3 py-1">取消</button>
              </div>
            )}
            {candidates.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {candidates.map((c) => <button key={c.id} onClick={() => show(c)} className="rounded-md border px-3 py-1.5 text-sm hover:border-primary">{c.title}</button>)}
              </div>
            )}

            <form onSubmit={(e) => { e.preventDefault(); handle(input, false); setInput(""); }} className="mt-4 flex gap-2">
              <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="打字输入"
                placeholder={state === "听作答" ? "输入同学的回答，如：1A 2B 3C" : "也可以打字，如：展示动画"}
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
              <button className="rounded-md bg-foreground px-3 text-sm text-background">发送</button>
            </form>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(state === "听作答" ? ["作答结束", "停一下"] : ["请同学回答", "下一个", "再放一遍", "停一下"]).map((q) => (
                <button key={q} onClick={() => handle(q, false)} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:border-foreground hover:text-foreground">{q}</button>
              ))}
            </div>
            {shown?.type === "experiment" && (
              <form onSubmit={(e) => { e.preventDefault(); const s = parseOrder(labInput); if (s.length) { log("教师", `录入实验结果：${s.join(" → ")}`); judgeLab(s); setLabInput(""); } }} className="mt-4 border-t pt-3">
                <span className="label-caps">录入同学的操作结果</span>
                <div className="mt-1 flex gap-2">
                  <input value={labInput} onChange={(e) => setLabInput(e.target.value)} placeholder="如：报关，查验，征税，放行" className="flex-1 rounded-md border bg-background px-3 py-1.5 text-sm" />
                  <button className="rounded-md border px-3 text-sm">评判</button>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">实验页面会自动回传结果；没回传时可以在这里录入。</p>
              </form>
            )}
            <label className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={tts} onChange={(e) => setTts(e.target.checked)} className="accent-primary" />朗读助教的回复（预留功能，效果视电脑而定）
            </label>
          </div>

          {weak.length > 0 && (
            <div className="panel border-accent p-5">
              <span className="label-caps">建议补救</span>
              <p className="mt-1 text-sm">同学在「{result!.weakConcepts.map((c) => concepts.find((x) => x.code === c)?.title ?? c).join("、")}」上出错，可以打开：</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {weak.map((a) => <button key={a.id} onClick={() => { log("教师", `补救：${a.title}`); show(a); }} className="rounded-md border px-3 py-1.5 text-sm hover:border-primary">{typeLabel[a.type as AssetType]} · {a.title}</button>)}
              </div>
            </div>
          )}

          <div className="panel min-h-0 flex-1 p-5">
            <span className="label-caps">本节课记录</span>
            <div className="mt-2 max-h-[280px] overflow-y-auto pr-1 text-xs">
              {logs.map((l, i) => (
                <div key={i} className="grid grid-cols-[36px_1fr] gap-2 border-b border-dashed py-2">
                  <span className={l.who === "助教" ? "text-accent" : l.who === "学生" ? "text-success" : l.who === "系统" ? "text-muted-foreground" : "text-primary"}>{l.who}</span>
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

function Preflight({ lessonName, courseId, issues, mic, onStart }: {
  lessonName: string; courseId: string; issues: ReturnType<typeof preflight>; mic: "unknown" | "ok" | "none"; onStart: () => void;
}) {
  const errors = issues.filter((i) => i.level === "error");
  return (
    <div className="mx-auto max-w-2xl py-8">
      <div className="label-caps">课前自检</div>
      <h1 className="mt-1 font-display text-3xl font-bold">{lessonName}</h1>
      <ul className="panel mt-6 divide-y divide-dashed">
        <li className="flex gap-3 p-4 text-sm">
          <span className={mic === "ok" ? "text-success" : "text-accent"}>{mic === "ok" ? "✓" : "!"}</span>
          {mic === "ok" ? "这个浏览器可以用麦克风语音识别（第一次会询问麦克风权限）" : "这个浏览器不支持语音识别，可以用打字和快捷键上课；建议换 Chrome"}
        </li>
        {issues.length === 0 && <li className="flex gap-3 p-4 text-sm"><span className="text-success">✓</span>课件、题目、口令和评分标准都已就绪</li>}
        {issues.map((i, k) => (
          <li key={k} className="flex gap-3 p-4 text-sm">
            <span className={i.level === "error" ? "text-destructive" : "text-accent"}>{i.level === "error" ? "✗" : "!"}</span>{i.text}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex items-center gap-3">
        <button onClick={onStart} className="rounded-md bg-primary px-6 py-3 text-primary-foreground">{errors.length ? "仍然开始上课" : "开始上课"}</button>
        <Link to="/courses/$courseId" params={{ courseId }} className="rounded-md border px-4 py-3 text-sm hover:bg-secondary">回去备课</Link>
        {errors.length > 0 && <span className="text-sm text-destructive">有 {errors.length} 个问题，上课时相关环节会提示缺失</span>}
      </div>
    </div>
  );
}
