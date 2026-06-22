/**
 * cliclook — minimal API client. Token stored via expo-secure-store.
 */
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL || "";
const TOKEN_KEY = "cliclook_token";

async function setToken(token: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.localStorage?.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

async function getToken(): Promise<string | null> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") return window.localStorage?.getItem(TOKEN_KEY) || null;
    return null;
  }
  return await SecureStore.getItemAsync(TOKEN_KEY);
}

async function clearToken(): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.localStorage?.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function request<T = any>(
  path: string,
  options: { method?: string; body?: any; auth?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.auth !== false) {
    const t = await getToken();
    if (t) headers["Authorization"] = `Bearer ${t}`;
  }
  const res = await fetch(`${BASE_URL}/api${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const detail =
      (data && typeof data === "object" && (data.detail || data.message)) ||
      (typeof data === "string" ? data : `HTTP ${res.status}`);
    const msg = Array.isArray(detail)
      ? detail.map((e: any) => e?.msg || JSON.stringify(e)).join(" ")
      : String(detail);
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  setToken,
  getToken,
  clearToken,

  // auth
  register: (body: { email: string; password: string; name: string; role?: string; country?: string; referrer_id?: string }) =>
    request("/auth/register", { method: "POST", body, auth: false }),
  login: (body: { email: string; password: string }) =>
    request("/auth/login", { method: "POST", body, auth: false }),
  me: () => request("/auth/me"),
  logout: () => request("/auth/logout", { method: "POST" }),
  googleSession: (session_id: string) =>
    request("/auth/google/session", { method: "POST", body: { session_id }, auth: false }),

  // OTP (email)
  otpSend: (email: string) =>
    request("/auth/otp/send", { method: "POST", body: { email }, auth: false }),
  otpVerify: (email: string, code: string) =>
    request("/auth/otp/verify", { method: "POST", body: { email, code }, auth: false }),

  // user profile (V2)
  updateMe: (body: { name?: string; bio?: string; picture?: string; country?: string }) =>
    request("/users/me", { method: "PATCH", body }),
  deleteMe: () => request("/users/me", { method: "DELETE" }),
  countries: () => request("/meta/countries", { auth: false }),

  // messages
  sendMessage: (to_user_id: string, text: string) =>
    request("/messages", { method: "POST", body: { to_user_id, text } }),
  inbox: () => request("/messages/inbox"),
  thread: (peer_id: string) => request(`/messages/with/${peer_id}`),

  // invitations
  sendInvite: (body: { to_user_id: string; project_id?: string; note?: string }) =>
    request("/invitations", { method: "POST", body }),
  respondInvite: (inv_id: string, decision: "accepted" | "refused") =>
    request(`/invitations/${inv_id}/respond?decision=${decision}`, { method: "POST" }),
  myInvitations: () => request("/invitations/me"),

  // feature gate
  featureGate: (feature: string) =>
    request(`/feature/gate?feature=${encodeURIComponent(feature)}`),

  // admin
  adminStats: () => request("/admin/stats"),
  adminUsers: () => request("/admin/users"),
  adminBalances: () => request("/admin/balances"),
  adminDevPayout: (body: { amount_usd: number; destination?: string; note?: string }) =>
    request("/admin/dev/payout", { method: "POST", body }),
  adminInfraAutoPay: (body: { amount_usd: number; destination?: string; note?: string }) =>
    request("/admin/infra/auto-pay", { method: "POST", body }),

  // V2.1 finance
  paymentProviders: () => request("/payments/providers", { auth: false }),
  universalCheckout: (body: { package_key: string; provider: string; carrier?: string; msisdn?: string; origin_url?: string }) =>
    request("/payments/checkout/session", { method: "POST", body }),
  universalCheckoutStatus: (session_id: string) =>
    request(`/payments/checkout/status/${session_id}`),
  investorPortfolio: () => request("/investor/portfolio"),
  projectFinancials: (project_id: string) => request(`/projects/${project_id}/financials`),
  walletBatches: () => request("/wallet/batches"),

  // projects (auth optional — backend uses get_optional_user to expose owner-only data)
  feed: (domain?: string) =>
    request(`/projects/feed${domain && domain !== "Tous" ? `?domain=${encodeURIComponent(domain)}` : ""}`),
  discover: () => request("/projects/discover"),
  getProject: (id: string) => request(`/projects/${id}`),
  createProject: (body: any) => request("/projects", { method: "POST", body }),
  projectComments: (id: string) => request(`/projects/${id}/comments`, { auth: false }),
  projectActivities: (id: string) => request(`/projects/${id}/activities`),
  projectMedia: (id: string) => request(`/projects/${id}/media`),
  addProjectMedia: (id: string, body: { url: string; kind: "image" | "video" | "document"; label?: string }) =>
    request(`/projects/${id}/media`, { method: "POST", body }),
  deleteProjectMedia: (id: string, item_id: string) =>
    request(`/projects/${id}/media/${item_id}`, { method: "DELETE" }),
  userProjects: (userId: string) => request(`/users/${userId}/projects`),

  // interactions
  interact: (body: { project_id: string; type: string; text?: string }) =>
    request("/interactions", { method: "POST", body }),

  // donations
  donate: (body: any) => request("/donations", { method: "POST", body }),
  myDonations: () => request("/donations/me"),

  // wallet
  wallet: () => request("/wallet/me"),
  withdraw: (body: { project_id: string; method: string }) =>
    request("/wallet/withdraw", { method: "POST", body }),

  // ai
  aiRecommend: (body?: { user_text?: string }) =>
    request("/ai/recommendations", { method: "POST", body: body || {} }),
  aiInsights: () => request("/ai/score-insights", { method: "POST", body: {} }),

  // credits
  creditPackages: () => request("/credits/packages", { auth: false }),
  myCredits: () => request("/credits/me"),
  creditPurchase: (body: { package_key: string; method: string; card_label?: string; mobile_label?: string }) =>
    request("/credits/purchase", { method: "POST", body }),
  creditDonate: (body: { project_id: string; credits: number }) =>
    request("/credits/donate", { method: "POST", body }),
  creditGift: (body: { to_email: string; credits: number; note?: string }) =>
    request("/credits/gift", { method: "POST", body }),
  dailyBonus: () => request("/credits/daily-bonus", { method: "POST" }),

  // stripe
  stripeCheckoutSession: (body: { package_key: string; origin_url: string }) =>
    request("/payments/stripe/checkout/session", { method: "POST", body }),
  stripeCheckoutStatus: (sessionId: string) =>
    request(`/payments/stripe/checkout/status/${sessionId}`),

  // about
  about: () => request("/about", { auth: false }),

  // top of month
  topOfMonth: () => request("/projects/top-of-month", { auth: false }),

  // notifications
  notifications: () => request("/notifications/me"),
  markNotifsRead: () => request("/notifications/read-all", { method: "POST" }),
  registerPushToken: (token: string) =>
    request("/notifications/push-token", { method: "POST", body: { token } }),

  // referral
  myReferral: () => request("/referral/me"),

  // language
  setLanguage: (language: string) =>
    request("/auth/language", { method: "POST", body: { language } }),

  // meta
  meta: () => request("/meta/config", { auth: false }),
};
