import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createClientNote, listClientNotes } from "@/lib/clientNotes";
import { apiErrorResponse, positiveId, readObject } from "@/lib/api/validation";

export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const clientId = positiveId(new URL(request.url).searchParams.get("client_id"), "client_id");
    return NextResponse.json({ notes: listClientNotes(getDb(), clientId) });
  } catch (error) { return apiErrorResponse(error); }
}
export async function POST(request: Request) {
  try {
    const body = await readObject(request);
    return NextResponse.json({ note: createClientNote(getDb(), body) }, { status: 201 });
  } catch (error) { return apiErrorResponse(error); }
}
