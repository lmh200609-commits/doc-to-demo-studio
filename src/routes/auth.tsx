import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "老师登录 · 小助教智能课堂" },
      { name: "description", content: "登录后管理您的课程、课件、口令与评判标准。" },
      { property: "og:title", content: "老师登录 · 小助教智能课堂" },
      { property: "og:description", content: "登录后管理您的课程、课件、口令与评判标准。" },
    ],
  }),
  component: AuthPage,
});

type Mode = "login" | "signup" | "forgot";

/** 用户名转成内部登录地址（不会发邮件）；中文用户名也可用 */
const toEmail = (name: string) =>
  "u" + Array.from(new TextEncoder().encode(name.trim().toLowerCase())).map((b) => b.toString(16).padStart(2, "0")).join("") + "@teacher.doc-to-demo-studio.lovable.app";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => { if (data.user) navigate({ to: "/courses", replace: true }); });
  }, [navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: toEmail(email), password });
        if (error) throw error;
        navigate({ to: "/courses" });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: toEmail(email), password, options: { data: { username: email.trim() } } });
        if (error) throw error;
        if (data.session) navigate({ to: "/courses" });
        else setSent("注册成功，请登录。");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + "/reset-password" });
        if (error) throw error;
        setSent("重置密码的邮件已发送，请查收邮箱。");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg.includes("Invalid login") ? "用户名或密码不正确" : msg.includes("already") ? "这个用户名已经有人用了" : msg);
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + "/auth" });
    if (r.error) toast.error("Google 登录失败，请重试");
  };

  const title = mode === "login" ? "老师登录" : mode === "signup" ? "注册老师账号" : "找回密码";

  return (
    <div className="mx-auto grid max-w-4xl gap-10 py-8 md:grid-cols-[1fr_380px]">
      <div className="hidden md:block">
        <div className="seal">助教</div>
        <h1 className="mt-8 font-display text-4xl font-bold leading-tight">把课件、口令和评分标准<br />交给助教管理</h1>
        <p className="mt-4 max-w-md leading-relaxed text-muted-foreground">注册后会自动为您准备一门示例课程「进口清关」，可以直接上课，也可以照着修改成自己的课。</p>
      </div>
      <div className="panel p-6">
        <h2 className="font-display text-2xl font-bold">{title}</h2>
        {sent ? (
          <div className="mt-5 space-y-4">
            <p className="border-l-4 border-success bg-success/10 px-3 py-2 text-sm">{sent}</p>
            <button onClick={() => { setSent(null); setMode("login"); }} className="text-sm underline underline-offset-4">返回登录</button>
          </div>
        ) : (
          <>
            <form onSubmit={submit} className="mt-5 space-y-3">
              <label className="block text-sm">用户名
                <input type="text" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 outline-none focus:border-primary" />
              </label>
              {mode !== "forgot" && (
                <label className="block text-sm">密码
                  <input type="password" required minLength={6} placeholder="至少 6 位" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 outline-none focus:border-primary" />
                </label>
              )}
              <button disabled={busy} className="w-full rounded-md bg-primary py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-60">
                {busy ? "请稍候…" : mode === "login" ? "登录" : mode === "signup" ? "注册" : "发送重置邮件"}
              </button>
            </form>
            {mode !== "forgot" && (
              <>
                <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />或<span className="h-px flex-1 bg-border" /></div>
                <button onClick={google} className="w-full rounded-md border py-2.5 text-sm hover:bg-secondary">使用 Google 账号继续</button>
              </>
            )}
            <div className="mt-5 flex justify-between text-sm text-muted-foreground">
              {mode === "login" ? (
                <>
                  <button onClick={() => setMode("signup")} className="hover:text-foreground">没有账号？注册</button>
                </>
              ) : (
                <button onClick={() => setMode("login")} className="hover:text-foreground">已有账号？登录</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
