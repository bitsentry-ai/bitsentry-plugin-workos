import { isPlainRecord } from "@bitsentry/plugin-sdk/parsers";
import { pluginField } from "@bitsentry/plugin-sdk/runtime";

import {
  HTTP_METHODS,
  IDEMPOTENCY_KEY,
  assertNoPasswordFields,
  isJsonSerializable,
  isQueryPrimitive,
  readString,
  requireConfirm,
  requireEnum,
  type WorkosActionSpec,
} from "./input";

const API_GET_REFUSED_PREFIXES = [
  "/vault/",
  "/user_management/password_reset",
  "/user_management/magic_auth",
  "/user_management/email_verification",
  "/user_management/sessions/logout",
] as const;

const WHITESPACE_OR_CONTROL_PATTERN = /[\s\p{Cc}]/u;

const PATH_FIELD = pluginField("path", "API path", {
  required: true,
  placeholder: "/organizations",
  description:
    'Relative path starting with "/". Do not include query strings or hostnames.',
});

const QUERY_FIELD = pluginField("query", "Query parameters", {
  type: "json",
  description:
    "Optional JSON object of string, number, boolean, or primitive array values.",
});

const RAW_PATH_CHECKS: readonly [(raw: string) => boolean, string][] = [
  [(raw) => !raw.startsWith("/"), 'path must start with a single "/"'],
  [
    (raw) => raw.includes("//") || raw.includes("://") || raw.includes("\\"),
    'path must be a relative path without "//" or a scheme',
  ],
  [
    (raw) => raw.includes("?") || raw.includes("#"),
    'path must not contain "?" or "#"; pass query parameters in the query field',
  ],
  [
    (raw) => WHITESPACE_OR_CONTROL_PATTERN.test(raw),
    "path must not contain whitespace or control characters",
  ],
];

function readApiPath(input: Record<string, unknown>, readOnly = false): string {
  const raw = input.path;
  if (typeof raw !== "string" || raw.length === 0) {
    throw new Error('path must be a non-empty string starting with "/"');
  }
  for (const [invalid, message] of RAW_PATH_CHECKS) {
    if (invalid(raw)) {
      throw new Error(message);
    }
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new Error("path has invalid percent-encoding");
  }
  if (decoded.includes("//") || decoded.includes("\\")) {
    throw new Error('path must not contain "//" or "\\" once decoded');
  }
  if (
    decoded.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error('path must not contain "." or ".." segments');
  }
  const lower = decoded.toLowerCase();
  if (
    readOnly &&
    API_GET_REFUSED_PREFIXES.some((prefix) => lower.startsWith(prefix))
  ) {
    throw new Error(
      `${raw} can return secrets or end sessions; use api_request, which needs write approval`,
    );
  }
  return raw;
}

function isQueryValue(value: unknown): boolean {
  if (value === undefined || isQueryPrimitive(value)) {
    return true;
  }
  if (!Array.isArray(value)) {
    return false;
  }
  for (const item of value) {
    if (!isQueryPrimitive(item)) {
      return false;
    }
  }
  return true;
}

function readQueryJson(
  input: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const raw = input.query;
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new Error("query must be a JSON object");
  }
  for (const [key, value] of Object.entries(raw)) {
    if (!isQueryValue(value)) {
      throw new Error(
        `query.${key} must be a string, number, boolean, or array of those`,
      );
    }
  }
  return raw;
}

function readOptionalBody(input: Record<string, unknown>): unknown {
  const body = input.body;
  if (body === undefined) {
    return undefined;
  }
  if (!isJsonSerializable(body)) {
    throw new Error("body must be JSON-serializable");
  }
  if (isPlainRecord(body)) {
    assertNoPasswordFields(body);
  }
  return body;
}

export const ESCAPE_HATCH_ACTIONS: readonly WorkosActionSpec[] = [
  {
    id: "api_get",
    title: "WorkOS API GET",
    description:
      "Send a read-only GET request to a relative WorkOS API path. Vault, password reset, magic auth, email verification and logout paths are refused because they return secrets or end sessions.",
    riskLevel: "read",
    fields: [PATH_FIELD, QUERY_FIELD],
    prepare: (input) => ({
      method: "GET",
      path: readApiPath(input, true),
      query: readQueryJson(input),
    }),
  },
  {
    id: "api_request",
    title: "WorkOS API request",
    description: "Send a custom HTTP request to any relative WorkOS API path.",
    riskLevel: "write",
    fields: [
      pluginField("method", "HTTP method", {
        required: true,
        enumValues: [...HTTP_METHODS],
      }),
      PATH_FIELD,
      QUERY_FIELD,
      pluginField("body", "Request body", {
        type: "json",
        description: "Optional JSON payload for POST, PUT, PATCH, or DELETE.",
      }),
      IDEMPOTENCY_KEY.field,
      pluginField("confirm", "Confirm deletion", {
        type: "boolean",
        description: "Must be true when method is DELETE.",
      }),
    ],
    prepare(input) {
      const method = requireEnum(input, "method", HTTP_METHODS);
      if (method === "DELETE") {
        requireConfirm(input, "send a DELETE request");
      }
      const path = readApiPath(input);
      const query = readQueryJson(input);
      const body = readOptionalBody(input);
      if (method === "GET" && body !== undefined) {
        throw new Error("body is not allowed for GET requests");
      }
      return {
        method,
        path,
        query,
        body,
        idempotencyKey: readString(input, "idempotency_key"),
      };
    },
  },
];
