import {
  DOMAIN_DATA,
  IDEMPOTENCY_KEY,
  PAGINATION,
  bool,
  defineAction,
  id,
  int,
  jsonObject,
  metadata,
  readString,
  readStringArray,
  str,
  strs,
  type ActionDef,
  type WorkosActionSpec,
} from "./input";
import { ESCAPE_HATCH_ACTIONS } from "./escape-hatch";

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

const ORG_ID = id("id", "Organization ID", "org_...");
const ORG_DOMAIN_ID = id("id", "Organization domain ID", "org_domain_...");
const USER_ID = id("user_id", "User ID", "user_...");
const MEMBERSHIP_ID = id("id", "Organization membership ID", "om_...");
const INVITATION_ID = id("id", "Invitation ID", "invitation_...");
const DIRECTORY_ID = id("id", "Directory ID", "directory_...");
const DIRECTORY_PATH_ID = id("directory_id", "Directory ID", "directory_...");
const CONNECTION_ID = id("id", "Connection ID", "conn_...");
const EXTERNAL_ID = id("external_id", "External ID");
const EMAIL = str("email", "Email");
const ORG_FILTER = str("organization_id", "Organization ID", {
  placeholder: "org_...",
});
const REQUIRED_ORG = str("organization_id", "Organization ID", {
  required: true,
  placeholder: "org_...",
});
const USER_FILTER = str("user_id", "User ID", { placeholder: "user_..." });
const LOCALE = str("locale", "Locale");
const ROLE_SLUG = str("role_slug", "Role slug", {
  description: "Single role slug to assign.",
});
const ROLE_SLUGS = strs("role_slugs", "Role slugs", {
  description: "Multiple role slugs to assign (do not combine with role_slug).",
});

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

const ACTION_DEFS: readonly ActionDef[] = [
  {
    id: "list_organizations",
    title: "List organizations",
    description: "List WorkOS organizations with optional domain filters.",
    method: "GET",
    path: "/organizations",
    params: [
      strs("domains", "Domains", {
        description:
          "Filter organizations that match any of these domain names.",
      }),
      ...PAGINATION,
    ],
  },
  {
    id: "get_organization",
    title: "Get organization",
    description: "Fetch a WorkOS organization by ID.",
    method: "GET",
    path: "/organizations/{id}",
    params: [ORG_ID],
  },
  {
    id: "get_organization_by_external_id",
    title: "Get organization by external ID",
    description: "Fetch a WorkOS organization using its external identifier.",
    method: "GET",
    path: "/organizations/external_id/{external_id}",
    params: [EXTERNAL_ID],
  },
  {
    id: "create_organization",
    title: "Create organization",
    description: "Create a new WorkOS organization.",
    method: "POST",
    path: "/organizations",
    params: [
      str("name", "Name", { required: true }),
      DOMAIN_DATA,
      str("external_id", "External ID"),
      metadata(false),
      IDEMPOTENCY_KEY,
    ],
  },
  {
    id: "update_organization",
    title: "Update organization",
    description: "Update fields on an existing WorkOS organization.",
    method: "PUT",
    path: "/organizations/{id}",
    params: [
      ORG_ID,
      str("name", "Name"),
      DOMAIN_DATA,
      str("stripe_customer_id", "Stripe customer ID"),
      str("external_id", "External ID"),
      metadata(true),
    ],
    requireAny: "Provide at least one field to update on the organization",
  },
  {
    id: "delete_organization",
    title: "Delete organization",
    description: "Permanently delete a WorkOS organization.",
    method: "DELETE",
    path: "/organizations/{id}",
    params: [ORG_ID],
    confirm: "delete an organization",
  },
  {
    id: "create_organization_domain",
    title: "Create organization domain",
    description: "Add a domain to an existing WorkOS organization.",
    method: "POST",
    path: "/organization_domains",
    params: [
      REQUIRED_ORG,
      str("domain", "Domain", { required: true, placeholder: "example.com" }),
    ],
  },
  {
    id: "get_organization_domain",
    title: "Get organization domain",
    description: "Fetch an organization domain by ID.",
    method: "GET",
    path: "/organization_domains/{id}",
    params: [ORG_DOMAIN_ID],
  },
  {
    id: "verify_organization_domain",
    title: "Verify organization domain",
    description: "Start verification for an organization domain.",
    method: "POST",
    path: "/organization_domains/{id}/verify",
    params: [ORG_DOMAIN_ID],
  },
  {
    id: "delete_organization_domain",
    title: "Delete organization domain",
    description: "Permanently delete an organization domain.",
    method: "DELETE",
    path: "/organization_domains/{id}",
    params: [ORG_DOMAIN_ID],
    confirm: "delete an organization domain",
  },
  {
    id: "list_users",
    title: "List users",
    description:
      "List WorkOS users filtered by email or organization membership.",
    method: "GET",
    path: "/user_management/users",
    params: [EMAIL, ORG_FILTER, ...PAGINATION],
  },
  {
    id: "get_user",
    title: "Get user",
    description: "Fetch a WorkOS user by ID.",
    method: "GET",
    path: "/user_management/users/{user_id}",
    params: [USER_ID],
  },
  {
    id: "get_user_by_external_id",
    title: "Get user by external ID",
    description: "Fetch a WorkOS user using their external identifier.",
    method: "GET",
    path: "/user_management/users/external_id/{external_id}",
    params: [EXTERNAL_ID],
  },
  {
    id: "create_user",
    title: "Create user",
    description: "Create a WorkOS user without setting a plaintext password.",
    method: "POST",
    path: "/user_management/users",
    params: [
      str("email", "Email", { required: true }),
      str("first_name", "First name"),
      str("last_name", "Last name"),
      bool("email_verified", "Email verified"),
      str("external_id", "External ID"),
      metadata(false),
    ],
    noPasswords: true,
  },
  {
    id: "update_user",
    title: "Update user",
    description: "Update fields on an existing WorkOS user.",
    method: "PUT",
    path: "/user_management/users/{user_id}",
    params: [
      USER_ID,
      EMAIL,
      str("first_name", "First name"),
      str("last_name", "Last name"),
      bool("email_verified", "Email verified"),
      str("external_id", "External ID"),
      LOCALE,
      metadata(true),
    ],
    noPasswords: true,
    requireAny: "Provide at least one field to update on the user",
  },
  {
    id: "delete_user",
    title: "Delete user",
    description: "Permanently delete a WorkOS user.",
    method: "DELETE",
    path: "/user_management/users/{user_id}",
    params: [USER_ID],
    confirm: "delete a user",
  },
  {
    id: "list_user_identities",
    title: "List user identities",
    description: "List linked OAuth identities for a WorkOS user.",
    method: "GET",
    path: "/user_management/users/{user_id}/identities",
    params: [USER_ID],
  },
  {
    id: "list_user_sessions",
    title: "List user sessions",
    description: "List active sessions for a WorkOS user.",
    method: "GET",
    path: "/user_management/users/{user_id}/sessions",
    params: [USER_ID, ...PAGINATION],
  },
  {
    id: "revoke_session",
    title: "Revoke session",
    description: "Revoke an active WorkOS user session.",
    method: "POST",
    path: "/user_management/sessions/revoke",
    params: [
      str("session_id", "Session ID", {
        required: true,
        placeholder: "session_...",
      }),
    ],
  },
  {
    id: "list_organization_memberships",
    title: "List organization memberships",
    description:
      "List organization memberships by user_id or organization_id (at least one required).",
    method: "GET",
    path: "/user_management/organization_memberships",
    params: [
      USER_FILTER,
      ORG_FILTER,
      strs("statuses", "Statuses", {
        description:
          'Optional filter values: "active", "inactive", or "pending". Defaults to active only.',
        allowed: MEMBERSHIP_STATUSES,
      }),
      ...PAGINATION,
    ],
    check(input) {
      if (
        readString(input, "user_id") === undefined &&
        readString(input, "organization_id") === undefined
      ) {
        throw new Error("Provide at least one of user_id or organization_id");
      }
    },
  },
  {
    id: "get_organization_membership",
    title: "Get organization membership",
    description: "Fetch an organization membership by ID.",
    method: "GET",
    path: "/user_management/organization_memberships/{id}",
    params: [MEMBERSHIP_ID],
  },
  {
    id: "create_organization_membership",
    title: "Create organization membership",
    description: "Create an active organization membership for a user.",
    method: "POST",
    path: "/user_management/organization_memberships",
    params: [
      str("user_id", "User ID", { required: true, placeholder: "user_..." }),
      REQUIRED_ORG,
      ROLE_SLUG,
      ROLE_SLUGS,
    ],
    check: checkRoles,
  },
  {
    id: "update_organization_membership",
    title: "Update organization membership",
    description: "Update role assignments on an organization membership.",
    method: "PUT",
    path: "/user_management/organization_memberships/{id}",
    params: [MEMBERSHIP_ID, ROLE_SLUG, ROLE_SLUGS],
    check: checkRoles,
    requireAny: "Provide role_slug or role_slugs to update",
  },
  {
    id: "delete_organization_membership",
    title: "Delete organization membership",
    description: "Permanently delete an organization membership.",
    method: "DELETE",
    path: "/user_management/organization_memberships/{id}",
    params: [MEMBERSHIP_ID],
    confirm: "delete an organization membership",
  },
  {
    id: "deactivate_organization_membership",
    title: "Deactivate organization membership",
    description: "Deactivate an active organization membership.",
    method: "PUT",
    path: "/user_management/organization_memberships/{id}/deactivate",
    params: [MEMBERSHIP_ID],
  },
  {
    id: "reactivate_organization_membership",
    title: "Reactivate organization membership",
    description: "Reactivate an inactive organization membership.",
    method: "PUT",
    path: "/user_management/organization_memberships/{id}/reactivate",
    params: [MEMBERSHIP_ID],
  },
  {
    id: "list_invitations",
    title: "List invitations",
    description: "List WorkOS invitations filtered by email or organization.",
    method: "GET",
    path: "/user_management/invitations",
    params: [EMAIL, ORG_FILTER, ...PAGINATION],
  },
  {
    id: "get_invitation",
    title: "Get invitation",
    description: "Fetch an invitation by ID.",
    method: "GET",
    path: "/user_management/invitations/{id}",
    params: [INVITATION_ID],
  },
  {
    id: "send_invitation",
    title: "Send invitation",
    description: "Send an invitation email to join the app or an organization.",
    method: "POST",
    path: "/user_management/invitations",
    params: [
      str("email", "Email", { required: true }),
      ORG_FILTER,
      int(
        "expires_in_days",
        "Expires in days",
        30,
        "Number of days until the invitation expires (1 to 30).",
      ),
      str("inviter_user_id", "Inviter user ID", { placeholder: "user_..." }),
      str("role_slug", "Role slug"),
      LOCALE,
    ],
  },
  {
    id: "revoke_invitation",
    title: "Revoke invitation",
    description: "Revoke a pending invitation.",
    method: "POST",
    path: "/user_management/invitations/{id}/revoke",
    params: [INVITATION_ID],
    noBody: true,
  },
  {
    id: "resend_invitation",
    title: "Resend invitation",
    description: "Resend an email for a pending invitation.",
    method: "POST",
    path: "/user_management/invitations/{id}/resend",
    params: [INVITATION_ID, LOCALE],
  },
  {
    id: "list_organization_roles",
    title: "List organization roles",
    description: "List environment and custom roles for an organization.",
    method: "GET",
    path: "/authorization/organizations/{organization_id}/roles",
    params: [id("organization_id", "Organization ID", "org_...")],
  },
  {
    id: "list_directories",
    title: "List directories",
    description: "List Directory Sync directories.",
    method: "GET",
    path: "/directories",
    params: [
      ORG_FILTER,
      str("search", "Search", { description: "Filter directories by name." }),
      ...PAGINATION,
    ],
  },
  {
    id: "get_directory",
    title: "Get directory",
    description: "Fetch a Directory Sync directory by ID.",
    method: "GET",
    path: "/directories/{id}",
    params: [DIRECTORY_ID],
  },
  {
    id: "delete_directory",
    title: "Delete directory",
    description: "Permanently delete a Directory Sync directory.",
    method: "DELETE",
    path: "/directories/{id}",
    params: [DIRECTORY_ID],
    confirm: "delete a directory",
  },
  {
    id: "list_directory_users",
    title: "List directory users",
    description: "List users synced into a specific directory.",
    method: "GET",
    path: "/directories/{directory_id}/users",
    params: [
      DIRECTORY_PATH_ID,
      str("group", "Directory group ID", {
        placeholder: "directory_group_...",
      }),
      str("idp_id", "Identity provider user ID"),
      EMAIL,
      ...PAGINATION,
    ],
  },
  {
    id: "get_directory_user",
    title: "Get directory user",
    description: "Fetch a single user from a directory.",
    method: "GET",
    path: "/directories/{directory_id}/users/{user_id}",
    params: [
      DIRECTORY_PATH_ID,
      id("user_id", "Directory user ID", "directory_user_..."),
    ],
  },
  {
    id: "list_directory_groups",
    title: "List directory groups",
    description: "List groups synced into a specific directory.",
    method: "GET",
    path: "/directories/{directory_id}/groups",
    params: [
      DIRECTORY_PATH_ID,
      str("user", "Directory user ID", { placeholder: "directory_user_..." }),
      ...PAGINATION,
    ],
  },
  {
    id: "get_directory_group",
    title: "Get directory group",
    description: "Fetch a single group from a directory.",
    method: "GET",
    path: "/directories/{directory_id}/groups/{group_id}",
    params: [
      DIRECTORY_PATH_ID,
      id("group_id", "Directory group ID", "directory_group_..."),
    ],
  },
  {
    id: "list_connections",
    title: "List SSO connections",
    description: "List WorkOS SSO connections.",
    method: "GET",
    path: "/connections",
    params: [
      str("connection_type", "Connection type"),
      str("domain", "Domain"),
      ORG_FILTER,
      str("state", "State", { enumValues: CONNECTION_STATES }),
      ...PAGINATION,
    ],
  },
  {
    id: "get_connection",
    title: "Get SSO connection",
    description: "Fetch a WorkOS SSO connection by ID.",
    method: "GET",
    path: "/connections/{id}",
    params: [CONNECTION_ID],
  },
  {
    id: "delete_connection",
    title: "Delete SSO connection",
    description: "Permanently delete a WorkOS SSO connection.",
    method: "DELETE",
    path: "/connections/{id}",
    params: [CONNECTION_ID],
    confirm: "delete an SSO connection",
  },
  {
    id: "create_audit_log_event",
    title: "Create audit log event",
    description: "Send an audit log event for an organization.",
    method: "POST",
    path: "/audit_logs/events",
    params: [
      REQUIRED_ORG,
      jsonObject("event", "Event payload", {
        required: true,
        description:
          "Audit log event object (action, occurred_at, actor, targets, context, optional version and metadata).",
      }),
      IDEMPOTENCY_KEY,
    ],
  },
  {
    id: "create_audit_log_export",
    title: "Create audit log export",
    description: "Start an audit log CSV export for an organization.",
    method: "POST",
    path: "/audit_logs/exports",
    params: [
      REQUIRED_ORG,
      str("range_start", "Range start", {
        required: true,
        placeholder: "2026-01-01T00:00:00Z",
        description: "ISO 8601 start timestamp.",
      }),
      str("range_end", "Range end", {
        required: true,
        placeholder: "2026-01-31T23:59:59Z",
        description: "ISO 8601 end timestamp.",
      }),
      strs("actions", "Actions", {
        description: "Optional list of action names to include.",
      }),
      strs("actor_names", "Actor names", {
        description: "Optional list of actor names to include.",
      }),
      strs("actor_ids", "Actor IDs", {
        description: "Optional list of actor IDs to include.",
      }),
      strs("targets", "Target types", {
        description: "Optional list of target types to include.",
      }),
    ],
  },
  {
    id: "get_audit_log_export",
    title: "Get audit log export",
    description: "Fetch the state and download URL of an audit log export.",
    method: "GET",
    path: "/audit_logs/exports/{id}",
    params: [id("id", "Audit log export ID", "audit_log_export_...")],
  },
  {
    id: "list_events",
    title: "List events",
    description: "List WorkOS events for the environment.",
    method: "GET",
    path: "/events",
    params: [
      strs("events", "Event types", {
        required: true,
        description:
          "One or more WorkOS event names to return, such as user.created.",
      }),
      ORG_FILTER,
      str("range_start", "Range start", {
        description: "Optional ISO 8601 start timestamp.",
      }),
      str("range_end", "Range end", {
        description: "Optional ISO 8601 end timestamp.",
      }),
      int(
        "limit",
        "Limit",
        100,
        "Maximum number of events to return (1 to 100).",
      ),
      str("after", "After cursor", {
        description: "Event ID cursor for the next page.",
      }),
    ],
  },
  {
    id: "generate_portal_link",
    title: "Generate Admin Portal link",
    description:
      "Generate an ephemeral WorkOS Admin Portal link for an organization.",
    method: "POST",
    path: "/portal/generate_link",
    params: [
      str("organization", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      str("intent", "Intent", { enumValues: PORTAL_INTENTS }),
      str("return_url", "Return URL"),
      str("success_url", "Success URL"),
      jsonObject("intent_options", "Intent options", {
        description: "Optional JSON object with intent-specific configuration.",
      }),
      strs("it_contact_emails", "IT contact emails", {
        description: "Optional list of up to 20 IT contact email addresses.",
      }),
      str("external_user_id", "External user ID", {
        description:
          "Optional application user ID so the link can later be revoked.",
      }),
    ],
  },
];

export const ALL_ACTION_SPECS: readonly WorkosActionSpec[] = [
  ...ACTION_DEFS.map((def) => defineAction(def)),
  ...ESCAPE_HATCH_ACTIONS,
];
