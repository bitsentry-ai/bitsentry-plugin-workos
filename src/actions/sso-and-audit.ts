import {
  CONFIRM_DELETE_FIELD,
  IDEMPOTENCY_KEY_FIELD,
  PAGINATION_FIELDS,
  integerField,
  jsonField,
  omitUndefined,
  readOptionalEnum,
  readOptionalInteger,
  readOptionalJsonObject,
  readOptionalString,
  readOptionalStringArray,
  readPagination,
  readPathParam,
  readRequiredJsonObject,
  readRequiredString,
  readRequiredStringArray,
  requireConfirm,
  stringArrayField,
  stringField,
} from "../input";
import type { WorkosActionSpec } from "../types";

const CONNECTION_STATES = ["active", "inactive", "validating"] as const;

const PORTAL_INTENTS = [
  "sso",
  "dsync",
  "audit_logs",
  "log_streams",
  "domain_verification",
  "certificate_renewal",
  "bring_your_own_key",
] as const;

export const SSO_AND_AUDIT_ACTIONS: readonly WorkosActionSpec[] = [
  {
    id: "list_connections",
    title: "List SSO connections",
    description: "List WorkOS SSO connections.",
    riskLevel: "read",
    fields: [
      stringField("connection_type", "Connection type"),
      stringField("domain", "Domain"),
      stringField("organization_id", "Organization ID", {
        placeholder: "org_...",
      }),
      stringField("state", "State", {
        enumValues: CONNECTION_STATES,
      }),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      return {
        method: "GET",
        path: "/connections",
        query: {
          connection_type: readOptionalString(input, "connection_type"),
          domain: readOptionalString(input, "domain"),
          organization_id: readOptionalString(input, "organization_id"),
          state: readOptionalEnum(input, "state", CONNECTION_STATES),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_connection",
    title: "Get SSO connection",
    description: "Fetch a WorkOS SSO connection by ID.",
    riskLevel: "read",
    fields: [
      stringField("id", "Connection ID", {
        required: true,
        placeholder: "conn_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "GET",
        path: `/connections/${id}`,
      };
    },
  },
  {
    id: "delete_connection",
    title: "Delete SSO connection",
    description: "Permanently delete a WorkOS SSO connection.",
    riskLevel: "write",
    fields: [
      stringField("id", "Connection ID", {
        required: true,
        placeholder: "conn_...",
      }),
      CONFIRM_DELETE_FIELD,
    ],
    prepare(input) {
      requireConfirm(input, "delete an SSO connection");
      const id = readPathParam(input, "id");
      return {
        method: "DELETE",
        path: `/connections/${id}`,
      };
    },
  },
  {
    id: "create_audit_log_event",
    title: "Create audit log event",
    description: "Send an audit log event for an organization.",
    riskLevel: "write",
    fields: [
      stringField("organization_id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      jsonField("event", "Event payload", {
        required: true,
        description:
          "Audit log event object (action, occurred_at, actor, targets, context, optional version and metadata).",
      }),
      IDEMPOTENCY_KEY_FIELD,
    ],
    prepare(input) {
      return {
        method: "POST",
        path: "/audit_logs/events",
        body: {
          organization_id: readRequiredString(input, "organization_id"),
          event: readRequiredJsonObject(input, "event"),
        },
        idempotencyKey: readOptionalString(input, "idempotency_key"),
      };
    },
  },
  {
    id: "create_audit_log_export",
    title: "Create audit log export",
    description: "Start an audit log CSV export for an organization.",
    riskLevel: "write",
    fields: [
      stringField("organization_id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      stringField("range_start", "Range start", {
        required: true,
        placeholder: "2026-01-01T00:00:00Z",
        description: "ISO 8601 start timestamp.",
      }),
      stringField("range_end", "Range end", {
        required: true,
        placeholder: "2026-01-31T23:59:59Z",
        description: "ISO 8601 end timestamp.",
      }),
      stringArrayField("actions", "Actions", {
        description: "Optional list of action names to include.",
      }),
      stringArrayField("actor_names", "Actor names", {
        description: "Optional list of actor names to include.",
      }),
      stringArrayField("actor_ids", "Actor IDs", {
        description: "Optional list of actor IDs to include.",
      }),
      stringArrayField("targets", "Target types", {
        description: "Optional list of target types to include.",
      }),
    ],
    prepare(input) {
      return {
        method: "POST",
        path: "/audit_logs/exports",
        body: omitUndefined({
          organization_id: readRequiredString(input, "organization_id"),
          range_start: readRequiredString(input, "range_start"),
          range_end: readRequiredString(input, "range_end"),
          actions: readOptionalStringArray(input, "actions"),
          actor_names: readOptionalStringArray(input, "actor_names"),
          actor_ids: readOptionalStringArray(input, "actor_ids"),
          targets: readOptionalStringArray(input, "targets"),
        }),
      };
    },
  },
  {
    id: "get_audit_log_export",
    title: "Get audit log export",
    description: "Fetch the state and download URL of an audit log export.",
    riskLevel: "read",
    fields: [
      stringField("id", "Audit log export ID", {
        required: true,
        placeholder: "audit_log_export_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "GET",
        path: `/audit_logs/exports/${id}`,
      };
    },
  },
  {
    id: "list_events",
    title: "List events",
    description: "List WorkOS events for the environment.",
    riskLevel: "read",
    fields: [
      stringArrayField("events", "Event types", {
        required: true,
        description:
          "One or more WorkOS event names to return, such as user.created.",
      }),
      stringField("organization_id", "Organization ID", {
        placeholder: "org_...",
      }),
      stringField("range_start", "Range start", {
        description: "Optional ISO 8601 start timestamp.",
      }),
      stringField("range_end", "Range end", {
        description: "Optional ISO 8601 end timestamp.",
      }),
      integerField("limit", "Limit", {
        description: "Maximum number of events to return (1 to 100).",
      }),
      stringField("after", "After cursor", {
        description: "Event ID cursor for the next page.",
      }),
    ],
    prepare(input) {
      return {
        method: "GET",
        path: "/events",
        query: {
          events: readRequiredStringArray(input, "events"),
          organization_id: readOptionalString(input, "organization_id"),
          range_start: readOptionalString(input, "range_start"),
          range_end: readOptionalString(input, "range_end"),
          limit: readOptionalInteger(input, "limit", 1, 100),
          after: readOptionalString(input, "after"),
        },
      };
    },
  },
  {
    id: "generate_portal_link",
    title: "Generate Admin Portal link",
    description:
      "Generate an ephemeral WorkOS Admin Portal link for an organization.",
    riskLevel: "write",
    fields: [
      stringField("organization", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      stringField("intent", "Intent", {
        enumValues: PORTAL_INTENTS,
      }),
      stringField("return_url", "Return URL"),
      stringField("success_url", "Success URL"),
      jsonField("intent_options", "Intent options", {
        description: "Optional JSON object with intent-specific configuration.",
      }),
      stringArrayField("it_contact_emails", "IT contact emails", {
        description: "Optional list of up to 20 IT contact email addresses.",
      }),
      stringField("external_user_id", "External user ID", {
        description:
          "Optional application user ID so the link can later be revoked.",
      }),
    ],
    prepare(input) {
      return {
        method: "POST",
        path: "/portal/generate_link",
        body: omitUndefined({
          organization: readRequiredString(input, "organization"),
          intent: readOptionalEnum(input, "intent", PORTAL_INTENTS),
          return_url: readOptionalString(input, "return_url"),
          success_url: readOptionalString(input, "success_url"),
          intent_options: readOptionalJsonObject(input, "intent_options"),
          it_contact_emails: readOptionalStringArray(
            input,
            "it_contact_emails",
          ),
          external_user_id: readOptionalString(input, "external_user_id"),
        }),
      };
    },
  },
];
