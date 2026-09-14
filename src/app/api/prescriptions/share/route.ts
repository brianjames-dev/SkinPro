import { deliverPrescriptionShare } from "@/lib/prescriptions/deliverShare";

export const runtime = "nodejs";

export function GET(request: Request) {
  return deliverPrescriptionShare(request, "attachment");
}
