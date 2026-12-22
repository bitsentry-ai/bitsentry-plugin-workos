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
import {
  isPlainRecord,
  readOptionalString,
  readRecordArray,
  readString,
} from "@bitsentry/plugin-sdk/parsers";
import {
  pluginError,
  pluginField,
  pluginSuccess,
} from "@bitsentry/plugin-sdk/runtime";

import { ALL_ACTION_SPECS } from "./actions";
import { isQueryPrimitive, type WorkosActionSpec } from "./input";

const WORKOS_API_BASE = "https://api.workos.com";
const MAX_ERROR_DETAIL_LENGTH = 300;
const STEP_CANCELLED = "the step was cancelled";
const STEP_EXPIRED = "the step's time limit has already passed";
const WRITE_OUTCOME =
  "WorkOS may have applied the change. Check its current state before you retry.";
const HEADER_VALUE_PATTERN = /^[!-~]+$/;

function readHeaderValue(value: unknown, key: string): string {
  const trimmed = readOptionalString(value);
  if (trimmed === undefined) {
    throw new Error(`${key} must be a non-empty string`);
  }
  if (!HEADER_VALUE_PATTERN.test(trimmed)) {
    throw new Error(
      `${key} must use only printable ASCII characters without spaces`,
    );
  }
  return trimmed;
}

function buildRequestUrl(
  path: string,
  query?: Record<string, unknown>,
): string {
  const url = new URL(path, WORKOS_API_BASE);
  if (url.origin !== WORKOS_API_BASE) {
    throw new Error("path must resolve to https://api.workos.com");
  }
  if (query !== undefined) {
    for (const [key, value] of Object.entries(query)) {
      const items: unknown[] = Array.isArray(value) ? value : [value];
      const text = items
        .filter((item) => isQueryPrimitive(item))
        .map(String)
        .join(",");
      if (text.length > 0) {
        url.searchParams.set(key, text);
      }
    }
  }
  return url.toString();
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
  const fields = readRecordArray(body.errors)
    .map((entry) => {
      const field = readString(entry.field);
      const detail = readString(entry.code) || readString(entry.message);
      return field.length > 0 ? `${field} ${detail}` : detail;
    })
    .filter((text) => text.length > 0)
    .join(", ");
  const parts = [
    code,
    message === code ? "" : message,
    fields.length > 0 ? `(${fields})` : "",
  ].filter((part) => part.length > 0);
  if (parts.length === 0) {
    return "";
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

function resolveSignal(
  operation: DesktopPluginCodeActionContext["operation"],
): AbortSignal {
  if (checkOperationDeadline(operation) === undefined) {
    const { signal, remainingMs } = deadlineSignal(
      operation,
      DEFAULT_HTTP_TIMEOUT_MS,
    );
    if (remainingMs > 0 && !signal.aborted) {
      return signal;
    }
  }
  const cancelled = operation?.signal?.aborted === true;
  throw new Error(cancelled ? STEP_CANCELLED : STEP_EXPIRED);
}

function prepareCall(
  context: DesktopPluginCodeActionContext,
  actionId: string,
  prepare: WorkosActionSpec["prepare"],
): PreparedCall {
  try {
    const request = prepare(context.input);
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
    return {
      url,
      apiKey,
      init: {
        method: request.method,
        headers,
        body:
          request.body === undefined ? undefined : JSON.stringify(request.body),
        signal: resolveSignal(context.operation),
        redirect: "manual",
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `WorkOS ${actionId} was refused: ${reason}. Nothing was sent to WorkOS.`,
      { cause: error },
    );
  }
}

function describeTransportFailure(
  context: DesktopPluginCodeActionContext,
  actionId: string,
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
  return `WorkOS ${actionId} ${reason}. ${outcome}`;
}

async function executeWorkosRequest(
  context: DesktopPluginCodeActionContext,
  actionId: string,
  prepare: WorkosActionSpec["prepare"],
): Promise<DesktopPluginCodeActionHandlerResult> {
  const call = prepareCall(context, actionId, prepare);
  let response: Response;
  let text: string;
  try {
    response = await fetch(call.url, call.init);
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      return pluginError(
        response.status,
        `WorkOS ${actionId} answered with a redirect (HTTP ${String(response.status)}). BitSentry does not follow redirects from WorkOS.`,
      );
    }
    text = await readBoundedText(
      response,
      DEFAULT_MAX_BODY_BYTES,
      call.init.signal,
    );
  } catch (error) {
    throw new Error(describeTransportFailure(context, actionId, call, error), {
      cause: error,
    });
  }
  const { status } = response;

  if (!response.ok) {
    const detail = extractErrorDetail(text, call.apiKey);
    const prefix = `WorkOS ${actionId} failed (HTTP ${String(status)})`;
    const summary = detail.length > 0 ? `${prefix}: ${detail}` : prefix;
    if (status === 429) {
      return pluginError(status, summary, {
        retryAfter: response.headers.get("retry-after"),
      });
    }
    return pluginError(status, summary);
  }

  const empty = text.trim().length === 0;
  const parsed = empty ? { ok: true, value: null } : parseJsonSafely(text);
  if (!parsed.ok) {
    return pluginSuccess(
      `WorkOS ${actionId} succeeded, but its response was not JSON`,
      null,
      status,
    );
  }
  return pluginSuccess(
    buildSuccessSummary(actionId, parsed.value),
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
      pluginField("apiKey", "WorkOS API key", {
        placeholder: "sk_...",
        required: true,
        secret: true,
      }),
    ],
  },
  actions: ALL_ACTION_SPECS.map(({ prepare, ...meta }) => ({
    ...meta,
    execute: (context) => executeWorkosRequest(context, meta.id, prepare),
  })),
};

export { plugin };
export default plugin;
