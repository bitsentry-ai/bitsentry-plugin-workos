import type { DesktopPluginCodeActionHandlerResult } from "@bitsentry/plugin-sdk";

import { isPlainObject } from "./input";
import type {
  PreparedRequest,
  QueryParams,
  WorkosActionContext,
  WorkosActionSpec,
} from "./types";

const WORKOS_API_BASE = "https://api.workos.com";
const MAX_TIMEOUT_MS = 30_000;
const MAX_ERROR_DETAIL_LENGTH = 300;
const HEADER_VALUE_PATTERN = /^[!-~]+$/;

function readHeaderValue(value: unknown, key: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${key} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (!HEADER_VALUE_PATTERN.test(trimmed)) {
    throw new Error(
      `${key} must use only printable ASCII characters without spaces`,
    );
  }
  return trimmed;
}

function buildQueryString(query: QueryParams | undefined): string {
  if (query === undefined) {
    return "";
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) {
      continue;
    }
    const text = Array.isArray(value)
      ? value.map((item) => String(item)).join(",")
      : String(value);
    if (text.length > 0) {
      params.set(key, text);
    }
  }
  return params.toString();
}

function buildRequestUrl(path: string, query: QueryParams | undefined): string {
  const queryString = buildQueryString(query);
  const fullPath = queryString.length > 0 ? `${path}?${queryString}` : path;
  const url = new URL(fullPath, WORKOS_API_BASE);
  if (url.origin !== WORKOS_API_BASE) {
    throw new Error("path must resolve to https://api.workos.com");
  }
  return url.toString();
}

function readText(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

function parseJsonText(
  rawText: string,
): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(rawText) };
  } catch {
    return { ok: false };
  }
}

function describeFieldErrors(value: unknown): string {
  if (!Array.isArray(value)) {
    return "";
  }
  return value
    .filter((entry) => isPlainObject(entry))
    .map((entry) => {
      const field = readText(entry, "field");
      const code = readText(entry, "code") || readText(entry, "message");
      return field.length > 0 ? `${field} ${code}` : code;
    })
    .filter((text) => text.length > 0)
    .join(", ");
}

function extractErrorDetail(rawText: string, apiKey: string): string {
  const parsed = parseJsonText(rawText);
  if (!parsed.ok || !isPlainObject(parsed.value)) {
    return "";
  }
  const body = parsed.value;
  const code = readText(body, "code");
  const message =
    readText(body, "message") ||
    readText(body, "error_description") ||
    readText(body, "error");
  const parts = [code, message === code ? "" : message].filter(
    (part) => part.length > 0,
  );
  const fieldErrors = describeFieldErrors(body.errors);
  if (fieldErrors.length > 0) {
    parts.push(`(${fieldErrors})`);
  }
  const detail = parts.join(": ").split(apiKey).join("[redacted]");
  return detail.length > MAX_ERROR_DETAIL_LENGTH
    ? `${detail.slice(0, MAX_ERROR_DETAIL_LENGTH - 3)}...`
    : detail;
}

function buildSuccessSummary(actionId: string, data: unknown): string {
  const items =
    isPlainObject(data) && Array.isArray(data.data) ? data.data : data;
  if (!Array.isArray(items)) {
    return `WorkOS ${actionId} succeeded`;
  }
  const noun = items.length === 1 ? "item" : "items";
  return `WorkOS ${actionId} returned ${String(items.length)} ${noun}`;
}

function buildAbortSignal(context: WorkosActionContext): AbortSignal {
  if (context.operation?.signal?.aborted === true) {
    throw new Error("the step was cancelled");
  }
  const deadlineAt = context.operation?.deadlineAt;
  const remainingMs =
    deadlineAt === undefined
      ? MAX_TIMEOUT_MS
      : Math.min(MAX_TIMEOUT_MS, deadlineAt - Date.now());
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    throw new Error("the step's time limit has already passed");
  }
  const signals: AbortSignal[] = [AbortSignal.timeout(Math.ceil(remainingMs))];
  if (context.operation?.signal !== undefined) {
    signals.push(context.operation.signal);
  }
  return AbortSignal.any(signals);
}

function buildHeaders(
  apiKey: string,
  request: PreparedRequest,
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
  };
  if (request.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (request.idempotencyKey !== undefined) {
    headers["Idempotency-Key"] = readHeaderValue(
      request.idempotencyKey,
      "idempotency_key",
    );
  }
  return headers;
}

interface PreparedCall {
  url: string;
  init: RequestInit;
  apiKey: string;
  signal: AbortSignal;
}

function prepareCall(
  context: WorkosActionContext,
  action: WorkosActionSpec,
): PreparedCall {
  try {
    const request = action.prepare(context.input);
    const apiKey = readHeaderValue(context.auth.apiKey, "apiKey");
    const url = buildRequestUrl(request.path, request.query);
    const headers = buildHeaders(apiKey, request);
    const signal = buildAbortSignal(context);
    const body =
      request.body === undefined ? undefined : JSON.stringify(request.body);
    return {
      url,
      apiKey,
      signal,
      init: {
        method: request.method,
        headers,
        body,
        signal,
        redirect: "manual",
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `WorkOS ${action.id} was refused: ${reason}. Nothing was sent to WorkOS.`,
      { cause: error },
    );
  }
}

function describeTransportFailure(
  context: WorkosActionContext,
  action: WorkosActionSpec,
  call: PreparedCall,
): string {
  let reason = "could not reach api.workos.com";
  if (context.operation?.signal?.aborted === true) {
    reason = "was cancelled";
  } else if (call.signal.aborted) {
    reason = "timed out";
  }
  const outcome =
    call.init.method === "GET"
      ? "Nothing was changed."
      : "WorkOS may have applied the change. Check its current state before you retry.";
  return `WorkOS ${action.id} ${reason}. ${outcome}`;
}

async function send(
  context: WorkosActionContext,
  action: WorkosActionSpec,
  call: PreparedCall,
): Promise<{ response: Response; text: string }> {
  try {
    const response = await fetch(call.url, call.init);
    return { response, text: await response.text() };
  } catch {
    throw new Error(describeTransportFailure(context, action, call));
  }
}

/** Sends one WorkOS action to api.workos.com and maps the response to a plugin result. */
export async function executeWorkosRequest(
  context: WorkosActionContext,
  action: WorkosActionSpec,
): Promise<DesktopPluginCodeActionHandlerResult> {
  const call = prepareCall(context, action);
  const { response, text } = await send(context, action, call);
  const status = response.status;

  if (status >= 300 && status < 400) {
    return {
      ok: false,
      status,
      summary: `WorkOS ${action.id} answered with a redirect (HTTP ${String(status)}). BitSentry does not follow redirects from WorkOS.`,
    };
  }

  if (!response.ok) {
    const detail = extractErrorDetail(text, call.apiKey);
    const prefix = `WorkOS ${action.id} failed (HTTP ${String(status)})`;
    return {
      ok: false,
      status,
      summary: detail.length > 0 ? `${prefix}: ${detail}` : prefix,
      data:
        status === 429
          ? { retryAfter: response.headers.get("retry-after") }
          : undefined,
    };
  }

  const parsed =
    text.trim().length === 0 ? { ok: true, value: null } : parseJsonText(text);
  if (!parsed.ok) {
    return {
      ok: true,
      status,
      summary: `WorkOS ${action.id} succeeded, but its response was not JSON`,
      data: null,
    };
  }
  return {
    ok: true,
    status,
    summary: buildSuccessSummary(action.id, parsed.value),
    data: parsed.value,
  };
}
