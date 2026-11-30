/** 로그인 뒤 돌아갈 주소. 우리 사이트 안의 경로만 받는다(바깥 주소로 보내는 링크 방지). */
export function safeCallbackUrl(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}

/** 로그인 화면 주소. 로그인하면 지금 보던 화면(또는 next)으로 돌아온다. reason은 안내 문구를 고른다. */
export function loginHref(next?: string, reason?: "watchlist"): string {
  const target = next ?? (typeof window === "undefined" ? "/dashboard" : window.location.pathname + window.location.search);
  const params = new URLSearchParams({ callbackUrl: safeCallbackUrl(target) });
  if (reason) params.set("reason", reason);
  return `/login?${params}`;
}
