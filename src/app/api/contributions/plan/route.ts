import { NextResponse } from "next/server";
import { AnalysisService } from "@/lib/ai/analysis";
import {
  handleRouteError,
  HttpError,
  validateContributionPlanPayload,
} from "@/lib/validation";

export async function POST(request: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new HttpError(400, "Invalid JSON request body.");
    }

    const payload = validateContributionPlanPayload(rawBody);
    const service = new AnalysisService();
    const result = await service.generateContributionPlan(payload);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
