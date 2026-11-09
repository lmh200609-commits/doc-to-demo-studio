import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "设置新密码 · 小助教智能课堂" },
      { name: "description", content: "为您的老师账号设置新密码。" },
      { property: "og:title", content: "设置新密码 · 小助教智能课堂" },
      { property: "og:description", content: "为您的老师账号设置新密码。" },
    ],
  }),
  component: ResetPage,
});

function ResetPage() {
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { toast.error("链接已失效，请重新申请找回密码"); return; }
    toast.success("密码已更新");
    navigate({ to: "/courses" });
  };
  return (
    <div className="panel mx-auto mt-10 max-w-sm p-6">
      <h1 className="font-display text-2xl font-bold">设置新密码</h1>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <input type="password" required minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="至少 6 位"
          className="w-full rounded-md border bg-background px-3 py-2 outline-none focus:border-primary" />
        <button disabled={busy} className="w-full rounded-md bg-primary py-2.5 text-sm text-primary-foreground disabled:opacity-60">保存新密码</button>
      </form>
    </div>
  );
}
