import { NextRequest, NextResponse } from "next/server";
import {
  buildContentSecurityPolicy,
  isStagingEnvironment,
  shouldEnforceHttpsHeaders,
} from "@/lib/env";

const publicPaths = ["/", "/entrar", "/cadastro", "/privacidade", "/politica-de-privacidade", "/termos", "/offline"];

function applyEnvironmentHeaders(response: NextResponse): NextResponse {
  if (isStagingEnvironment()) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("X-App-Environment", "staging");
  } else if (shouldEnforceHttpsHeaders()) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    response.headers.set("Content-Security-Policy", buildContentSecurityPolicy({ upgradeInsecureRequests: true }));
  }
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic =
    publicPaths.includes(pathname) ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/icon") ||
    pathname.startsWith("/apple-icon") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/uploads/brand/") ||
    pathname.startsWith("/brand") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js";

  if (isPublic) return applyEnvironmentHeaders(NextResponse.next());

  const cookie =
    request.cookies.get("apnutri.session_token") ||
    request.cookies.get("better-auth.session_token") ||
    request.cookies.get("__Secure-apnutri.session_token");
  if (!cookie && (pathname.startsWith("/conta") || pathname.startsWith("/admin"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    return applyEnvironmentHeaders(NextResponse.redirect(url));
  }
  return applyEnvironmentHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
