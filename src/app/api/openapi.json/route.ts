import { NextResponse, type NextRequest } from "next/server";
import { openapiSpec } from "@/lib/openapi";
import { loadSpecRefs } from "@/server/specs";

export async function GET(req: NextRequest) {
  return NextResponse.json(openapiSpec(process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin, (await loadSpecRefs()).defs));
}
