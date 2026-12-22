import { ESCAPE_HATCH_ACTIONS } from "./escape-hatch";
import {
  DOMAIN_DATA,
  IDEMPOTENCY_KEY,
  METADATA_CREATE,
  METADATA_UPDATE,
  PAGINATION,
  action,
  bool,
  int,
  jsonObject,
  readString,
  readStringArray,
  req,
  str,
  strs,
  type WorkosActionSpec,
} from "./input";

const MEMBERSHIP_STATUSES = ["active", "inactive", "pending"] as const;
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

const ORG_ID = req("id", "org_...", "Organization ID");
const ORG_DOMAIN_ID = req("id", "org_domain_...", "Organization domain ID");
const USER_ID = req("user_id", "user_...");
const MEMBERSHIP_ID = req("id", "om_...", "Organization membership ID");
const INVITATION_ID = req("id", "invitation_...", "Invitation ID");
const DIRECTORY_ID = req("id", "directory_...", "Directory ID");
const DIRECTORY_PATH_ID = req("directory_id", "directory_...");
const CONNECTION_ID = req("id", "conn_...", "Connection ID");
const EXTERNAL_ID = req("external_id");
const REQUIRED_EMAIL = req("email");
const USER_PROFILE = [
  "first_name",
  "last_name",
  bool("email_verified"),
  "external_id",
];
const ORG_FILTER = str("organization_id", { placeholder: "org_..." });
const REQUIRED_ORG = req("organization_id", "org_...");
const ROLE_SLUG = str("role_slug", "Single role slug to assign.");
const ROLE_SLUGS = strs(
  "role_slugs",
  "Multiple role slugs to assign (do not combine with role_slug).",
);

function checkRoles(input: Record<string, unknown>): void {
  const roleSlug = readString(input, "role_slug");
  const roleSlugs = readStringArray(input, "role_slugs");
  if (roleSlugs?.length === 0) {
    throw new Error("role_slugs must list at least one role slug");
  }
  if (roleSlug !== undefined && roleSlugs !== undefined) {
    throw new Error("Provide either role_slug or role_slugs, not both");
  }
}

export const ALL_ACTION_SPECS: readonly WorkosActionSpec[] = [
  action(
    "list_organizations",
    "GET /organizations",
    "List WorkOS organizations with optional domain filters.",
    [
      strs(
        "domains",
        "Filter organizations that match any of these domain names.",
      ),
      ...PAGINATION,
    ],
  ),
  action(
    "get_organization",
    "GET /organizations/{id}",
    "Fetch a WorkOS organization by ID.",
    [ORG_ID],
  ),
  action(
    "get_organization_by_external_id",
    "GET /organizations/external_id/{external_id}",
    "Fetch a WorkOS organization using its external identifier.",
    [EXTERNAL_ID],
  ),
  action(
    "create_organization",
    "POST /organizations",
    "Create a new WorkOS organization.",
    [req("name"), DOMAIN_DATA, "external_id", METADATA_CREATE, IDEMPOTENCY_KEY],
  ),
  action(
    "update_organization",
    "PUT /organizations/{id}",
    "Update fields on an existing WorkOS organization.",
    [
      ORG_ID,
      "name",
      DOMAIN_DATA,
      "stripe_customer_id",
      "external_id",
      METADATA_UPDATE,
    ],
    { requireAny: "Provide at least one field to update on the organization" },
  ),
  action(
    "delete_organization",
    "DELETE /organizations/{id}",
    "Permanently delete a WorkOS organization.",
    [ORG_ID],
    { confirm: "delete an organization" },
  ),
  action(
    "create_organization_domain",
    "POST /organization_domains",
    "Add a domain to an existing WorkOS organization.",
    [REQUIRED_ORG, req("domain", "example.com")],
  ),
  action(
    "get_organization_domain",
    "GET /organization_domains/{id}",
    "Fetch an organization domain by ID.",
    [ORG_DOMAIN_ID],
  ),
  action(
    "verify_organization_domain",
    "POST /organization_domains/{id}/verify",
    "Start verification for an organization domain.",
    [ORG_DOMAIN_ID],
  ),
  action(
    "delete_organization_domain",
    "DELETE /organization_domains/{id}",
    "Permanently delete an organization domain.",
    [ORG_DOMAIN_ID],
    { confirm: "delete an organization domain" },
  ),
  action(
    "list_users",
    "GET /user_management/users",
    "List WorkOS users filtered by email or organization membership.",
    ["email", ORG_FILTER, ...PAGINATION],
  ),
  action(
    "get_user",
    "GET /user_management/users/{user_id}",
    "Fetch a WorkOS user by ID.",
    [USER_ID],
  ),
  action(
    "get_user_by_external_id",
    "GET /user_management/users/external_id/{external_id}",
    "Fetch a WorkOS user using their external identifier.",
    [EXTERNAL_ID],
  ),
  action(
    "create_user",
    "POST /user_management/users",
    "Create a WorkOS user without setting a plaintext password.",
    [REQUIRED_EMAIL, ...USER_PROFILE, METADATA_CREATE],
    { noPasswords: true },
  ),
  action(
    "update_user",
    "PUT /user_management/users/{user_id}",
    "Update fields on an existing WorkOS user.",
    [USER_ID, "email", ...USER_PROFILE, "locale", METADATA_UPDATE],
    {
      noPasswords: true,
      requireAny: "Provide at least one field to update on the user",
    },
  ),
  action(
    "delete_user",
    "DELETE /user_management/users/{user_id}",
    "Permanently delete a WorkOS user.",
    [USER_ID],
    { confirm: "delete a user" },
  ),
  action(
    "list_user_identities",
    "GET /user_management/users/{user_id}/identities",
    "List linked OAuth identities for a WorkOS user.",
    [USER_ID],
  ),
  action(
    "list_user_sessions",
    "GET /user_management/users/{user_id}/sessions",
    "List active sessions for a WorkOS user.",
    [USER_ID, ...PAGINATION],
  ),
  action(
    "revoke_session",
    "POST /user_management/sessions/revoke",
    "Revoke an active WorkOS user session.",
    [req("session_id", "session_...")],
  ),
  action(
    "list_organization_memberships",
    "GET /user_management/organization_memberships",
    "List organization memberships by user_id or organization_id (at least one required).",
    [
      str("user_id", { placeholder: "user_..." }),
      ORG_FILTER,
      strs(
        "statuses",
        'Optional filter values: "active", "inactive", or "pending". Defaults to active only.',
        MEMBERSHIP_STATUSES,
      ),
      ...PAGINATION,
    ],
    {
      check(input) {
        if (
          readString(input, "user_id") === undefined &&
          readString(input, "organization_id") === undefined
        ) {
          throw new Error("Provide at least one of user_id or organization_id");
        }
      },
    },
  ),
  action(
    "get_organization_membership",
    "GET /user_management/organization_memberships/{id}",
    "Fetch an organization membership by ID.",
    [MEMBERSHIP_ID],
  ),
  action(
    "create_organization_membership",
    "POST /user_management/organization_memberships",
    "Create an active organization membership for a user.",
    [USER_ID, REQUIRED_ORG, ROLE_SLUG, ROLE_SLUGS],
    { check: checkRoles },
  ),
  action(
    "update_organization_membership",
    "PUT /user_management/organization_memberships/{id}",
    "Update role assignments on an organization membership.",
    [MEMBERSHIP_ID, ROLE_SLUG, ROLE_SLUGS],
    {
      check: checkRoles,
      requireAny: "Provide role_slug or role_slugs to update",
    },
  ),
  action(
    "delete_organization_membership",
    "DELETE /user_management/organization_memberships/{id}",
    "Permanently delete an organization membership.",
    [MEMBERSHIP_ID],
    { confirm: "delete an organization membership" },
  ),
  action(
    "deactivate_organization_membership",
    "PUT /user_management/organization_memberships/{id}/deactivate",
    "Deactivate an active organization membership.",
    [MEMBERSHIP_ID],
  ),
  action(
    "reactivate_organization_membership",
    "PUT /user_management/organization_memberships/{id}/reactivate",
    "Reactivate an inactive organization membership.",
    [MEMBERSHIP_ID],
  ),
  action(
    "list_invitations",
    "GET /user_management/invitations",
    "List WorkOS invitations filtered by email or organization.",
    ["email", ORG_FILTER, ...PAGINATION],
  ),
  action(
    "get_invitation",
    "GET /user_management/invitations/{id}",
    "Fetch an invitation by ID.",
    [INVITATION_ID],
  ),
  action(
    "send_invitation",
    "POST /user_management/invitations",
    "Send an invitation email to join the app or an organization.",
    [
      REQUIRED_EMAIL,
      ORG_FILTER,
      int(
        "expires_in_days",
        30,
        "Number of days until the invitation expires (1 to 30).",
      ),
      str("inviter_user_id", { placeholder: "user_..." }),
      "role_slug",
      "locale",
    ],
  ),
  action(
    "revoke_invitation",
    "POST /user_management/invitations/{id}/revoke",
    "Revoke a pending invitation.",
    [INVITATION_ID],
    { noBody: true },
  ),
  action(
    "resend_invitation",
    "POST /user_management/invitations/{id}/resend",
    "Resend an email for a pending invitation.",
    [INVITATION_ID, "locale"],
  ),
  action(
    "list_organization_roles",
    "GET /authorization/organizations/{organization_id}/roles",
    "List environment and custom roles for an organization.",
    [REQUIRED_ORG],
  ),
  action(
    "list_directories",
    "GET /directories",
    "List Directory Sync directories.",
    [ORG_FILTER, str("search", "Filter directories by name."), ...PAGINATION],
  ),
  action(
    "get_directory",
    "GET /directories/{id}",
    "Fetch a Directory Sync directory by ID.",
    [DIRECTORY_ID],
  ),
  action(
    "delete_directory",
    "DELETE /directories/{id}",
    "Permanently delete a Directory Sync directory.",
    [DIRECTORY_ID],
    { confirm: "delete a directory" },
  ),
  action(
    "list_directory_users",
    "GET /directories/{directory_id}/users",
    "List users synced into a specific directory.",
    [
      DIRECTORY_PATH_ID,
      str("group", {
        label: "Directory group ID",
        placeholder: "directory_group_...",
      }),
      str("idp_id", { label: "Identity provider user ID" }),
      "email",
      ...PAGINATION,
    ],
  ),
  action(
    "get_directory_user",
    "GET /directories/{directory_id}/users/{user_id}",
    "Fetch a single user from a directory.",
    [
      DIRECTORY_PATH_ID,
      req("user_id", "directory_user_...", "Directory user ID"),
    ],
  ),
  action(
    "list_directory_groups",
    "GET /directories/{directory_id}/groups",
    "List groups synced into a specific directory.",
    [
      DIRECTORY_PATH_ID,
      str("user", {
        label: "Directory user ID",
        placeholder: "directory_user_...",
      }),
      ...PAGINATION,
    ],
  ),
  action(
    "get_directory_group",
    "GET /directories/{directory_id}/groups/{group_id}",
    "Fetch a single group from a directory.",
    [
      DIRECTORY_PATH_ID,
      req("group_id", "directory_group_...", "Directory group ID"),
    ],
  ),
  action(
    "list_connections",
    "GET /connections",
    "List WorkOS SSO connections.",
    [
      "connection_type",
      "domain",
      ORG_FILTER,
      str("state", { enumValues: CONNECTION_STATES }),
      ...PAGINATION,
    ],
    { title: "List SSO connections" },
  ),
  action(
    "get_connection",
    "GET /connections/{id}",
    "Fetch a WorkOS SSO connection by ID.",
    [CONNECTION_ID],
    { title: "Get SSO connection" },
  ),
  action(
    "delete_connection",
    "DELETE /connections/{id}",
    "Permanently delete a WorkOS SSO connection.",
    [CONNECTION_ID],
    { title: "Delete SSO connection", confirm: "delete an SSO connection" },
  ),
  action(
    "create_audit_log_event",
    "POST /audit_logs/events",
    "Send an audit log event for an organization.",
    [
      REQUIRED_ORG,
      jsonObject("event", {
        label: "Event payload",
        required: true,
        description:
          "Audit log event object (action, occurred_at, actor, targets, context, optional version and metadata).",
      }),
      IDEMPOTENCY_KEY,
    ],
  ),
  action(
    "create_audit_log_export",
    "POST /audit_logs/exports",
    "Start an audit log CSV export for an organization.",
    [
      REQUIRED_ORG,
      str("range_start", {
        required: true,
        placeholder: "2026-01-01T00:00:00Z",
        description: "ISO 8601 start timestamp.",
      }),
      str("range_end", {
        required: true,
        placeholder: "2026-01-31T23:59:59Z",
        description: "ISO 8601 end timestamp.",
      }),
      strs("actions", "Optional list of action names to include."),
      strs("actor_names", "Optional list of actor names to include."),
      strs("actor_ids", "Optional list of actor IDs to include."),
      strs("targets", {
        label: "Target types",
        description: "Optional list of target types to include.",
      }),
    ],
  ),
  action(
    "get_audit_log_export",
    "GET /audit_logs/exports/{id}",
    "Fetch the state and download URL of an audit log export.",
    [req("id", "audit_log_export_...", "Audit log export ID")],
  ),
  action(
    "list_events",
    "GET /events",
    "List WorkOS events for the environment.",
    [
      strs("events", {
        label: "Event types",
        required: true,
        description:
          "One or more WorkOS event names to return, such as user.created.",
      }),
      ORG_FILTER,
      str("range_start", "Optional ISO 8601 start timestamp."),
      str("range_end", "Optional ISO 8601 end timestamp."),
      int("limit", 100, "Maximum number of events to return (1 to 100)."),
      str("after", {
        label: "After cursor",
        description: "Event ID cursor for the next page.",
      }),
    ],
  ),
  action(
    "generate_portal_link",
    "POST /portal/generate_link",
    "Generate an ephemeral WorkOS Admin Portal link for an organization.",
    [
      req("organization", "org_...", "Organization ID"),
      str("intent", { enumValues: PORTAL_INTENTS }),
      "return_url",
      "success_url",
      jsonObject(
        "intent_options",
        "Optional JSON object with intent-specific configuration.",
      ),
      strs("it_contact_emails", {
        label: "IT contact emails",
        description: "Optional list of up to 20 IT contact email addresses.",
      }),
      str(
        "external_user_id",
        "Optional application user ID so the link can later be revoked.",
      ),
    ],
    { title: "Generate Admin Portal link" },
  ),
  ...ESCAPE_HATCH_ACTIONS,
];
