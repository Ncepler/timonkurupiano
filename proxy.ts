import { NextResponse, type NextRequest } from "next/server";
import { createHmac, createHash, timingSafeEqual } from "node:crypto";

/* The whole site is private. There is no matcher on purpose: every request (pages,
   JS, CSS, audio, video, note data, piano samples) passes through here first.
   The unlock page is built right here, so nothing has to be left open for it. */

const COOKIE = "tk_gate";
const ROBOTS = "noindex, nofollow, noarchive, noimageindex";

const token = (password: string) => createHmac("sha256", password).update("tk-gate-v1").digest("hex");
const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

function lockPage(next: string, wrong: boolean, status = 401) {
  const safe = next.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="${ROBOTS}"><meta name="theme-color" content="#120d0a"><title>Private</title>
<style>html{background:#120d0a;color:#efe4d2;font:16px/1.5 system-ui,sans-serif}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px}
form{width:min(100%,20rem)}h1{font:400 2rem/1.1 Georgia,serif;margin:0 0 1.25rem}label{display:block;color:#b9a78f;margin-bottom:.5rem}
input,button{box-sizing:border-box;width:100%;font:inherit;font-size:16px;border-radius:4px;padding:.75rem .9rem}
input{background:#1d1510;border:1px solid #4a3a2b;color:inherit}button{margin-top:.75rem;background:#e8a657;color:#1a1008;border:0;font-weight:600;cursor:pointer}
input:focus-visible,button:focus-visible{outline:2px solid #efe4d2;outline-offset:2px}p{color:#f0a48f}</style></head>
<body><form method="post" action="/unlock"><h1>Private preview</h1><label for="p">Password</label>
<input id="p" name="password" type="password" autocomplete="current-password" required autofocus>
<input type="hidden" name="next" value="${safe}">${wrong ? "<p role=alert>That password is not right.</p>" : ""}<button>Enter</button></form></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": ROBOTS } },
  );
}

export async function proxy(req: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  // No password configured means nobody gets in.
  if (!password) return lockPage("/", false, 503);
  const expected = token(password);
  const { pathname, search } = req.nextUrl;

  if (pathname === "/unlock" && req.method === "POST") {
    const form = await req.formData().catch(() => null);
    const raw = String(form?.get("next") ?? "/");
    const next = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") ? raw : "/";
    if (!same(String(form?.get("password") ?? ""), password)) {
      await new Promise((r) => setTimeout(r, 600));
      return lockPage(next, true);
    }
    const res = NextResponse.redirect(new URL(next, req.url), 303);
    res.cookies.set(COOKIE, expected, {
      httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30,
      secure: req.nextUrl.protocol === "https:",
    });
    return res;
  }

  if (same(req.cookies.get(COOKIE)?.value ?? "", expected)) {
    const res = NextResponse.next();
    res.headers.set("x-robots-tag", ROBOTS);
    return res;
  }
  return lockPage(pathname + search, false);
}
