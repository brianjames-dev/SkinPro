import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { deleteClientNote, updateClientNote } from "@/lib/clientNotes";
import { apiErrorResponse, positiveId, readObject } from "@/lib/api/validation";

export const runtime = "nodejs";
type Context = { params: { id: string } };
export async function PATCH(request: Request, { params }: Context) {
  try {
    const id = positiveId(params.id);
    const body = await readObject(request);
    return NextResponse.json({ note: updateClientNote(getDb(), id, body) });
  } catch (error) { return apiErrorResponse(error); }
}
export async function DELETE(_request: Request, { params }: Context) {
  try {
    const id = positiveId(params.id);
    deleteClientNote(getDb(), id);
    return NextResponse.json({ ok: true });
  } catch (error) { return apiErrorResponse(error); }
}
