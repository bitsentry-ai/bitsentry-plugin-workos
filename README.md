# BitSentry WorkOS Plugin

`@bitsentry/plugin-workos` is a BitSentry Desktop code plugin for the WorkOS management API (`https://api.workos.com`). It uses plain `fetch` and the zod-free runtime helpers of `@bitsentry/plugin-sdk`.

## Authentication

Configure one required secret credential:

- `apiKey`: WorkOS secret API key (`sk_...`), sent as `Authorization: Bearer <apiKey>`.

## Actions

### Organizations

- `list_organizations` (read): List organizations with optional `domains` filter and pagination.
- `get_organization` (read): Get an organization by ID.
- `get_organization_by_external_id` (read): Get an organization by external ID.
- `create_organization` (write): Create an organization with `name`, optional `domain_data`, `external_id`, `metadata`, and `idempotency_key`.
- `update_organization` (write): Update an organization.
- `delete_organization` (write): Permanently delete an organization (`confirm: true` required).

### Organization domains

- `create_organization_domain` (write): Add a domain to an organization.
- `get_organization_domain` (read): Get an organization domain by ID.
- `verify_organization_domain` (write): Start verification for an organization domain.
- `delete_organization_domain` (write): Permanently delete an organization domain (`confirm: true` required).

### Users

- `list_users` (read): List users with optional `email`, `organization_id`, and pagination.
- `get_user` (read): Get a user by ID.
- `get_user_by_external_id` (read): Get a user by external ID.
- `create_user` (write): Create a user without plaintext password fields.
- `update_user` (write): Update a user without plaintext password fields.
- `delete_user` (write): Permanently delete a user (`confirm: true` required).
- `list_user_identities` (read): List linked OAuth identities for a user.
- `list_user_sessions` (read): List active sessions for a user.
- `revoke_session` (write): Revoke a user session by `session_id`.

### Organization memberships

- `list_organization_memberships` (read): List memberships filtered by `user_id` or `organization_id` (at least one required) and optional `statuses`.
- `get_organization_membership` (read): Get an organization membership by ID.
- `create_organization_membership` (write): Create an active organization membership with `role_slug` or `role_slugs`.
- `update_organization_membership` (write): Update role assignments on a membership.
- `delete_organization_membership` (write): Permanently delete an organization membership (`confirm: true` required).
- `deactivate_organization_membership` (write): Deactivate an active membership.
- `reactivate_organization_membership` (write): Reactivate an inactive membership.

### Invitations

- `list_invitations` (read): List invitations with optional `email`, `organization_id`, and pagination.
- `get_invitation` (read): Get an invitation by ID.
- `send_invitation` (write): Send an invitation email.
- `revoke_invitation` (write): Revoke an invitation.
- `resend_invitation` (write): Resend a pending invitation.

### Roles

- `list_organization_roles` (read): List roles that apply to an organization.

### Directory Sync

- `list_directories` (read): List directories with optional `organization_id`, `search`, and pagination.
- `get_directory` (read): Get a directory by ID.
- `delete_directory` (write): Permanently delete a directory (`confirm: true` required).
- `list_directory_users` (read): List users in a directory (`GET /directories/:directory_id/users`).
- `get_directory_user` (read): Get a user in a directory (`GET /directories/:directory_id/users/:user_id`).
- `list_directory_groups` (read): List groups in a directory (`GET /directories/:directory_id/groups`).
- `get_directory_group` (read): Get a group in a directory (`GET /directories/:directory_id/groups/:group_id`).

### SSO

- `list_connections` (read): List SSO connections with optional `connection_type`, `domain`, `organization_id`, `state`, and pagination.
- `get_connection` (read): Get an SSO connection by ID.
- `delete_connection` (write): Permanently delete an SSO connection (`confirm: true` required).

### Audit logs

- `create_audit_log_event` (write): Create an audit log event with optional `idempotency_key`.
- `create_audit_log_export` (write): Create an audit log export for an organization and time range.
- `get_audit_log_export` (read): Get an audit log export by ID.

### Events

- `list_events` (read): List events filtered by `events` (required), optional `organization_id`, `range_start`, `range_end`, `limit`, and `after`.

### Admin Portal

- `generate_portal_link` (write): Generate an ephemeral Admin Portal link for an organization.

### Escape hatches

- `api_get` (read): Send a `GET` request to a relative WorkOS API path with optional `query` JSON. Vault, password reset, magic auth, email verification and logout paths are refused, because they return secrets or end sessions. Use `api_request` for them.
- `api_request` (write): Send a `GET`, `POST`, `PUT`, `PATCH`, or `DELETE` request to any relative WorkOS API path with optional `query`, `body`, `idempotency_key`, and `confirm` (`confirm: true` required for `DELETE`). Password fields in the body are refused.

## Safety boundaries

- All requests target `https://api.workos.com` only. Redirects are not followed; a 3xx answer is reported as a failure.
- Request timeouts are capped at 30 seconds or the host `operation.deadlineAt`, whichever comes first, and honor `operation.signal`.
- Delete operations require `confirm: true` and fail before any network request otherwise.
- Input validation runs before any HTTP request, names the invalid field, and says that nothing was sent.
- When a write cannot reach WorkOS, times out or is cancelled, the error says WorkOS may have applied the change, so check its state before you retry.
- Error summaries include WorkOS status and error details (truncated to 300 characters) and never include `apiKey`.
- HTTP 429 responses include `retryAfter` in `data`.
- Empty 2xx responses, and 2xx responses that are not JSON, return `data: null`.

## Local development

```sh
pnpm install --ignore-workspace
pnpm run format
pnpm run lint
pnpm test
pnpm run build
pnpm knip
pnpm pack --dry-run
```

## License

Apache-2.0
