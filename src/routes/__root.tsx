import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useNavigate,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-7xl font-bold">404</h1>
        <p className="mt-2 text-sm text-muted-foreground">页面不存在</p>
        <Link to="/" className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">返回首页</Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-xl font-semibold">页面加载失败</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error instanceof Error ? error.message : ""}</p>
        <button onClick={() => { router.invalidate(); reset(); }} className="mt-6 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">重试</button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "小助教 · 智能课堂" },
      { name: "description", content: "老师自己编排课件、口令与评判标准，课堂上用语音调用课件并自动评判学生作答。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&family=Noto+Serif+SC:wght@500;700&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      setUser(session?.user ?? null);
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  const linkCls = "border-b-2 border-transparent py-1.5 text-muted-foreground hover:text-foreground";
  const activeCls = { className: "border-primary! text-foreground font-medium" };

  return (
    <QueryClientProvider client={queryClient}>
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-6 px-5 py-3">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-sm bg-primary font-display text-lg font-bold text-primary-foreground">课</div>
            <div>
              <div className="font-display text-base font-bold leading-tight">小助教 · 智能课堂</div>
              <div className="label-caps">课件编排 · 课堂播控</div>
            </div>
          </Link>
          <nav className="ml-auto flex flex-wrap items-center gap-5 text-sm">
            {user ? (
              <>
                <Link to="/courses" className={linkCls} activeProps={activeCls}>我的课程</Link>
                <Link to="/sessions" className={linkCls} activeProps={activeCls}>课堂记录</Link>
                <span className="hidden text-xs text-muted-foreground md:inline">{(user.user_metadata?.["username"] as string | undefined) ?? user.email}</span>
                <button onClick={signOut} className="rounded-md border px-3 py-1.5 text-xs hover:bg-secondary">退出</button>
              </>
            ) : (
              <Link to="/auth" className="rounded-md bg-foreground px-3 py-1.5 text-background">老师登录</Link>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] px-5 py-6"><Outlet /></main>
      <Toaster position="top-center" />
    </QueryClientProvider>
  );
}
