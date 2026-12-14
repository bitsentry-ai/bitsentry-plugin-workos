import {
  CONFIRM_DELETE_FIELD,
  PAGINATION_FIELDS,
  integerField,
  omitUndefined,
  readOptionalEnumArray,
  readOptionalInteger,
  readOptionalString,
  readOptionalStringArray,
  readPagination,
  readPathParam,
  readRequiredString,
  requireConfirm,
  stringArrayField,
  stringField,
} from "../input";
import type { WorkosActionSpec } from "../types";

const MEMBERSHIP_STATUSES = ["active", "inactive", "pending"] as const;

function readRoleFields(input: Record<string, unknown>): {
  role_slug?: string;
  role_slugs?: string[];
} {
  const roleSlug = readOptionalString(input, "role_slug");
  const roleSlugs = readOptionalStringArray(input, "role_slugs");
  if (roleSlugs?.length === 0) {
    throw new Error("role_slugs must list at least one role slug");
  }
  if (roleSlug !== undefined && roleSlugs !== undefined) {
    throw new Error("Provide either role_slug or role_slugs, not both");
  }
  const result: { role_slug?: string; role_slugs?: string[] } = {};
  if (roleSlug !== undefined) {
    result.role_slug = roleSlug;
  }
  if (roleSlugs !== undefined) {
    result.role_slugs = roleSlugs;
  }
  return result;
}

export const MEMBERSHIP_ACTIONS: readonly WorkosActionSpec[] = [
  {
    id: "list_organization_memberships",
    title: "List organization memberships",
    description:
      "List organization memberships by user_id or organization_id (at least one required).",
    riskLevel: "read",
    fields: [
      stringField("user_id", "User ID", { placeholder: "user_..." }),
      stringField("organization_id", "Organization ID", {
        placeholder: "org_...",
      }),
      stringArrayField("statuses", "Statuses", {
        description:
          'Optional filter values: "active", "inactive", or "pending". Defaults to active only.',
      }),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      const userId = readOptionalString(input, "user_id");
      const organizationId = readOptionalString(input, "organization_id");
      if (userId === undefined && organizationId === undefined) {
        throw new Error("Provide at least one of user_id or organization_id");
      }
      return {
        method: "GET",
        path: "/user_management/organization_memberships",
        query: {
          user_id: userId,
          organization_id: organizationId,
          statuses: readOptionalEnumArray(
            input,
            "statuses",
            MEMBERSHIP_STATUSES,
          ),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_organization_membership",
    title: "Get organization membership",
    description: "Fetch an organization membership by ID.",
    riskLevel: "read",
    fields: [
      stringField("id", "Organization membership ID", {
        required: true,
        placeholder: "om_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "GET",
        path: `/user_management/organization_memberships/${id}`,
      };
    },
  },
  {
    id: "create_organization_membership",
    title: "Create organization membership",
    description: "Create an active organization membership for a user.",
    riskLevel: "write",
    fields: [
      stringField("user_id", "User ID", {
        required: true,
        placeholder: "user_...",
      }),
      stringField("organization_id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      stringField("role_slug", "Role slug", {
        description: "Single role slug to assign.",
      }),
      stringArrayField("role_slugs", "Role slugs", {
        description:
          "Multiple role slugs to assign (do not combine with role_slug).",
      }),
    ],
    prepare(input) {
      const roles = readRoleFields(input);
      return {
        method: "POST",
        path: "/user_management/organization_memberships",
        body: omitUndefined({
          user_id: readRequiredString(input, "user_id"),
          organization_id: readRequiredString(input, "organization_id"),
          ...roles,
        }),
      };
    },
  },
  {
    id: "update_organization_membership",
    title: "Update organization membership",
    description: "Update role assignments on an organization membership.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization membership ID", {
        required: true,
        placeholder: "om_...",
      }),
      stringField("role_slug", "Role slug", {
        description: "Single role slug to assign.",
      }),
      stringArrayField("role_slugs", "Role slugs", {
        description:
          "Multiple role slugs to assign (do not combine with role_slug).",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      const roles = readRoleFields(input);
      if (roles.role_slug === undefined && roles.role_slugs === undefined) {
        throw new Error("Provide role_slug or role_slugs to update");
      }
      return {
        method: "PUT",
        path: `/user_management/organization_memberships/${id}`,
        body: roles,
      };
    },
  },
  {
    id: "delete_organization_membership",
    title: "Delete organization membership",
    description: "Permanently delete an organization membership.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization membership ID", {
        required: true,
        placeholder: "om_...",
      }),
      CONFIRM_DELETE_FIELD,
    ],
    prepare(input) {
      requireConfirm(input, "delete an organization membership");
      const id = readPathParam(input, "id");
      return {
        method: "DELETE",
        path: `/user_management/organization_memberships/${id}`,
      };
    },
  },
  {
    id: "deactivate_organization_membership",
    title: "Deactivate organization membership",
    description: "Deactivate an active organization membership.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization membership ID", {
        required: true,
        placeholder: "om_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "PUT",
        path: `/user_management/organization_memberships/${id}/deactivate`,
        body: {},
      };
    },
  },
  {
    id: "reactivate_organization_membership",
    title: "Reactivate organization membership",
    description: "Reactivate an inactive organization membership.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization membership ID", {
        required: true,
        placeholder: "om_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "PUT",
        path: `/user_management/organization_memberships/${id}/reactivate`,
        body: {},
      };
    },
  },
  {
    id: "list_invitations",
    title: "List invitations",
    description: "List WorkOS invitations filtered by email or organization.",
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
        path: "/user_management/invitations",
        query: {
          email: readOptionalString(input, "email"),
          organization_id: readOptionalString(input, "organization_id"),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_invitation",
    title: "Get invitation",
    description: "Fetch an invitation by ID.",
    riskLevel: "read",
    fields: [
      stringField("id", "Invitation ID", {
        required: true,
        placeholder: "invitation_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "GET",
        path: `/user_management/invitations/${id}`,
      };
    },
  },
  {
    id: "send_invitation",
    title: "Send invitation",
    description: "Send an invitation email to join the app or an organization.",
    riskLevel: "write",
    fields: [
      stringField("email", "Email", { required: true }),
      stringField("organization_id", "Organization ID", {
        placeholder: "org_...",
      }),
      integerField("expires_in_days", "Expires in days", {
        description: "Number of days until the invitation expires (1 to 30).",
      }),
      stringField("inviter_user_id", "Inviter user ID", {
        placeholder: "user_...",
      }),
      stringField("role_slug", "Role slug"),
      stringField("locale", "Locale"),
    ],
    prepare(input) {
      return {
        method: "POST",
        path: "/user_management/invitations",
        body: omitUndefined({
          email: readRequiredString(input, "email"),
          organization_id: readOptionalString(input, "organization_id"),
          expires_in_days: readOptionalInteger(input, "expires_in_days", 1, 30),
          inviter_user_id: readOptionalString(input, "inviter_user_id"),
          role_slug: readOptionalString(input, "role_slug"),
          locale: readOptionalString(input, "locale"),
        }),
      };
    },
  },
  {
    id: "revoke_invitation",
    title: "Revoke invitation",
    description: "Revoke a pending invitation.",
    riskLevel: "write",
    fields: [
      stringField("id", "Invitation ID", {
        required: true,
        placeholder: "invitation_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "POST",
        path: `/user_management/invitations/${id}/revoke`,
      };
    },
  },
  {
    id: "resend_invitation",
    title: "Resend invitation",
    description: "Resend an email for a pending invitation.",
    riskLevel: "write",
    fields: [
      stringField("id", "Invitation ID", {
        required: true,
        placeholder: "invitation_...",
      }),
      stringField("locale", "Locale"),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      const locale = readOptionalString(input, "locale");
      return {
        method: "POST",
        path: `/user_management/invitations/${id}/resend`,
        body: locale === undefined ? {} : { locale },
      };
    },
  },
  {
    id: "list_organization_roles",
    title: "List organization roles",
    description: "List environment and custom roles for an organization.",
    riskLevel: "read",
    fields: [
      stringField("organization_id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
    ],
    prepare(input) {
      const organizationId = readPathParam(input, "organization_id");
      return {
        method: "GET",
        path: `/authorization/organizations/${organizationId}/roles`,
      };
    },
  },
];
