import { NextResponse } from "next/server";
import { AiError } from "./ai";
import { jsonError } from "./http";

const STATUS: Record<AiError["code"], number> = {
  not_configured: 503,
  timeout: 504,
  rate_limited: 429,
  provider: 502,
  invalid_output: 502,
  refused: 422,
};

export function aiErrorResponse(e: unknown) {
  if (e instanceof AiError) return NextResponse.json({ error: e.message, code: e.code }, { status: STATUS[e.code] });
  return jsonError(e);
}
