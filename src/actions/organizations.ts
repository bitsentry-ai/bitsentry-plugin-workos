import {
  CONFIRM_DELETE_FIELD,
  IDEMPOTENCY_KEY_FIELD,
  PAGINATION_FIELDS,
  jsonField,
  omitUndefined,
  readOptionalDomainData,
  readOptionalMetadata,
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

export const ORGANIZATION_ACTIONS: readonly WorkosActionSpec[] = [
  {
    id: "list_organizations",
    title: "List organizations",
    description: "List WorkOS organizations with optional domain filters.",
    riskLevel: "read",
    fields: [
      stringArrayField("domains", "Domains", {
        description:
          "Filter organizations that match any of these domain names.",
      }),
      ...PAGINATION_FIELDS,
    ],
    prepare(input) {
      return {
        method: "GET",
        path: "/organizations",
        query: {
          domains: readOptionalStringArray(input, "domains"),
          ...readPagination(input),
        },
      };
    },
  },
  {
    id: "get_organization",
    title: "Get organization",
    description: "Fetch a WorkOS organization by ID.",
    riskLevel: "read",
    fields: [
      stringField("id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "GET",
        path: `/organizations/${id}`,
      };
    },
  },
  {
    id: "get_organization_by_external_id",
    title: "Get organization by external ID",
    description: "Fetch a WorkOS organization using its external identifier.",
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
        path: `/organizations/external_id/${externalId}`,
      };
    },
  },
  {
    id: "create_organization",
    title: "Create organization",
    description: "Create a new WorkOS organization.",
    riskLevel: "write",
    fields: [
      stringField("name", "Name", { required: true }),
      jsonField("domain_data", "Domain data", {
        description:
          'Optional array of objects with domain and state ("verified" or "pending").',
      }),
      stringField("external_id", "External ID"),
      jsonField("metadata", "Metadata", {
        description: "Optional JSON object of string key/value pairs.",
      }),
      IDEMPOTENCY_KEY_FIELD,
    ],
    prepare(input) {
      const body = omitUndefined({
        name: readRequiredString(input, "name"),
        domain_data: readOptionalDomainData(input, "domain_data"),
        external_id: readOptionalString(input, "external_id"),
        metadata: readOptionalMetadata(input, "metadata"),
      });
      return {
        method: "POST",
        path: "/organizations",
        body,
        idempotencyKey: readOptionalString(input, "idempotency_key"),
      };
    },
  },
  {
    id: "update_organization",
    title: "Update organization",
    description: "Update fields on an existing WorkOS organization.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      stringField("name", "Name"),
      jsonField("domain_data", "Domain data", {
        description:
          'Optional array of objects with domain and state ("verified" or "pending").',
      }),
      stringField("stripe_customer_id", "Stripe customer ID"),
      stringField("external_id", "External ID"),
      jsonField("metadata", "Metadata", {
        description:
          "Optional JSON object of string values (use null to remove a key).",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      const body = omitUndefined({
        name: readOptionalString(input, "name"),
        domain_data: readOptionalDomainData(input, "domain_data"),
        stripe_customer_id: readOptionalString(input, "stripe_customer_id"),
        external_id: readOptionalString(input, "external_id"),
        metadata: readOptionalMetadata(input, "metadata", true),
      });
      if (Object.keys(body).length === 0) {
        throw new Error(
          "Provide at least one field to update on the organization",
        );
      }
      return {
        method: "PUT",
        path: `/organizations/${id}`,
        body,
      };
    },
  },
  {
    id: "delete_organization",
    title: "Delete organization",
    description: "Permanently delete a WorkOS organization.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      CONFIRM_DELETE_FIELD,
    ],
    prepare(input) {
      requireConfirm(input, "delete an organization");
      const id = readPathParam(input, "id");
      return {
        method: "DELETE",
        path: `/organizations/${id}`,
      };
    },
  },
  {
    id: "create_organization_domain",
    title: "Create organization domain",
    description: "Add a domain to an existing WorkOS organization.",
    riskLevel: "write",
    fields: [
      stringField("organization_id", "Organization ID", {
        required: true,
        placeholder: "org_...",
      }),
      stringField("domain", "Domain", {
        required: true,
        placeholder: "example.com",
      }),
    ],
    prepare(input) {
      return {
        method: "POST",
        path: "/organization_domains",
        body: {
          organization_id: readRequiredString(input, "organization_id"),
          domain: readRequiredString(input, "domain"),
        },
      };
    },
  },
  {
    id: "get_organization_domain",
    title: "Get organization domain",
    description: "Fetch an organization domain by ID.",
    riskLevel: "read",
    fields: [
      stringField("id", "Organization domain ID", {
        required: true,
        placeholder: "org_domain_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "GET",
        path: `/organization_domains/${id}`,
      };
    },
  },
  {
    id: "verify_organization_domain",
    title: "Verify organization domain",
    description: "Start verification for an organization domain.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization domain ID", {
        required: true,
        placeholder: "org_domain_...",
      }),
    ],
    prepare(input) {
      const id = readPathParam(input, "id");
      return {
        method: "POST",
        path: `/organization_domains/${id}/verify`,
        body: {},
      };
    },
  },
  {
    id: "delete_organization_domain",
    title: "Delete organization domain",
    description: "Permanently delete an organization domain.",
    riskLevel: "write",
    fields: [
      stringField("id", "Organization domain ID", {
        required: true,
        placeholder: "org_domain_...",
      }),
      CONFIRM_DELETE_FIELD,
    ],
    prepare(input) {
      requireConfirm(input, "delete an organization domain");
      const id = readPathParam(input, "id");
      return {
        method: "DELETE",
        path: `/organization_domains/${id}`,
      };
    },
  },
];
