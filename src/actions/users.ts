import {
  CONFIRM_DELETE_FIELD,
  PAGINATION_FIELDS,
  booleanField,
  jsonField,
  omitUndefined,
  readOptionalBoolean,
  readOptionalMetadata,
  readOptionalString,
  readPagination,
  readPathParam,
  readRequiredString,
  requireConfirm,
  stringField,
  assertNoPasswordFields,
} from "../input";
import type { WorkosActionSpec } from "../types";

export const USER_ACTIONS: readonly WorkosActionSpec[] = [
  {
    id: "list_users",
    title: "List users",
    description:
      "List WorkOS users filtered by email or organization membership.",
    riskLevel: "read",
    fields: [
      stringField("email", "Email"),
      stringField("organization_id", "Organization ID", {
        placeholder: "org_...",
      }),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      return {
        method: "GET",
        path: "/user_management/users",
        query: {
          email: readOptionalString(input, "email"),
          organization_id: readOptionalString(input, "organization_id"),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_user",
    title: "Get user",
    description: "Fetch a WorkOS user by ID.",
    riskLevel: "read",
    fields: [
      stringField("user_id", "User ID", {
        required: true,
        placeholder: "user_...",
      }),
    ],
    prepare(input) {
      const userId = readPathParam(input, "user_id");
      return {
        method: "GET",
        path: `/user_management/users/${userId}`,
      };
    },
  },
  {
    id: "get_user_by_external_id",
    title: "Get user by external ID",
    description: "Fetch a WorkOS user using their external identifier.",
    riskLevel: "read",
    fields: [
      stringField("external_id", "External ID", {
        required: true,
      }),
    ],
    prepare(input) {
      const externalId = readPathParam(input, "external_id");
      return {
        method: "GET",
        path: `/user_management/users/external_id/${externalId}`,
      };
    },
  },
  {
    id: "create_user",
    title: "Create user",
    description: "Create a WorkOS user without setting a plaintext password.",
    riskLevel: "write",
    fields: [
      stringField("email", "Email", { required: true }),
      stringField("first_name", "First name"),
      stringField("last_name", "Last name"),
      booleanField("email_verified", "Email verified"),
      stringField("external_id", "External ID"),
      jsonField("metadata", "Metadata", {
        description: "Optional JSON object of string key/value pairs.",
      }),
    ],
    prepare(input) {
      assertNoPasswordFields(input);
      const body = omitUndefined({
        email: readRequiredString(input, "email"),
        first_name: readOptionalString(input, "first_name"),
        last_name: readOptionalString(input, "last_name"),
        email_verified: readOptionalBoolean(input, "email_verified"),
        external_id: readOptionalString(input, "external_id"),
        metadata: readOptionalMetadata(input, "metadata"),
      });
      return {
        method: "POST",
        path: "/user_management/users",
        body,
      };
    },
  },
  {
    id: "update_user",
    title: "Update user",
    description: "Update fields on an existing WorkOS user.",
    riskLevel: "write",
    fields: [
      stringField("user_id", "User ID", {
        required: true,
        placeholder: "user_...",
      }),
      stringField("email", "Email"),
      stringField("first_name", "First name"),
      stringField("last_name", "Last name"),
      booleanField("email_verified", "Email verified"),
      stringField("external_id", "External ID"),
      stringField("locale", "Locale"),
      jsonField("metadata", "Metadata", {
        description:
          "Optional JSON object of string values (use null to remove a key).",
      }),
    ],
    prepare(input) {
      assertNoPasswordFields(input);
      const userId = readPathParam(input, "user_id");
      const body = omitUndefined({
        email: readOptionalString(input, "email"),
        first_name: readOptionalString(input, "first_name"),
        last_name: readOptionalString(input, "last_name"),
        email_verified: readOptionalBoolean(input, "email_verified"),
        external_id: readOptionalString(input, "external_id"),
        locale: readOptionalString(input, "locale"),
        metadata: readOptionalMetadata(input, "metadata", true),
      });
      if (Object.keys(body).length === 0) {
        throw new Error("Provide at least one field to update on the user");
      }
      return {
        method: "PUT",
        path: `/user_management/users/${userId}`,
        body,
      };
    },
  },
  {
    id: "delete_user",
    title: "Delete user",
    description: "Permanently delete a WorkOS user.",
    riskLevel: "write",
    fields: [
      stringField("user_id", "User ID", {
        required: true,
        placeholder: "user_...",
      }),
      CONFIRM_DELETE_FIELD,
    ],
    prepare(input) {
      requireConfirm(input, "delete a user");
      const userId = readPathParam(input, "user_id");
      return {
        method: "DELETE",
        path: `/user_management/users/${userId}`,
      };
    },
  },
  {
    id: "list_user_identities",
    title: "List user identities",
    description: "List linked OAuth identities for a WorkOS user.",
    riskLevel: "read",
    fields: [
      stringField("user_id", "User ID", {
        required: true,
        placeholder: "user_...",
      }),
    ],
    prepare(input) {
      const userId = readPathParam(input, "user_id");
      return {
        method: "GET",
        path: `/user_management/users/${userId}/identities`,
      };
    },
  },
  {
    id: "list_user_sessions",
    title: "List user sessions",
    description: "List active sessions for a WorkOS user.",
    riskLevel: "read",
    fields: [
      stringField("user_id", "User ID", {
        required: true,
        placeholder: "user_...",
      }),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      const userId = readPathParam(input, "user_id");
      return {
        method: "GET",
        path: `/user_management/users/${userId}/sessions`,
        query: readPagination(input),
      };
    },
  },
  {
    id: "revoke_session",
    title: "Revoke session",
    description: "Revoke an active WorkOS user session.",
    riskLevel: "write",
    fields: [
      stringField("session_id", "Session ID", {
        required: true,
        placeholder: "session_...",
      }),
    ],
    prepare(input) {
      return {
        method: "POST",
        path: "/user_management/sessions/revoke",
        body: {
          session_id: readRequiredString(input, "session_id"),
        },
      };
    },
  },
];
