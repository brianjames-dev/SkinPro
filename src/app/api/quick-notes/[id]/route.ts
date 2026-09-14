import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { deleteQuickNote, getQuickNote, updateQuickNote } from "@/lib/quickNotes";
import { apiErrorResponse, positiveId, readObject } from "@/lib/api/validation";

export const runtime = "nodejs";
type Context = { params: { id: string } };
export async function GET(_request: Request, { params }: Context) {
  try {
    const id = positiveId(params.id);
    return NextResponse.json({ quickNote: getQuickNote(getDb(), id) });
  } catch (error) { return apiErrorResponse(error); }
}
export async function PATCH(request: Request, { params }: Context) {
  try {
    const id = positiveId(params.id);
    const body = await readObject(request);
    return NextResponse.json({ quickNote: updateQuickNote(getDb(), id, body) });
  } catch (error) { return apiErrorResponse(error); }
}
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const id = positiveId(params.id);
    deleteQuickNote(getDb(), id);
    return NextResponse.json({ ok: true });
  } catch (error) { return apiErrorResponse(error); }
}
