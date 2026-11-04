import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { InlineText, btnGhost, inputCls, run, useCourse } from "@/components/editor";
import { intentLabel, matchIntent, typeLabel, type AssetType } from "@/lib/engine";
import { splitList } from "@/lib/courses";

export const Route = createFileRoute("/_authenticated/courses/$courseId/vocabulary")({
  component: VocabPage,
});

const INTENTS = Object.keys(intentLabel) as (keyof typeof intentLabel)[];

function VocabPage() {
  const { courseId } = Route.useParams();
  const { course, refresh } = useCourse(courseId);
  const [q, setQ] = useState("帮我们打开 A九 那个实验页面");
  const m = matchIntent(q, course.vocabulary, course.assets);

  const add = () => run(supabase.from("vocabulary").insert({ course_id: courseId, phrase: "新口令", intent: "PLAY_ASSET", keywords: [], position: course.vocabulary.length }), refresh);

  return (
    <div className="space-y-6">
      <div className="panel p-5">
        <div className="label-caps">当场测试一句话</div>
        <input value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} mt-2 font-display text-lg`} />
        <div className="mt-3 text-sm">
          {m.intent === "UNKNOWN" ? <span className="text-destructive">助教听不懂这句话，请补充关键词或课件口令。</span> : (
            <>理解为 <b className="text-primary">{intentLabel[m.intent]}</b>
              {m.matched && <> · 命中“{m.matched}”</>}
              {m.asset && <> · 打开 <b>{typeLabel[m.asset.type as AssetType]}「{m.asset.title}」</b></>}</>
          )}
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        助教先看“控制类”口令（唤醒、停止、作答、评判），再看每个课件自己的触发口令，最后按这里的关键词加课件别名来匹配。课件口令请在“课件库”里填写。
      </p>

      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-muted-foreground">
            <tr><th className="p-3">示例说法</th><th className="p-3">意图</th><th className="p-3">动作说明</th><th className="p-3">关键词（逗号分隔）</th><th className="p-3" /></tr>
          </thead>
          <tbody>
            {course.vocabulary.map((v) => (
              <tr key={v.id} className="border-t align-top">
                <td className="p-3"><InlineText value={v.phrase} onSave={(phrase) => run(supabase.from("vocabulary").update({ phrase }).eq("id", v.id), refresh)} /></td>
                <td className="p-3">
                  <select value={v.intent} onChange={(e) => run(supabase.from("vocabulary").update({ intent: e.target.value }).eq("id", v.id), refresh)} className="rounded border bg-card px-2 py-1 text-xs">
                    {INTENTS.map((i) => <option key={i} value={i}>{intentLabel[i]}</option>)}
                  </select>
                </td>
                <td className="p-3"><InlineText value={v.action} placeholder="—" onSave={(action) => run(supabase.from("vocabulary").update({ action }).eq("id", v.id), refresh)} /></td>
                <td className="p-3 text-muted-foreground"><InlineText value={v.keywords.join("，")} onSave={(k) => run(supabase.from("vocabulary").update({ keywords: splitList(k) }).eq("id", v.id), refresh)} /></td>
                <td className="p-3"><button onClick={() => run(supabase.from("vocabulary").delete().eq("id", v.id), refresh)} className="text-xs text-muted-foreground hover:text-destructive">删除</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={add} className={btnGhost}>＋ 添加口令</button>
    </div>
  );
}
