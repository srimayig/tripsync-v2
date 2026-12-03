import "server-only";
import { getAiStatus, type AiConfig } from "./config";
import { GeminiProvider } from "./gemini";
import { AiError, type AiProvider } from "./provider";

/**
 * The configured provider, or an AiError explaining why there isn't one.
 * Callers must handle the error; non-AI features never depend on this.
 */
export function getAiProvider(): { provider: AiProvider; config: AiConfig } {
  const status = getAiStatus();
  if (status.state === "disabled") throw new AiError("disabled", status.reason);
  if (status.state !== "ready") throw new AiError("not_configured", status.reason);
  return { provider: new GeminiProvider(status.config), config: status.config };
}

export { getAiStatus };
