import { NextRequest, NextResponse } from "next/server";

const publicPaths = ["/", "/entrar", "/cadastro", "/privacidade", "/politica-de-privacidade", "/termos", "/offline"];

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

  if (isPublic) return NextResponse.next();

  const cookie =
    request.cookies.get("apnutri.session_token") ||
    request.cookies.get("better-auth.session_token") ||
    request.cookies.get("__Secure-apnutri.session_token");
  if (!cookie && (pathname.startsWith("/conta") || pathname.startsWith("/admin"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
