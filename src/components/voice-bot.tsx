import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { VoiceCall, VoiceTool } from "@/lib/voice-call";

/** 每个页面向助教登记：屏幕上现在有什么、能做哪些事 */
export type PageAgent = {
  screen: () => string;
  tools: Partial<Record<string, (args: Record<string, unknown>) => Promise<string> | string>>;
};

const TOOLS: VoiceTool[] = [
  { name: "see_screen", description: "查看老师当前所在页面和屏幕上的内容。不确定在哪、或要找课次/环节/题目时先调用。", parameters: { type: "object", properties: {} } },
  { name: "go_to", description: "打开某个页面：我的课程、课堂记录、某门课程的备课页、或某节课的上课页。", parameters: { type: "object", properties: { target: { type: "string", description: "例如：我的课程 / 课堂记录 / 跨境电商 备课 / 进口清关 上课" }, mode: { type: "string", enum: ["备课", "上课", "列表"] } }, required: ["target"] } },
  { name: "edit_course", description: "备课时修改当前课程名称或简介、加/删/调整环节、改课件内容和口令、改题目答案、改评分标准、加通用口令、按讲义排课。把老师的完整要求原话传入。工具会列出改动等老师确认。", parameters: { type: "object", properties: { instruction: { type: "string", description: "老师的完整修改要求" } }, required: ["instruction"] } },
  { name: "confirm_changes", description: "老师同意（说好、可以、确定）后执行刚才列出的改动。", parameters: { type: "object", properties: {} } },
  { name: "cancel_changes", description: "老师不同意时放弃刚才列出的改动。", parameters: { type: "object", properties: {} } },
  { name: "undo_last", description: "撤销上一次对课程的修改。", parameters: { type: "object", properties: {} } },
  { name: "start_class", description: "在上课页的课前自检后正式开始上课。", parameters: { type: "object", properties: {} } },
  { name: "class_command", description: "上课时控制大屏：打开某个课件/环节、下一个、上一个、再放一遍、停一下、确定、请同学作答、作答结束并评判、打开投影、下课。用简短中文指令。", parameters: { type: "object", properties: { command: { type: "string", description: "例如：打开清关流程动画 / 下一个 / 请同学回答 / 评判一下 / 下课" } }, required: ["command"] } },
  { name: "remediate", description: "评判后针对同学答错的知识点做补救：自动把对应的补救课件或概念讲解打到大屏，并返回薄弱点。老师说“讲讲薄弱点/错的地方再讲一下/放补救视频”时调用。", parameters: { type: "object", properties: { which: { type: "string", description: "老师点名的补救课件，可省略" } } } },
  { name: "list_courses", description: "在“我的课程”页，列出老师所有课程、课次和课件数量，用于概括课程库。", parameters: { type: "object", properties: {} } },
  { name: "create_course", description: "在“我的课程”页新建一门课程（自带第一单元第1课、默认口令和评分），建好后打开它的备课页。", parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  { name: "duplicate_course", description: "在“我的课程”页复制一门已有课程。", parameters: { type: "object", properties: { name: { type: "string", description: "要复制的课程名" } }, required: ["name"] } },
  { name: "review_session", description: "在“课堂记录”页，对当前这节课做 AI 学情复盘：总体评价、薄弱点、下节课建议。", parameters: { type: "object", properties: {} } },
  { name: "student_answer", description: "上课作答阶段，把学生口头说出的答案记下来（例如“第一题选A，第二题选C”）。", parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } },
];

const INSTRUCTIONS = `你是“小助教”，一位中国职业院校课堂里的语音助教，像打电话一样和老师自然交流，语气亲切干脆，每次回答一两句话，不要念长列表。
你能真正操作这个智能课堂平台：备课（编排课程、写口令、出题、改评分）和上课（播放课件、组织作答、自动评判）。
规则：
1. 涉及屏幕上的内容，先调用 see_screen 看清楚，不要编造课程内容。
2. 改课程一律调用 edit_course，并把工具返回的改动用口语简要复述，问老师“要这样改吗”；老师同意再调用 confirm_changes，不同意调用 cancel_changes。绝不说“已经改好”除非 confirm_changes 返回成功。
3. 上课时老师给大屏下指令就调用 class_command；学生作答时调用 student_answer 记录，老师说“评判/作答结束”再用 class_command 评判，并把分数和评语说给全班听。
4. 上课时老师在对学生讲课、不是对你说话时，保持安静，不要插话。
5. 评判后有同学出错，主动问老师“要不要针对薄弱点补救一下？”，老师同意就调用 remediate。
6. 老师给讲义或大纲要排课，把全文原样传给 edit_course。新建/复制课程用 create_course / duplicate_course（先 go_to 我的课程）；课后复盘用 review_session（先 go_to 课堂记录）。
7. 工具返回失败时，如实告诉老师原因和下一步。`;

/** 工具结果给老师看的一行摘要 */
function brief(r: string): string {
  try {
    const o = JSON.parse(r) as Record<string, unknown>;
    if (Array.isArray(o["changes"])) return "待确认：" + (o["changes"] as string[]).join("；");
    if (typeof o["applied"] === "number") return `已写入 ${o["applied"]} 处修改`;
    if (o["error"]) return "没办成：" + String(o["error"]);
    return "已查看";
  } catch { return r.length > 80 ? r.slice(0, 80) + "…" : r; }
}

type Line = { who: "老师" | "助教" | "系统"; text: string };
type Ctx = { live: boolean; register: (a: PageAgent | null) => void; announce: (text: string) => void };
const VoiceCtx = createContext<Ctx>({ live: false, register: () => {}, announce: () => {} });
export const useVoice = () => useContext(VoiceCtx);

/** 页面登记自己的能力；每次渲染更新，助教总能拿到最新状态 */
export function useVoiceAgent(agent: PageAgent) {
  const { register } = useVoice();
  const ref = useRef(agent);
  ref.current = agent;
  useEffect(() => {
    register({ screen: () => ref.current.screen(), tools: new Proxy({}, { get: (_, k: string) => ref.current.tools[k] }) });
    return () => register(null);
  }, [register]);
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname + (s.location.searchStr ?? "") });
  const pathRef = useRef(path); pathRef.current = path;
  const agent = useRef<PageAgent | null>(null);
  const call = useRef<VoiceCall | null>(null);
  const [status, setStatus] = useState<"idle" | "connecting" | "live">("idle");
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [hearing, setHearing] = useState("");
  const [busy, setBusy] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState(true);
  const push = (l: Line) => setLines((x) => [...x, l].slice(-30));

  const register = useCallback((a: PageAgent | null) => { agent.current = a; }, []);

  const goTo = async (args: Record<string, unknown>) => {
    const target = String(args["target"] ?? "");
    const mode = String(args["mode"] ?? "");
    if (/记录|复盘/.test(target)) { navigate({ to: "/sessions" }); return "已打开课堂记录"; }
    const { data } = await supabase.from("courses").select("id,name,units(name,position,lessons(id,name,position))").order("created_at");
    const courses = (data ?? []) as { id: string; name: string; units: { name: string; lessons: { id: string; name: string }[] }[] }[];
    const words = target.replace(/备课|上课|课程|页面|打开|的/g, " ").split(/\s+/).filter(Boolean);
    const hit = (s: string) => words.some((w) => s.includes(w) || w.includes(s));
    for (const c of courses) for (const u of c.units) for (const l of u.lessons) {
      if (words.length && hit(l.name)) {
        if (mode === "上课" || /上课/.test(target)) { navigate({ to: "/teach/$courseId/$lessonId", params: { courseId: c.id, lessonId: l.id } }); return `已打开「${l.name}」的上课页，正在做课前自检`; }
        navigate({ to: "/courses/$courseId", params: { courseId: c.id }, search: { lesson: l.id } }); return `已打开「${c.name}」的「${l.name}」备课`;
      }
    }
    const c = courses.find((x) => words.length && hit(x.name));
    if (c) { navigate({ to: "/courses/$courseId", params: { courseId: c.id }, search: {} }); return `已打开「${c.name}」备课页`; }
    navigate({ to: "/courses" });
    return `已打开我的课程。现有课程：${courses.map((x) => `${x.name}（${x.units.flatMap((u) => u.lessons.map((l) => l.name)).join("、")}）`).join("；") || "暂无"}`;
  };

  // 模型偶尔会把同一个动作连发两次（比如“下一个”），3 秒内相同调用只执行一次
  const lastCall = useRef<{ key: string; at: number; result: Promise<string> } | null>(null);
  const runTool = (name: string, args: Record<string, unknown>) => {
    const key = name + JSON.stringify(args);
    const prev = lastCall.current;
    if (name !== "see_screen" && prev && prev.key === key && Date.now() - prev.at < 3000) return prev.result;
    const result = execTool(name, args);
    lastCall.current = { key, at: Date.now(), result };
    return result;
  };
  const execTool = async (name: string, args: Record<string, unknown>) => {
    const label: Record<string, string> = { see_screen: "看屏幕", go_to: "打开页面", edit_course: "准备修改", confirm_changes: "写入修改", cancel_changes: "取消", undo_last: "撤销", start_class: "开始上课", class_command: "操作大屏", student_answer: "记录作答", remediate: "补救教学", list_courses: "查看课程库", create_course: "新建课程", duplicate_course: "复制课程", review_session: "课后复盘" };
    setBusy(label[name] ?? name);
    try {
      if (name === "see_screen") return JSON.stringify({ page: pathRef.current, screen: agent.current?.screen() ?? "首页或列表页，没有打开具体课程" });
      if (name === "go_to") { const r = await goTo(args); push({ who: "系统", text: r }); return r; }
      const fn = agent.current?.tools[name];
      if (!fn) return JSON.stringify({ ok: false, error: "当前页面做不了这件事，可以先用 go_to 打开对应页面", page: pathRef.current });
      const r = await fn(args);
      push({ who: "系统", text: brief(r) });
      return r;
    } finally { setBusy(""); }
  };
  const runRef = useRef(runTool); runRef.current = runTool;

  const start = async () => {
    if (call.current) return;
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) { toast.error("请先登录"); return; }
    if (!navigator.mediaDevices?.getUserMedia) { toast.error("当前浏览器不支持麦克风，请用新版 Chrome / Edge"); return; }
    setStatus("connecting"); setOpen(true);
    const { VoiceCall } = await import("@/lib/voice-call");
    let userBuf = "";
    const c = new VoiceCall({
      onStatus: (s, why) => {
        if (s === "live") setStatus("live");
        if (s === "closed" || s === "error") { if (why) toast.error(why); call.current = null; setStatus("idle"); setSpeaking(false); setLevel(0); }
      },
      onUserText: (t, final) => { userBuf = t; setHearing(final ? "" : t); if (final && t.trim()) push({ who: "老师", text: t }); },
      onBotText: (t, final) => { if (final && t.trim()) push({ who: "助教", text: t }); },
      onSpeaking: setSpeaking,
      onLevel: (v) => setLevel((p) => p * 0.6 + v * 0.4),
      onTool: (n, a) => runRef.current(n, a),
    });
    void userBuf;
    call.current = c;
    try {
      await c.start({ token, instructions: INSTRUCTIONS + `\n老师当前页面：${pathRef.current}`, tools: TOOLS, greeting: "我在，您说。" });
    } catch (e) {
      call.current = null; setStatus("idle");
      toast.error((e as Error).name === "NotAllowedError" ? "没有麦克风权限，请在地址栏允许麦克风" : "通话没接通：" + (e as Error).message);
    }
  };
  const hangup = () => { call.current?.hangup(); call.current = null; setStatus("idle"); };
  const toggleMute = () => { const v = !muted; setMuted(v); call.current?.setMuted(v); };
  useEffect(() => () => call.current?.hangup(), []);

  const announce = useCallback((text: string) => call.current?.say(text), []);
  const live = status === "live";
  const state = !live ? "" : muted ? "已静音" : busy ? `正在${busy}…` : speaking ? "助教在说" : hearing ? "在听你说" : "在听";

  return (
    <VoiceCtx.Provider value={{ live, register, announce }}>
      {children}
      {path.startsWith("/projector") ? null : status === "idle" ? (
        <button onClick={start} className="fixed bottom-6 left-6 z-50 flex items-center gap-2 rounded-full border-2 border-foreground bg-card px-5 py-3 font-display text-lg shadow-md hover:border-primary">
          <span className="seal !h-7 !w-7 !text-xs">话</span> 和助教通话
        </button>
      ) : (
        <div className="fixed bottom-6 left-6 z-50 w-[340px] rounded-md border-2 border-foreground bg-card shadow-lg">
          <div className="flex items-center gap-3 border-b px-4 py-2">
            <span className="relative flex h-8 w-8 items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-primary/20 transition-transform" style={{ transform: `scale(${1 + Math.min(level * 4, 0.8)})` }} />
              <span className={`seal !h-7 !w-7 !text-xs ${speaking ? "" : "opacity-80"}`}>助</span>
            </span>
            <div className="mr-auto leading-tight">
              <div className="font-display font-bold">小助教 · 通话中</div>
              <div className="text-xs text-muted-foreground">{status === "connecting" ? "正在接通…" : state}</div>
            </div>
            <button onClick={() => setOpen((o) => !o)} className="text-xs text-muted-foreground hover:text-foreground">{open ? "收起" : "字幕"}</button>
          </div>
          {open && (
            <div className="max-h-56 space-y-1.5 overflow-y-auto px-4 py-2 text-sm">
              {lines.length === 0 && <p className="text-muted-foreground">直接说话就行，随时可以打断我。比如：“打开进口清关备课”“动画口令加一个看流程图”“开始上课”。</p>}
              {lines.slice(-8).map((l, i) => (
                <p key={i} className={l.who === "系统" ? "border-l-2 border-primary pl-2 text-xs text-muted-foreground" : ""}>
                  {l.who !== "系统" && <span className={`mr-1 font-bold ${l.who === "老师" ? "" : "text-primary"}`}>{l.who}</span>}{l.text}
                </p>
              ))}
              {hearing && <p className="text-muted-foreground"><span className="mr-1 font-bold">老师</span>{hearing}…</p>}
            </div>
          )}
          <div className="flex gap-2 border-t p-2">
            <button onClick={toggleMute} disabled={!live} className={`flex-1 rounded-md border px-3 py-2 text-sm ${muted ? "border-primary text-primary" : ""}`}>{muted ? "取消静音" : "静音"}</button>
            <button onClick={hangup} className="flex-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">挂断</button>
          </div>
        </div>
      )}
    </VoiceCtx.Provider>
  );
}
