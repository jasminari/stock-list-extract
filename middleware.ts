import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function middleware(req: NextRequest) {
  if (process.env.DEV_PREVIEW === "1") {
    if (req.nextUrl.pathname.startsWith("/api/")) {
      if (req.method === "GET" && req.nextUrl.pathname === "/api/article") return NextResponse.next();
      return NextResponse.json({ error: "읽기 전용 dev 환경입니다" }, { status: 403 });
    }
    if (req.nextUrl.pathname.startsWith("/dashboard")) return NextResponse.redirect(new URL("/dev/market", req.url));
  }
  if (req.nextUrl.pathname.startsWith("/api/auth")) return NextResponse.next();
  // DB 미설정 시 인증 우회 (로컬 개발 등)
  if (!process.env.POSTGRES_URL) {
    return NextResponse.next();
  }

  // PRIVATE_SITE=1 (dev 사이트): 공개 화면 없이 전부 로그인 필요
  if (process.env.PRIVATE_SITE !== "1" && isPublic(req)) return NextResponse.next();

  const { auth } = await import("@/lib/auth");
  const session = await auth();

  if (!session) {
    // API는 로그인 화면(HTML) 대신 401을 돌려준다 — 화면 쪽에서 로그인 안내로 바꿔 보여 준다
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", req.nextUrl.pathname + req.nextUrl.search);
    if (req.nextUrl.pathname.startsWith("/dashboard/watchlist")) loginUrl.searchParams.set("reason", "watchlist");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

/** 로그인 없이 볼 수 있는 화면 — 홈(날짜별 종목 목록)과 차트 */
const PUBLIC_PAGES = new Set(["/dashboard", "/dashboard/history", "/dashboard/chart"]);

/**
 * 로그인 없이 열리는 주소. 여기에 없는 화면과 API는 모두 로그인이 필요하다.
 * API는 읽기(GET)만 열고, 목록에 새로 넣을 때는 개인 정보나 쓰기 동작이 없는지 확인한다.
 */
function isPublic(req: NextRequest): boolean {
  const path = req.nextUrl.pathname.replace(/\/+$/, "") || "/";
  if (PUBLIC_PAGES.has(path)) return true;
  if (req.method !== "GET") return false;
  return (
    path === "/api/results" ||
    /^\/api\/results\/\d+$/.test(path) ||
    /^\/api\/stock\/chart\/\d{6}$/.test(path) ||
    path === "/api/article"
  );
}

export const config = {
  // 대시보드와 API만 본다 (로그인, 회원가입, 정적 파일 제외). 공개 여부는 isPublic이 정한다
  matcher: [
    "/dashboard/:path*",
    "/api/:path*",
  ],
};
