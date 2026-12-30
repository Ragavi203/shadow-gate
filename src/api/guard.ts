import { resolveAgentMode } from "@/agent";

export class ApiGuardError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function isDeployed(): boolean {
  return process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
}

export function assertApiAccess(request: Request): void {
  const token = process.env.SHADOWGATE_API_TOKEN;
  const liveMode = resolveAgentMode() !== "mock";

  if (isDeployed() && liveMode && !token) {
    throw new ApiGuardError(
      "Live LLM runs are refused when deployed without SHADOWGATE_API_TOKEN",
      403,
    );
  }

  if (!token) {
    return;
  }

  const headerToken =
    request.headers.get("x-shadowgate-token") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (headerToken !== token) {
    throw new ApiGuardError("Missing or invalid SHADOWGATE_API_TOKEN", 401);
  }
}
