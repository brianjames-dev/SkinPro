import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createQuickNote, listQuickNotes } from "@/lib/quickNotes";
import { ApiError, apiErrorResponse, positiveId, readObject } from "@/lib/api/validation";

export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const search = new URL(request.url).searchParams;
    const clientId = search.has("client_id") ? positiveId(search.get("client_id"), "client_id") : undefined;
    const includeDone = search.get("include_done");
    if (includeDone !== null && includeDone !== "0" && includeDone !== "1") throw new ApiError("include_done must be 0 or 1.");
    return NextResponse.json({ quickNotes: listQuickNotes(getDb(), { clientId, includeDone: includeDone === "1" }) });
  } catch (error) { return apiErrorResponse(error); }
}
export async function POST(request: Request) {
  try {
    const body = await readObject(request);
    return NextResponse.json({ quickNote: createQuickNote(getDb(), body) }, { status: 201 });
  } catch (error) { return apiErrorResponse(error); }
}
