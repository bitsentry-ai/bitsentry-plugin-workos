import type {
  DesktopCodePlugin,
  DesktopPluginCodeActionContext,
  DesktopPluginCodeActionHandlerResult,
} from "@bitsentry/plugin-sdk";
import {
  DEFAULT_HTTP_TIMEOUT_MS,
  DEFAULT_MAX_BODY_BYTES,
  PluginHttpBodyLimitError,
  checkOperationDeadline,
  deadlineSignal,
  parseJsonSafely,
  readBoundedText,
  redactText,
} from "@bitsentry/plugin-sdk/http";
import { isPlainRecord, readString } from "@bitsentry/plugin-sdk/parsers";
import { pluginError, pluginSuccess } from "@bitsentry/plugin-sdk/runtime";

import { ALL_ACTION_SPECS } from "./actions";
import {
  isQueryPrimitive,
  type PreparedRequest,
  type WorkosActionSpec,
} from "./input";

const WORKOS_API_BASE = "https://api.workos.com";
const MAX_ERROR_DETAIL_LENGTH = 300;
const STEP_CANCELLED = "the step was cancelled";
const STEP_EXPIRED = "the step's time limit has already passed";
const WRITE_OUTCOME =
  "WorkOS may have applied the change. Check its current state before you retry.";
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

function buildRequestUrl(
  path: string,
  query: Record<string, unknown> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    const items: unknown[] = Array.isArray(value) ? value : [value];
    const text = items
      .filter((item) => isQueryPrimitive(item))
      .map(String)
      .join(",");
    if (text.length > 0) {
      params.set(key, text);
    }
  }
  const queryString = params.toString();
  const url = new URL(
    queryString.length > 0 ? `${path}?${queryString}` : path,
    WORKOS_API_BASE,
  );
  if (url.origin !== WORKOS_API_BASE) {
    throw new Error("path must resolve to https://api.workos.com");
  }
  return url.toString();
}

function describeFieldErrors(value: unknown): string {
  if (!Array.isArray(value)) {
    return "";
  }
  return value
    .filter((entry) => isPlainRecord(entry))
    .map((entry) => {
      const field = readString(entry.field);
      const code = readString(entry.code) || readString(entry.message);
      return field.length > 0 ? `${field} ${code}` : code;
    })
    .filter((text) => text.length > 0)
    .join(", ");
}

function extractErrorDetail(rawText: string, apiKey: string): string {
  const parsed = parseJsonSafely(rawText);
  if (!parsed.ok || !isPlainRecord(parsed.value)) {
    return "";
  }
  const body = parsed.value;
  const code = readString(body.code);
  const message =
    readString(body.message) ||
    readString(body.error_description) ||
    readString(body.error);
  const parts = [code, message === code ? "" : message].filter(
    (part) => part.length > 0,
  );
  const fieldErrors = describeFieldErrors(body.errors);
  if (fieldErrors.length > 0) {
    parts.push(`(${fieldErrors})`);
  }
  const detail = redactText(parts.join(": "), { secrets: [apiKey] });
  if (detail.length <= MAX_ERROR_DETAIL_LENGTH) {
    return detail;
  }
  return `${detail.slice(0, MAX_ERROR_DETAIL_LENGTH - 3)}...`;
}

function buildSuccessSummary(actionId: string, data: unknown): string {
  const items =
    isPlainRecord(data) && Array.isArray(data.data) ? data.data : data;
  if (!Array.isArray(items)) {
    return `WorkOS ${actionId} succeeded`;
  }
  const noun = items.length === 1 ? "item" : "items";
  return `WorkOS ${actionId} returned ${String(items.length)} ${noun}`;
}

interface PreparedCall {
  url: string;
  init: RequestInit & { method: string; signal: AbortSignal };
  apiKey: string;
}

function buildCall(
  context: DesktopPluginCodeActionContext,
  request: PreparedRequest,
): PreparedCall {
  const apiKey = readHeaderValue(context.auth.apiKey, "apiKey");
  const url = buildRequestUrl(request.path, request.query);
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
  const deadline = checkOperationDeadline(context.operation);
  if (deadline !== undefined) {
    const cancelled = deadline.kind === "cancelled";
    throw new Error(cancelled ? STEP_CANCELLED : STEP_EXPIRED);
  }
  const { signal } = deadlineSignal(context.operation, DEFAULT_HTTP_TIMEOUT_MS);
  return {
    url,
    apiKey,
    init: {
      method: request.method,
      headers,
      body:
        request.body === undefined ? undefined : JSON.stringify(request.body),
      signal,
      redirect: "manual",
    },
  };
}

function prepareCall(
  context: DesktopPluginCodeActionContext,
  action: WorkosActionSpec,
): PreparedCall {
  try {
    return buildCall(context, action.prepare(context.input));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `WorkOS ${action.id} was refused: ${reason}. Nothing was sent to WorkOS.`,
      { cause: error },
    );
  }
}

function describeTransportFailure(
  context: DesktopPluginCodeActionContext,
  action: WorkosActionSpec,
  call: PreparedCall,
  error: unknown,
): string {
  let reason = "could not reach api.workos.com";
  if (error instanceof PluginHttpBodyLimitError) {
    reason = `answered with a body larger than ${String(error.maxBytes)} bytes`;
  } else if (context.operation?.signal?.aborted === true) {
    reason = "was cancelled";
  } else if (call.init.signal.aborted) {
    reason = "timed out";
  }
  const outcome =
    call.init.method === "GET" ? "Nothing was changed." : WRITE_OUTCOME;
  return `WorkOS ${action.id} ${reason}. ${outcome}`;
}

async function executeWorkosRequest(
  context: DesktopPluginCodeActionContext,
  action: WorkosActionSpec,
): Promise<DesktopPluginCodeActionHandlerResult> {
  const call = prepareCall(context, action);
  let response: Response;
  let text: string;
  try {
    response = await fetch(call.url, call.init);
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      return pluginError(
        response.status,
        `WorkOS ${action.id} answered with a redirect (HTTP ${String(response.status)}). BitSentry does not follow redirects from WorkOS.`,
      );
    }
    text = await readBoundedText(
      response,
      DEFAULT_MAX_BODY_BYTES,
      call.init.signal,
    );
  } catch (error) {
    throw new Error(describeTransportFailure(context, action, call, error), {
      cause: error,
    });
  }
  const { status } = response;

  if (!response.ok) {
    const detail = extractErrorDetail(text, call.apiKey);
    const prefix = `WorkOS ${action.id} failed (HTTP ${String(status)})`;
    const summary = detail.length > 0 ? `${prefix}: ${detail}` : prefix;
    if (status === 429) {
      const retryAfter = response.headers.get("retry-after");
      return pluginError(status, summary, { retryAfter });
    }
    return pluginError(status, summary);
  }

  if (text.trim().length === 0) {
    return pluginSuccess(buildSuccessSummary(action.id, null), null, status);
  }
  const parsed = parseJsonSafely(text);
  if (!parsed.ok) {
    return pluginSuccess(
      `WorkOS ${action.id} succeeded, but its response was not JSON`,
      null,
      status,
    );
  }
  return pluginSuccess(
    buildSuccessSummary(action.id, parsed.value),
    parsed.value,
    status,
  );
}

const plugin: DesktopCodePlugin = {
  type: "data_source",
  id: "workos",
  name: "WorkOS",
  version: "0.1.0",
  description:
    "Manage WorkOS organizations, users, memberships, invitations, SSO, Directory Sync, Audit Logs, and Admin Portal links.",
  auth: {
    fields: [
      {
        key: "apiKey",
        label: "WorkOS API key",
        placeholder: "sk_...",
        type: "string",
        required: true,
        secret: true,
      },
    ],
  },
  actions: ALL_ACTION_SPECS.map((spec) => ({
    id: spec.id,
    title: spec.title,
    description: spec.description,
    riskLevel: spec.riskLevel,
    fields: spec.fields,
    execute: (context) => executeWorkosRequest(context, spec),
  })),
};

export { plugin };
export default plugin;
