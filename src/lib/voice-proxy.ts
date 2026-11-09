// 豆包实时语音的服务端中转：浏览器连 /api/voice?token=<登录令牌>，
// 服务端校验老师身份后带着密钥连豆包，密钥永远不到浏览器。
export const DOUBAO_WSS = "wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue";
export const VOICE_PATH = "/api/voice";

type Env = Record<string, string | undefined>;

/** 用登录令牌向认证服务确认是本站老师 */
export async function verifyTeacher(token: string | null, env: Env): Promise<boolean> {
  const url = env["SUPABASE_URL"] ?? env["VITE_SUPABASE_URL"];
  const key = env["SUPABASE_PUBLISHABLE_KEY"] ?? env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!token || !url || !key) return false;
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
    return r.ok;
  } catch {
    return false;
  }
}
