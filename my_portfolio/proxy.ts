import { NextResponse, type NextRequest } from "next/server";

// Next skips htmlLimitedBots for an absent or empty User-Agent. Supply one
// only for those clients so detail GET/HEAD requests also receive 404/308.
export function proxy(request: NextRequest) {
  if (request.headers.get("user-agent")) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set("user-agent", "unknown");
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    {
      source: "/blog/:slug",
      missing: [{ type: "header", key: "user-agent" }],
    },
    {
      source: "/projects/:slug",
      missing: [{ type: "header", key: "user-agent" }],
    },
  ],
};
