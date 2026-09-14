import { NextResponse } from "next/server";

export function retiredListResponse() {
  return NextResponse.json({
    error: "Alerts and Maintenance have been combined into Quick Notes. Reload SkinPro to use the current list.",
    replacement: "/api/quick-notes"
  }, { status: 410 });
}
