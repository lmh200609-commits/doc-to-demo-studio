import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Msg = { role: "system" | "user" | "assistant"; content: string };

/** 调用 DeepSeek，要求返回 JSON；密钥只在服务端读取 */
async function deepseek(messages: Msg[]): Promise<Record<string, unknown>> {
  const key = process.env["DEEPSEEK_API_KEY"];
  if (!key) throw new Error("还没有配置 DeepSeek 密钥");
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: "deepseek-chat", messages, response_format: { type: "json_object" }, temperature: 0.2 }),
  });
  if (!res.ok) {
    const why: Record<number, string> = { 401: "DeepSeek 密钥无效，请重新填写", 402: "DeepSeek 账户余额不足，请到 DeepSeek 平台充值", 429: "请求太频繁，请稍后再试" };
    throw new Error(why[res.status] ?? `助教暂时不可用（${res.status}）`);
  }
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = j.choices?.[0]?.message?.content ?? "{}";
  try { return JSON.parse(text); } catch { return {}; }
}

const EDIT_PROMPT = `你是“小助教”，帮中国职业院校老师用一句话编排课程。根据老师的指令和课程 JSON，输出 json：
{"reply": "一句中文回应（说明你准备怎么改，或回答问题）", "ops": [改动...]}
可用改动（字段必须用课程 JSON 里真实存在的 id / code）：
- {"op":"update_course","name?":"新课程名称","description?":"新课程简介"}（修改当前课程，不需要 id；只修改提供的字段）
- {"op":"add_lesson","unit_id","name"}
- {"op":"add_step","lesson_id","type":"script|concept|animation|video|audio|image|exercise|experiment","title","content?","triggers?":[口令],"at?":位置(1起)}
- {"op":"add_exercise","lesson_id","title","triggers?":[口令],"at?":位置,"questions":[{"text":"题干","options":["A. …","B. …","C. …"],"answer":"A"}]}（新建一组练习并一次带上题目；简答题 options 为 []，answer 写参考答案）
- {"op":"update_asset","code","title?","content?","triggers?":[完整新口令列表],"aliases?":[完整列表],"misconceptions?","require_confirm?":bool,"related_codes?":[补救课件code]}
- {"op":"remove_step","step_id"}  {"op":"move_step","step_id","to":位置(1起)}
- {"op":"set_question","exercise_code","index":题号(1起；大于现有题数即新增),"text?","options?":["A. …","B. …"],"answer?":"A","concept_code?"}
  （简答题 options 为空数组，answer 写参考答案）
- {"op":"remove_question","exercise_code","index"}
- {"op":"update_rubric","applies_to":"choice|experiment-order","score_correct?","score_wrong?","pass_threshold?","feedback_correct?","feedback_wrong?"}
- {"op":"add_command","intent":"WAKE|STOP|CONFIRM|NEXT|PREV|REPEAT|START_ANSWER|JUDGE","phrase","keywords":[说法]}
规则：老师说“课程名字/课程名称/这门课改名”时用 update_course，不要以改课次或新建课程代替；支持修改课程名称和简介，不要声称接口不支持。加口令时 triggers 要包含原有口令再追加；“这节课/这里”指 current_lesson_id；新建练习一律用 add_exercise 带上题目；只是提问就 ops 为空数组；不确定时在 reply 里反问，不要乱改。老师给讲义/大纲排课时：通读全文，提炼 3-6 个核心知识点，按“讲解(script, content 写成老师可直接照读的讲稿 150-300 字)→概念(concept, content 写定义+要点)→练习(add_exercise, 3-5 道选择题紧扣讲义, 至少一道简答)”生成完整环节，每个环节给 2-3 个自然口令；如老师要求新课次而当前课次已有内容，先 add_lesson 再说明需要老师选中新课次后再排。reply 用两三句话概述排课思路。`;

export const planEdits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { instruction: string; context: unknown; history?: Msg[] }) => {
    if (!d.instruction?.trim() || d.instruction.length > 20000) throw new Error("指令为空或过长");
    return d;
  })
  .handler(async ({ data }) => {
    const out = await deepseek([
      { role: "system", content: EDIT_PROMPT },
      { role: "system", content: "课程 JSON：" + JSON.stringify(data.context) },
      ...(data.history ?? []).slice(-6),
      { role: "user", content: data.instruction },
    ]);
    return { reply: typeof out["reply"] === "string" ? out["reply"] : "", ops: Array.isArray(out["ops"]) ? out["ops"] : [] };
  });

/** 上课时关键词没听懂：让模型从本课课件里挑一个 */
export const understandCommand = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { text: string; assets: { code: string; title: string; type: string }[]; current: string | null }) => d)
  .handler(async ({ data }) => {
    const out = await deepseek([
      { role: "system", content: `你是课堂助教，判断老师这句话想做什么，输出 json：{"intent":"PLAY_ASSET|NEXT|PREV|REPEAT|STOP|START_ANSWER|JUDGE|UNKNOWN","code":"要打开的课件 code 或 null","reply":"一句简短中文回应"}。只能从给定课件里选 code。` },
      { role: "user", content: JSON.stringify(data) },
    ]);
    const code = typeof out["code"] === "string" && data.assets.some((a) => a.code === out["code"]) ? (out["code"] as string) : null;
    return { intent: String(out["intent"] ?? "UNKNOWN"), code, reply: typeof out["reply"] === "string" ? out["reply"] : "" };
  });

/** 简答 / 口述题评判：按参考答案与评分标准打分，指出薄弱概念 */
export const gradeOpen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { questions: { text: string; reference: string; concept_code: string | null }[]; answer: string; pass: number; concepts: { code: string; content: string }[] }) => d)
  .handler(async ({ data }) => {
    const out = await deepseek([
      { role: "system", content: `你是严谨又亲切的老师，评判学生口述作答。对每题给 0-100 分并写一句指向具体知识点的中文评语。输出 json：{"items":[{"score":数字,"feedback":"评语"}],"comment":"总评一句"}，items 与题目一一对应。` },
      { role: "user", content: JSON.stringify(data) },
    ]);
    const items = (Array.isArray(out["items"]) ? out["items"] : []) as { score?: unknown; feedback?: unknown }[];
    return {
      items: data.questions.map((_, i) => ({ score: Math.max(0, Math.min(100, Math.round(Number(items[i]?.score) || 0))), feedback: String(items[i]?.feedback ?? "") })),
      comment: typeof out["comment"] === "string" ? out["comment"] : "",
    };
  });

/** 课后复盘：根据整节课的时间线与作答，生成学情诊断和下节课建议 */
export const reviewSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { lesson: string; minutes: number | null; timeline: string[]; answers: { item: string; said: string; score: number; comment: string }[] }) => {
    if (d.timeline.length > 600) d.timeline = d.timeline.slice(-600);
    return d;
  })
  .handler(async ({ data }) => {
    const out = await deepseek([
      { role: "system", content: `你是经验丰富的职业院校教研员，根据一节课的完整过程和学生作答做课后复盘。只依据给定数据，不编造；用老师听得懂的话，不要出现 answers、timeline 等字段名。输出 json：{"summary":"两三句话总体评价","mastered":["掌握较好的知识点"],"weak":[{"point":"薄弱知识点","evidence":"依据（引用作答）","advice":"怎么补"}],"pacing":"一句课堂节奏评价","next_lesson":["下节课具体建议，2-4 条"]}` },
      { role: "user", content: JSON.stringify(data) },
    ]);
    const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
    return {
      summary: String(out["summary"] ?? ""),
      mastered: arr(out["mastered"]),
      weak: (Array.isArray(out["weak"]) ? out["weak"] : []).map((w) => { const x = (w ?? {}) as Record<string, unknown>; return { point: String(x["point"] ?? ""), evidence: String(x["evidence"] ?? ""), advice: String(x["advice"] ?? "") }; }),
      pacing: String(out["pacing"] ?? ""),
      next_lesson: arr(out["next_lesson"]),
    };
  });
