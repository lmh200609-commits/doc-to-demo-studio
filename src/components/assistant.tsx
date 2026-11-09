import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { CourseBundle } from "@/lib/courses";
import { planEdits } from "@/lib/assistant.functions";
import { applyOps, courseContext, describeOp, undoOps, validateOps, type Op, type Undo } from "@/lib/assistant-ops";
import { useVoiceAgent } from "@/components/voice-bot";

type Turn = { who: "老师" | "助教"; text: string };
const YES = /^(好|好的|可以|确定|确认|行|没问题|执行|就这样)[。！!,.，]?$/;
const NO = /^(不要|取消|算了|不用)[。！!,.，]?$/;
const UNDO = /^(撤销|撤回|还原|恢复原样)/;

/** 备课助教：说一句或打一句话 → 列出改动 → 老师确认后写入，可撤销 */
export function Assistant({ course, lessonId, refresh }: { course: CourseBundle; lessonId?: string | undefined; refresh: () => unknown }) {
  const plan = useServerFn(planEdits);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<{ instruction: string; reply: string; ops: Op[]; keep: boolean[] } | null>(null);
  const [hearing, setHearing] = useState(false);
  const recRef = useRef<any>(null);

  const add = (who: Turn["who"], t: string) => setTurns((x) => [...x, { who, text: t }].slice(-20));

  const confirm = async (p = pending) => {
    if (!p) return { ok: false, error: "现在没有待确认的改动" };
    const ops = p.ops.filter((_, i) => p.keep[i]);
    if (!ops.length) { setPending(null); add("助教", "好的，这次什么都不改。"); return { ok: true, applied: 0 }; }
    setBusy(true);
    let undo: Undo[] = [];
    let result: { ok: boolean; applied?: number; error?: string };
    try {
      undo = await applyOps(ops, course);
      const { error } = await supabase.from("assistant_actions").insert({ course_id: course.id, instruction: p.instruction, reply: p.reply, ops: ops as never, undo: undo as never });
      if (error) throw new Error(error.message);
      add("助教", `已完成 ${ops.length} 处修改。说“撤销”可以恢复。`);
      toast.success("助教已修改课程");
      result = { ok: true, applied: ops.length };
    } catch (e) {
      if (undo.length) await undoOps(undo).catch(() => {});
      add("助教", "修改没有成功：" + (e as Error).message);
      result = { ok: false, error: (e as Error).message };
    }
    setPending(null); setBusy(false);
    await refresh();
    return result;
  };

  const undoLast = async () => {
    const { data } = await supabase.from("assistant_actions").select("*").eq("course_id", course.id).eq("status", "applied").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!data) return add("助教", "没有可以撤销的修改。");
    setBusy(true);
    try {
      await undoOps(data.undo as unknown as Undo[]);
      await supabase.from("assistant_actions").update({ status: "undone" }).eq("id", data.id);
      add("助教", `已撤销：“${data.instruction.slice(0, 30)}”`);
    } catch (e) { add("助教", "撤销失败：" + (e as Error).message); }
    setBusy(false);
    await refresh();
  };

  const send = async (raw: string) => {
    const t = raw.trim();
    if (!t || busy) return;
    setText(""); add("老师", t);
    if (pending && YES.test(t)) return confirm();
    if (pending && NO.test(t)) { setPending(null); return add("助教", "好的，已取消。"); }
    if (UNDO.test(t)) return undoLast();
    setBusy(true); setPending(null);
    try {
      const history = turns.slice(-6).map((x) => ({ role: x.who === "老师" ? ("user" as const) : ("assistant" as const), content: x.text }));
      const r = await plan({ data: { instruction: t, context: courseContext(course, lessonId), history } });
      const { ops, dropped } = validateOps(r.ops, course);
      add("助教", (r.reply || (ops.length ? "我准备这样改：" : "我没找到要改的地方，能说具体一点吗？")) + (dropped.length ? `（有 ${dropped.length} 处我没把握，已略过）` : ""));
      if (ops.length) setPending({ instruction: t, reply: r.reply, ops, keep: ops.map(() => true) });
    } catch (e) { add("助教", (e as Error).message); }
    setBusy(false);
  };

  // ===== 语音通话里的助教直接调用这些能力 =====
  const pendingRef = useRef(pending); pendingRef.current = pending;
  useVoiceAgent({
    screen: () => JSON.stringify(courseContext(course, lessonId)),
    tools: {
      edit_course: async (a) => {
        const t = String(a["instruction"] ?? "").trim();
        if (!t) return "没有收到修改要求";
        setOpen(true); add("老师", `（语音）${t}`); setBusy(true);
        try {
          const history = turns.slice(-6).map((x) => ({ role: x.who === "老师" ? ("user" as const) : ("assistant" as const), content: x.text }));
          const r = await plan({ data: { instruction: t, context: courseContext(course, lessonId), history } });
          const { ops, dropped } = validateOps(r.ops, course);
          add("助教", r.reply || (ops.length ? "我准备这样改：" : "没找到要改的地方"));
          if (!ops.length) { setPending(null); return JSON.stringify({ ok: false, reply: r.reply, note: "没有生成改动，请向老师追问细节", dropped }); }
          setPending({ instruction: t, reply: r.reply, ops, keep: ops.map(() => true) });
          return JSON.stringify({ ok: true, waiting_confirm: true, changes: ops.map((o) => describeOp(o, course)), skipped: dropped.length, hint: "向老师简要复述改动并问是否执行" });
        } finally { setBusy(false); }
      },
      confirm_changes: async () => {
        const p = pendingRef.current;
        if (!p) return JSON.stringify({ ok: false, error: "现在没有待确认的改动" });
        const result = await confirm(p);
        return JSON.stringify({ ...result, ...(result.ok ? { note: "已写入课程，屏幕已刷新；老师可以说撤销" } : {}) });
      },
      cancel_changes: () => { setPending(null); add("助教", "好的，已取消。"); return "已取消这次改动"; },
      undo_last: async () => { await undoLast(); return "已执行撤销，看助教面板里的结果"; },
    },
  });

  const holdStart = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast.error("当前浏览器不支持语音，请用 Chrome 或直接打字"); return; }
    const rec = new SR(); rec.lang = "zh-CN"; rec.interimResults = true; rec.continuous = true;
    let final = "";
    rec.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) final += r[0].transcript; else interim += r[0].transcript; }
      setText(final + interim);
    };
    rec.onerror = (e: any) => { if (e.error === "not-allowed") toast.error("没有麦克风权限，请在地址栏允许"); };
    rec.onend = () => { setHearing(false); if (final.trim()) send(final); };
    rec.start(); recRef.current = rec; setHearing(true);
  };
  const holdEnd = () => recRef.current?.stop();

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="fixed right-6 bottom-6 z-40 flex items-center gap-2 rounded-full border-2 border-foreground bg-card px-5 py-3 font-display text-lg shadow-md hover:border-primary">
        <span className="seal !h-7 !w-7 !text-xs">助</span> 跟助教说
      </button>
    );

  return (
    <div className="fixed right-6 bottom-6 z-40 flex max-h-[80vh] w-[400px] flex-col rounded-md border-2 border-foreground bg-card shadow-lg">
      <div className="flex items-center border-b px-4 py-2">
        <span className="font-display text-lg font-bold">小助教</span>
        <span className="ml-2 text-xs text-muted-foreground">说或打一句话，帮你改课程</span>
        <button onClick={() => setOpen(false)} className="ml-auto text-muted-foreground hover:text-foreground" aria-label="收起">✕</button>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3 text-sm">
        {turns.length === 0 && (
          <div className="space-y-1 text-muted-foreground">
            <p>可以这样说：</p>
            <button onClick={() => setText("请按下面的讲义给这节课排课：\n")} className="mb-1 block rounded-md border border-primary px-2 py-1 text-left text-primary">＋ 粘贴讲义 / 大纲，一键排课</button>
            {["给这节课加一个讲解环节，讲报关单怎么填", "动画的口令再加一个“看流程图”", "第 4 套第二题答案改成 B", "及格线改成 70 分", "“答完了”也算作答结束"].map((s) => (
              <button key={s} onClick={() => send(s)} className="block text-left hover:text-primary">· {s}</button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <p key={i} className={t.who === "老师" ? "text-right" : ""}>
            <span className={`inline-block max-w-[85%] rounded-md px-3 py-1.5 text-left ${t.who === "老师" ? "bg-secondary" : "border"}`}>{t.text}</span>
          </p>
        ))}
        {pending && (
          <div className="border-l-4 border-primary bg-primary/5 px-3 py-2">
            <div className="label-caps mb-1">我准备这样改</div>
            {pending.ops.map((op, i) => (
              <label key={i} className="flex gap-2 py-0.5">
                <input type="checkbox" checked={pending.keep[i]} onChange={(e) => setPending({ ...pending, keep: pending.keep.map((k, j) => (j === i ? e.target.checked : k)) })} />
                <span>{describeOp(op, course)}</span>
              </label>
            ))}
            <div className="mt-2 flex gap-2">
              <button disabled={busy} onClick={() => confirm()} className="rounded-md bg-primary px-3 py-1 text-primary-foreground">确定修改</button>
              <button disabled={busy} onClick={() => { setPending(null); add("助教", "好的，已取消。"); }} className="rounded-md border px-3 py-1">不改了</button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">也可以直接说“好”或“取消”</p>
          </div>
        )}
        {busy && <p className="text-muted-foreground">助教正在想…</p>}
      </div>
      <div className="border-t p-3">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={text.length > 60 ? 6 : 2} placeholder="例如：把动画移到第一个；或粘贴一份讲义让我排课"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
          className="w-full resize-none rounded-md border bg-background px-3 py-2 text-sm" />
        <div className="mt-2 flex gap-2">
          <button onPointerDown={holdStart} onPointerUp={holdEnd} onPointerLeave={() => hearing && holdEnd()}
            className={`flex-1 rounded-md border-2 px-3 py-2 ${hearing ? "border-primary bg-primary/10 text-primary" : "border-foreground"}`}>
            {hearing ? "● 正在听，松开发送" : "按住说话"}
          </button>
          <button disabled={busy} onClick={() => send(text)} className="rounded-md bg-primary px-4 py-2 text-primary-foreground">发送</button>
          <button disabled={busy} onClick={undoLast} className="rounded-md border px-3 py-2 text-sm">撤销</button>
        </div>
      </div>
    </div>
  );
}
