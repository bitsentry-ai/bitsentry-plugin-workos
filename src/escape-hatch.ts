import { isPlainRecord } from "@bitsentry/plugin-sdk/parsers";
import { pluginField } from "@bitsentry/plugin-sdk/runtime";

import {
  HTTP_METHODS,
  IDEMPOTENCY_KEY,
  assertNoPasswordFields,
  decodePath,
  isJsonSerializable,
  readApiPath,
  readEnum,
  readQueryJson,
  readString,
  requireConfirm,
  type WorkosActionSpec,
} from "./input";

const API_GET_REFUSED_PREFIXES = [
  "/vault/",
  "/user_management/password_reset",
  "/user_management/magic_auth",
  "/user_management/email_verification",
  "/user_management/sessions/logout",
] as const;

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

function readReadOnlyApiPath(input: Record<string, unknown>): string {
  const path = readApiPath(input);
  const normalized = decodePath(path).toLowerCase();
  if (
    API_GET_REFUSED_PREFIXES.some((prefix) => normalized.startsWith(prefix))
  ) {
    throw new Error(
      `${path} can return secrets or end sessions; use api_request, which needs write approval`,
    );
  }
  return path;
}

export const ESCAPE_HATCH_ACTIONS: readonly WorkosActionSpec[] = [
  {
    id: "api_get",
    title: "WorkOS API GET",
    description:
      "Send a read-only GET request to a relative WorkOS API path. Vault, password reset, magic auth, email verification and logout paths are refused because they return secrets or end sessions.",
    riskLevel: "read",
    fields: [PATH_FIELD, QUERY_FIELD],
    prepare(input) {
      return {
        method: "GET",
        path: readReadOnlyApiPath(input),
        query: readQueryJson(input),
      };
    },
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
      const method = readEnum(input, "method", HTTP_METHODS, true);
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
