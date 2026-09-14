import fs from "fs";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { loadSkinproPaths } from "@/lib/skinproPaths";
import { isPathWithin } from "@/lib/fileUtils";
import { getShareToken, consumeShareToken } from "@/lib/shareTokens";
import { preparePrescriptionShareFile } from "@/lib/renderPdfToPng";

/** Both public delivery URLs share one atomic token boundary. Staff minting stays authenticated. */
export async function deliverPrescriptionShare(request: Request, disposition: "inline" | "attachment") {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!token) return NextResponse.json({ error: "token is required" }, { status: 400 });
  try {
    const info = getShareToken(token);
    if (!info) return NextResponse.json({ error: "Share link is invalid or expired" }, { status: 404 });
    const row = getDb().prepare("SELECT file_path FROM prescriptions WHERE id = ?")
      .get(info.prescriptionId) as { file_path?: string } | undefined;
    if (!row?.file_path) return NextResponse.json({ error: "Prescription not found" }, { status: 404 });
    if (!isPathWithin(loadSkinproPaths().dataDir, row.file_path)) {
      return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
    }
    if (!fs.existsSync(row.file_path)) return NextResponse.json({ error: "File missing" }, { status: 404 });

    // Read/render the complete file before redemption. Failures leave the token usable.
    const { buffer, contentType, extension } = await preparePrescriptionShareFile(row.file_path);
    if (!consumeShareToken(token)) {
      return NextResponse.json({ error: "Share link is invalid or expired" }, { status: 404 });
    }
    // Always one complete 200 response, even if a caller sends Range. The share
    // page fetches it once and opens/downloads a local Blob, never a token URL.
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${disposition}; filename="prescription-${info.prescriptionId}.${extension}"`,
        "Content-Length": String(buffer.length),
        "Cache-Control": "no-store",
        "Accept-Ranges": "none"
      }
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to prepare prescription" }, { status: 500 });
  }
}
