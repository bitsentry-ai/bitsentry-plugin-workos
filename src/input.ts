import type { DesktopPluginFieldDefinition } from "@bitsentry/plugin-sdk";

import type { QueryParams, QueryPrimitive } from "./types";

const ORDER_VALUES = ["asc", "desc"] as const;
const DOMAIN_DATA_STATES = ["verified", "pending"] as const;
const WHITESPACE_PATTERN = /\s/;

function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.codePointAt(index);
    if (code !== undefined && (code <= 0x1f || code === 0x7f)) {
      return true;
    }
  }
  return false;
}

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isQueryPrimitive(value: unknown): value is QueryPrimitive {
  if (typeof value === "string" || typeof value === "boolean") {
    return true;
  }
  return typeof value === "number" && Number.isFinite(value);
}

export function isJsonSerializable(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  if (typeof value === "string" || typeof value === "boolean") {
    return true;
  }
  if (typeof value === "number") {
    return Number.isFinite(value);
  }
  if (Array.isArray(value)) {
    return value.every((item) => isJsonSerializable(item));
  }
  if (isPlainObject(value)) {
    return Object.values(value).every((item) => isJsonSerializable(item));
  }
  return false;
}

type FieldOptions = {
  required?: boolean;
  description?: string;
  placeholder?: string;
};

function field(
  key: string,
  label: string,
  type: DesktopPluginFieldDefinition["type"],
  options: FieldOptions & { enumValues?: readonly string[] },
): DesktopPluginFieldDefinition {
  const definition: DesktopPluginFieldDefinition = {
    key,
    label,
    type,
    required: options.required ?? false,
  };
  if (options.description !== undefined) {
    definition.description = options.description;
  }
  if (options.placeholder !== undefined) {
    definition.placeholder = options.placeholder;
  }
  if (options.enumValues !== undefined) {
    definition.enumValues = [...options.enumValues];
  }
  return definition;
}

export function stringField(
  key: string,
  label: string,
  options: FieldOptions & { enumValues?: readonly string[] } = {},
): DesktopPluginFieldDefinition {
  return field(key, label, "string", options);
}

export function booleanField(
  key: string,
  label: string,
  options: FieldOptions = {},
): DesktopPluginFieldDefinition {
  return field(key, label, "boolean", options);
}

export function integerField(
  key: string,
  label: string,
  options: FieldOptions = {},
): DesktopPluginFieldDefinition {
  return field(key, label, "number", options);
}

export function jsonField(
  key: string,
  label: string,
  options: FieldOptions = {},
): DesktopPluginFieldDefinition {
  return field(key, label, "json", options);
}

export function stringArrayField(
  key: string,
  label: string,
  options: FieldOptions = {},
): DesktopPluginFieldDefinition {
  return field(key, label, "string_array", options);
}

export const CONFIRM_DELETE_FIELD: DesktopPluginFieldDefinition = booleanField(
  "confirm",
  "Confirm deletion",
  {
    required: true,
    description: "Must be true to permanently delete this resource.",
  },
);

export const IDEMPOTENCY_KEY_FIELD: DesktopPluginFieldDefinition = stringField(
  "idempotency_key",
  "Idempotency key",
  {
    description:
      "Optional unique string sent in the Idempotency-Key header to prevent duplicate writes on retry.",
  },
);

export const PAGINATION_FIELDS: readonly DesktopPluginFieldDefinition[] = [
  integerField("limit", "Limit", {
    description: "Maximum number of records to return (1 to 100).",
  }),
  stringField("before", "Before cursor", {
    description: "Object ID defining the previous page boundary.",
  }),
  stringField("after", "After cursor", {
    description: "Object ID defining the next page boundary.",
  }),
  stringField("order", "Order", {
    description: "Sort order by creation time.",
    enumValues: ORDER_VALUES,
  }),
];

export function readRequiredString(
  input: Record<string, unknown>,
  key: string,
): string {
  const value = input[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return value.trim();
}

export function readOptionalString(
  input: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = input[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return value.trim();
}

export function readPathParam(
  input: Record<string, unknown>,
  key: string,
): string {
  const value = readRequiredString(input, key);
  if (value === "." || value === "..") {
    throw new Error(`${key} must not be "." or ".."`);
  }
  return encodeURIComponent(value);
}

export function readOptionalBoolean(
  input: Record<string, unknown>,
  key: string,
): boolean | undefined {
  const value = input[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new Error(`${key} must be a boolean`);
  }
  return value;
}

export function requireConfirm(
  input: Record<string, unknown>,
  actionLabel: string,
): void {
  if (input.confirm !== true) {
    throw new Error(`confirm must be true to ${actionLabel}`);
  }
}

export function readOptionalInteger(
  input: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
): number | undefined {
  const value = input[key];
  if (value === undefined) {
    return undefined;
  }
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `${key} must be an integer between ${String(min)} and ${String(max)}`,
    );
  }
  return value;
}

export function readOptionalEnum<T extends string>(
  input: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = input[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Error(`${key} must be one of: ${allowed.join(", ")}`);
  }
  const matched = allowed.find((item) => item === value);
  if (matched === undefined) {
    throw new Error(`${key} must be one of: ${allowed.join(", ")}`);
  }
  return matched;
}

export function readRequiredEnum<T extends string>(
  input: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T {
  const matched = readOptionalEnum(input, key, allowed);
  if (matched === undefined) {
    throw new Error(`${key} must be one of: ${allowed.join(", ")}`);
  }
  return matched;
}

export function readOptionalStringArray(
  input: Record<string, unknown>,
  key: string,
): string[] | undefined {
  const value = input[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new Error(`${key} must be an array of non-empty strings`);
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.trim().length === 0) {
      throw new Error(`${key} must contain only non-empty strings`);
    }
    result.push(item.trim());
  }
  return result;
}

export function readRequiredStringArray(
  input: Record<string, unknown>,
  key: string,
): string[] {
  const items = readOptionalStringArray(input, key);
  if (items === undefined || items.length === 0) {
    throw new Error(`${key} must be a non-empty array of strings`);
  }
  return items;
}

export function readOptionalEnumArray<T extends string>(
  input: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T[] | undefined {
  const items = readOptionalStringArray(input, key);
  if (items === undefined) {
    return undefined;
  }
  const result: T[] = [];
  for (const item of items) {
    const matched = allowed.find((candidate) => candidate === item);
    if (matched === undefined) {
      throw new Error(`${key} entries must be one of: ${allowed.join(", ")}`);
    }
    result.push(matched);
  }
  return result;
}

export function readRequiredJsonObject(
  input: Record<string, unknown>,
  key: string,
): Record<string, unknown> {
  const value = input[key];
  if (!isPlainObject(value) || !isJsonSerializable(value)) {
    throw new Error(`${key} must be a JSON object`);
  }
  return value;
}

export function readOptionalJsonObject(
  input: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined {
  if (input[key] === undefined) {
    return undefined;
  }
  return readRequiredJsonObject(input, key);
}

export function readOptionalMetadata(
  input: Record<string, unknown>,
  key: string,
  allowNullValues = false,
): Record<string, string | null> | undefined {
  const value = input[key];
  if (value === undefined) {
    return undefined;
  }
  if (!isPlainObject(value)) {
    throw new Error(`${key} must be a JSON object of string values`);
  }
  const result: Record<string, string | null> = {};
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (typeof entryValue === "string") {
      result[entryKey] = entryValue;
    } else if (allowNullValues && entryValue === null) {
      result[entryKey] = null;
    } else {
      throw new Error(
        `${key}.${entryKey} must be a ${allowNullValues ? "string or null" : "string"}`,
      );
    }
  }
  return result;
}

export function readOptionalDomainData(
  input: Record<string, unknown>,
  key: string,
): Array<{ domain: string; state: "verified" | "pending" }> | undefined {
  const value = input[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new Error(`${key} must be an array of { domain, state } objects`);
  }
  const result: Array<{ domain: string; state: "verified" | "pending" }> = [];
  for (const entry of value) {
    if (!isPlainObject(entry)) {
      throw new Error(`${key} entries must be objects with domain and state`);
    }
    const domain = readRequiredString(entry, "domain");
    const state = readRequiredEnum(entry, "state", DOMAIN_DATA_STATES);
    result.push({ domain, state });
  }
  return result;
}

export function readPagination(input: Record<string, unknown>): QueryParams {
  return {
    limit: readOptionalInteger(input, "limit", 1, 100),
    before: readOptionalString(input, "before"),
    after: readOptionalString(input, "after"),
    order: readOptionalEnum(input, "order", ORDER_VALUES),
  };
}

function assertCleanPathSegments(path: string): void {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    throw new Error("path has invalid percent-encoding");
  }
  if (decoded.includes("//") || decoded.includes("\\")) {
    throw new Error('path must not contain "//" or "\\" once decoded');
  }
  for (const segment of decoded.split(/[/\\]/)) {
    if (segment === "." || segment === "..") {
      throw new Error('path must not contain "." or ".." segments');
    }
  }
}

export function readApiPath(input: Record<string, unknown>): string {
  const raw = input.path;
  if (typeof raw !== "string" || raw.length === 0) {
    throw new Error('path must be a non-empty string starting with "/"');
  }
  if (!raw.startsWith("/")) {
    throw new Error('path must start with a single "/"');
  }
  if (raw.includes("//") || raw.includes("://") || raw.includes("\\")) {
    throw new Error('path must be a relative path without "//" or a scheme');
  }
  if (raw.includes("?") || raw.includes("#")) {
    throw new Error(
      'path must not contain "?" or "#"; pass query parameters in the query field',
    );
  }
  if (WHITESPACE_PATTERN.test(raw) || hasControlChar(raw)) {
    throw new Error("path must not contain whitespace or control characters");
  }
  assertCleanPathSegments(raw);
  return raw;
}

export function readOptionalQueryJson(
  input: Record<string, unknown>,
): QueryParams | undefined {
  const raw = input.query;
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainObject(raw)) {
    throw new Error("query must be a JSON object");
  }
  const result: QueryParams = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) {
      continue;
    }
    if (isQueryPrimitive(value)) {
      result[key] = value;
    } else if (
      Array.isArray(value) &&
      value.every((item) => isQueryPrimitive(item))
    ) {
      result[key] = value;
    } else {
      throw new Error(
        `query.${key} must be a string, number, boolean, or array of those`,
      );
    }
  }
  return result;
}

export function omitUndefined(
  record: Record<string, unknown>,
): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

const FORBIDDEN_PASSWORD_FIELDS = [
  "password",
  "password_hash",
  "password_hash_type",
] as const;

/** Refuses plaintext or hashed passwords so they never travel through runbook inputs. */
export function assertNoPasswordFields(input: Record<string, unknown>): void {
  for (const field of FORBIDDEN_PASSWORD_FIELDS) {
    if (input[field] !== undefined) {
      throw new Error(
        `${field} is not supported; never pass passwords through runbooks`,
      );
    }
  }
}
