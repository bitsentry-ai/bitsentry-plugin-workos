import {
  IDEMPOTENCY_KEY_FIELD,
  assertNoPasswordFields,
  isPlainObject,
  booleanField,
  isJsonSerializable,
  jsonField,
  readApiPath,
  readOptionalQueryJson,
  readOptionalString,
  readRequiredEnum,
  requireConfirm,
  stringField,
} from "../input";
import type { HttpMethod, WorkosActionSpec } from "../types";

const ALLOWED_METHODS: readonly HttpMethod[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
];

const API_GET_REFUSED_PREFIXES = [
  "/vault/",
  "/user_management/password_reset",
  "/user_management/magic_auth",
  "/user_management/email_verification",
  "/user_management/sessions/logout",
] as const;

function readOptionalBody(input: Record<string, unknown>): unknown {
  const body = input.body;
  if (body === undefined) {
    return undefined;
  }
  if (!isJsonSerializable(body)) {
    throw new Error("body must be JSON-serializable");
  }
  if (isPlainObject(body)) {
    assertNoPasswordFields(body);
  }
  return body;
}

function readReadOnlyApiPath(input: Record<string, unknown>): string {
  const path = readApiPath(input);
  let normalized: string;
  try {
    normalized = decodeURIComponent(path).toLowerCase();
  } catch {
    throw new Error("path has invalid percent-encoding");
  }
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
    fields: [
      stringField("path", "API path", {
        required: true,
        placeholder: "/organizations",
        description:
          'Relative path starting with "/". Do not include query strings or hostnames.',
      }),
      jsonField("query", "Query parameters", {
        description:
          "Optional JSON object of string, number, boolean, or primitive array values.",
      }),
    ],
    prepare(input) {
      return {
        method: "GET",
        path: readReadOnlyApiPath(input),
        query: readOptionalQueryJson(input),
      };
    },
  },
  {
    id: "api_request",
    title: "WorkOS API request",
    description: "Send a custom HTTP request to any relative WorkOS API path.",
    riskLevel: "write",
    fields: [
      stringField("method", "HTTP method", {
        required: true,
        enumValues: ALLOWED_METHODS,
      }),
      stringField("path", "API path", {
        required: true,
        placeholder: "/organizations",
        description:
          'Relative path starting with "/". Do not include query strings or hostnames.',
      }),
      jsonField("query", "Query parameters", {
        description:
          "Optional JSON object of string, number, boolean, or primitive array values.",
      }),
      jsonField("body", "Request body", {
        description: "Optional JSON payload for POST, PUT, PATCH, or DELETE.",
      }),
      IDEMPOTENCY_KEY_FIELD,
      booleanField("confirm", "Confirm deletion", {
        description: "Must be true when method is DELETE.",
      }),
    ],
    prepare(input) {
      const method = readRequiredEnum(input, "method", ALLOWED_METHODS);
      if (method === "DELETE") {
        requireConfirm(input, "send a DELETE request");
      }
      const path = readApiPath(input);
      const query = readOptionalQueryJson(input);
      const body = readOptionalBody(input);
      if (method === "GET" && body !== undefined) {
        throw new Error("body is not allowed for GET requests");
      }
      return {
        method,
        path,
        query,
        body,
        idempotencyKey: readOptionalString(input, "idempotency_key"),
      };
    },
  },
];
