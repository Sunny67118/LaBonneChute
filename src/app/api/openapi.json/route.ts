import { NextResponse, type NextRequest } from "next/server";
import { openapiSpec } from "@/lib/openapi";

export function GET(req: NextRequest) {
  return NextResponse.json(openapiSpec(process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin));
}
