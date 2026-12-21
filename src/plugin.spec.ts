import {
  assertPluginManifestSafety,
  desktopCodePluginSchema,
  toPluginDescriptor,
  type DesktopPluginCodeActionContext,
  type DesktopPluginOperationContext,
} from "@bitsentry/plugin-sdk";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";

import { action, req } from "./input";
import { plugin } from "./plugin";

const TEST_API_KEY = "sk_test_secret_value_12345";

const TEST_HOST = {
  pluginRoot: "/tmp/workos-plugin",
  entryPath: "/tmp/workos-plugin/dist/plugin.js",
  localPluginDirectories: [],
  reloadPlugins: () => Promise.resolve(),
};

function makeContext(
  actionId: string,
  input: Record<string, unknown>,
  options: {
    auth?: Record<string, unknown>;
    operation?: DesktopPluginOperationContext;
  } = {},
): DesktopPluginCodeActionContext {
  return {
    pluginId: plugin.id,
    actionId,
    auth: options.auth ?? { apiKey: TEST_API_KEY },
    input,
    host: TEST_HOST,
    operation: options.operation,
  };
}

function executeAction(
  actionId: string,
  input: Record<string, unknown>,
  options: {
    auth?: Record<string, unknown>;
    operation?: DesktopPluginOperationContext;
  } = {},
) {
  const action = plugin.actions.find((candidate) => candidate.id === actionId);
  if (action === undefined) {
    throw new Error(`Missing test action ${actionId}`);
  }
  return action.execute(makeContext(actionId, input, options));
}

function jsonResponse(
  payload: unknown,
  status = 200,
  headers?: Record<string, string>,
) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function parseJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected JSON string request body");
  }
  return JSON.parse(body);
}

function firstCall(mock: Mock<typeof fetch>): {
  url: string;
  init: RequestInit;
} {
  const call = mock.mock.calls.at(0);
  if (call === undefined) {
    throw new Error("fetch was not called");
  }
  const [input, init = {}] = call;
  return { url: input instanceof Request ? input.url : input.toString(), init };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("workos plugin", () => {
  it("passes desktopCodePluginSchema with unique action IDs", () => {
    const parsed = desktopCodePluginSchema.parse(plugin);
    const ids = parsed.actions.map((action) => action.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(() => {
      assertPluginManifestSafety(toPluginDescriptor(plugin));
    }).not.toThrow();
  });

  it("returns a failure for a 3xx answer without reading or following it", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("moved", {
        status: 302,
        headers: { Location: "https://evil.example" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await executeAction("list_users", {});

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(firstCall(fetchMock).init.redirect).toBe("manual");
    expect(result).toEqual({
      ok: false,
      status: 302,
      summary:
        "WorkOS list_users answered with a redirect (HTTP 302). BitSentry does not follow redirects from WorkOS.",
    });
  });

  it("reports a redirect even when cancelling its body fails", async () => {
    const body = new ReadableStream({
      cancel() {
        throw new Error("reset");
      },
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(body, { status: 307 })),
    );

    const result = await executeAction("list_users", {});

    expect(result.ok).toBe(false);
    expect(result.status).toBe(307);
    expect(result.summary).toContain("answered with a redirect (HTTP 307)");
  });

  it("refuses sparse arrays instead of skipping their holes", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      executeAction("list_events", { events: Array.from({ length: 1 }) }),
    ).rejects.toThrow("events must contain only non-empty strings");
    await expect(
      executeAction("list_events", { events: new Array<string>(1) }),
    ).rejects.toThrow("events must contain only non-empty strings");
    await expect(
      executeAction("create_organization", {
        name: "Acme",
        domain_data: new Array<unknown>(1),
      }),
    ).rejects.toThrow("domain_data entries must be objects");
    await expect(
      executeAction("api_get", {
        path: "/organizations",
        query: { domains: new Array<string>(1) },
      }),
    ).rejects.toThrow("query.domains must be a string, number, boolean");
    await expect(
      executeAction("api_request", {
        method: "POST",
        path: "/organizations",
        body: new Array<unknown>(1),
      }),
    ).rejects.toThrow("body must be JSON-serializable");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses cyclic, overly nested, and reserved-key JSON payloads", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    await expect(
      executeAction("api_request", {
        method: "POST",
        path: "/organizations",
        body: cyclic,
      }),
    ).rejects.toThrow("body must be JSON-serializable");

    let deep: Record<string, unknown> = { leaf: true };
    for (let depth = 0; depth < 35; depth += 1) {
      deep = { child: deep };
    }
    await expect(
      executeAction("api_request", {
        method: "POST",
        path: "/organizations",
        body: deep,
      }),
    ).rejects.toThrow("body must be JSON-serializable");

    const polluted: unknown = JSON.parse('{"__proto__":{"polluted":true}}');
    await expect(
      executeAction("api_request", {
        method: "POST",
        path: "/organizations",
        body: polluted,
      }),
    ).rejects.toThrow("body must be JSON-serializable");

    const pollutedMeta: unknown = JSON.parse('{"__proto__":"bad"}');
    await expect(
      executeAction("create_organization", {
        name: "Acme",
        metadata: pollutedMeta,
      }),
    ).rejects.toThrow("metadata.__proto__ is not allowed");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("enforces DELETE confirm and declared path params at action definition time", () => {
    expect(() =>
      action("bad_delete", "DELETE /items/{id}", "Delete item.", [
        req("id", "item_..."),
      ]),
    ).toThrow("bad_delete must require confirm for DELETE");

    expect(() =>
      action("bad_route", "GET /items/{missing}", "Get item.", []),
    ).toThrow("bad_route route misses required path param missing");
  });

  it("skips creating a timeout signal when deadline preflight already fails", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");

    await expect(
      executeAction(
        "list_users",
        {},
        { operation: { deadlineAt: Number.NaN } },
      ),
    ).rejects.toThrow("time limit has already passed");
    await expect(
      executeAction(
        "list_users",
        {},
        { operation: { deadlineAt: Date.now() - 10 } },
      ),
    ).rejects.toThrow("time limit has already passed");

    expect(timeoutSpy).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses when the deadline passes between the deadline checks", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    const now = Date.now();
    vi.spyOn(Date, "now")
      .mockReturnValueOnce(now)
      .mockReturnValue(now + 1);

    await expect(
      executeAction(
        "delete_organization",
        { id: "org_1", confirm: true },
        { operation: { deadlineAt: now + 1 } },
      ),
    ).rejects.toThrow(
      "time limit has already passed. Nothing was sent to WorkOS.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a response body larger than the SDK limit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response("{}", {
          status: 200,
          headers: { "Content-Length": String(64 * 1024 * 1024) },
        }),
      ),
    );

    await expect(executeAction("list_users", {})).rejects.toThrow(
      "WorkOS list_users answered with a body larger than",
    );
  });

  it("sends Bearer auth and SDK-style comma-joined array query params on GET", async () => {
    const payload = {
      object: "list",
      data: [
        { id: "org_1", name: "Acme" },
        { id: "org_2", name: "Beta" },
      ],
      list_metadata: { before: null, after: "org_2" },
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    const result = await executeAction("list_organizations", {
      domains: ["acme.com", "beta.io"],
      limit: 20,
      order: "asc",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, init } = firstCall(fetchMock);
    expect(url).toBe(
      "https://api.workos.com/organizations?domains=acme.com%2Cbeta.io&limit=20&order=asc",
    );
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("manual");
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TEST_API_KEY}`,
      Accept: "application/json",
    });
    expect(result).toEqual({
      ok: true,
      status: 200,
      summary: "WorkOS list_organizations returned 2 items",
      data: payload,
    });
  });

  it("URL-encodes path parameters without collapsing segments", async () => {
    const payload = { id: "org_1", external_id: "tenant/prod 1" };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    const result = await executeAction("get_organization_by_external_id", {
      external_id: "tenant/prod 1",
    });

    const { url } = firstCall(fetchMock);
    expect(url).toBe(
      "https://api.workos.com/organizations/external_id/tenant%2Fprod%201",
    );
    expect(result.ok).toBe(true);
    expect(result.data).toEqual(payload);
  });

  it("maps POST bodies and refuses password fields on create_user", async () => {
    const created = { id: "user_1", email: "oncall@example.com" };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(created, 201));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      executeAction("create_user", {
        email: "oncall@example.com",
        password: "plaintext-password",
      }),
    ).rejects.toThrow("password is not supported");
    expect(fetchMock).not.toHaveBeenCalled();

    const result = await executeAction("create_user", {
      email: "oncall@example.com",
      first_name: "Alex",
      email_verified: true,
      metadata: { team: "sre" },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, init } = firstCall(fetchMock);
    expect(url).toBe("https://api.workos.com/user_management/users");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: `Bearer ${TEST_API_KEY}`,
      "Content-Type": "application/json",
    });
    expect(parseJsonBody(init.body)).toEqual({
      email: "oncall@example.com",
      first_name: "Alex",
      email_verified: true,
      metadata: { team: "sre" },
    });
    expect(result).toEqual({
      ok: true,
      status: 201,
      summary: "WorkOS create_user succeeded",
      data: created,
    });
  });

  it("forwards Idempotency-Key header on audit log event creation", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const event = {
      action: "user.signed_in",
      occurred_at: "2026-01-01T00:00:00Z",
      actor: { id: "user_1", type: "user" },
      targets: [{ id: "org_1", type: "organization" }],
      context: { location: "127.0.0.1" },
    };

    const result = await executeAction("create_audit_log_event", {
      organization_id: "org_1",
      event,
      idempotency_key: "evt-key-123",
    });

    const { url, init } = firstCall(fetchMock);
    expect(url).toBe("https://api.workos.com/audit_logs/events");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      "Idempotency-Key": "evt-key-123",
    });
    expect(parseJsonBody(init.body)).toEqual({
      organization_id: "org_1",
      event,
    });
    expect(result).toEqual({
      ok: true,
      status: 201,
      summary: "WorkOS create_audit_log_event succeeded",
      data: null,
    });
  });

  it("refuses deletes without confirm: true and makes no fetch call", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      executeAction("delete_user", { user_id: "user_1" }),
    ).rejects.toThrow("confirm must be true");
    await expect(
      executeAction("delete_organization", { id: "org_1", confirm: false }),
    ).rejects.toThrow("confirm must be true");
    await expect(
      executeAction("api_request", {
        method: "DELETE",
        path: "/organizations/org_1",
      }),
    ).rejects.toThrow("confirm must be true");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses empty and dot path parameters without calling fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    await expect(executeAction("get_organization", { id: "" })).rejects.toThrow(
      "id must be a non-empty string",
    );
    await expect(
      executeAction("get_organization", { id: "." }),
    ).rejects.toThrow('id must not be "." or ".."');
    await expect(
      executeAction("get_organization", { id: ".." }),
    ).rejects.toThrow('id must not be "." or ".."');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses invalid api_get and api_request paths before calling fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const invalidPaths = [
      "organizations",
      "//evil.example/organizations",
      "https://api.workos.com/organizations",
      "/organizations/../api_keys",
      "/organizations/%2e%2e/api_keys",
      "/%2fvault/v1/kv/secret_1",
      "/organizations?limit=10",
      "/organizations#frag",
    ];

    for (const path of invalidPaths) {
      await expect(executeAction("api_get", { path })).rejects.toThrow("path");
      await expect(
        executeAction("api_request", { method: "POST", path }),
      ).rejects.toThrow("path");
    }
    await expect(
      executeAction("api_get", {
        path: "/organizations/..%2fvault/v1/kv/secret_1",
      }),
    ).rejects.toThrow('"." or ".." segments');
    for (const path of ["/vault/v1/kv/secret_1", "/%76ault/v1/kv/secret_1"]) {
      await expect(executeAction("api_get", { path })).rejects.toThrow(
        "needs write approval",
      );
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps non-2xx JSON errors with truncation and never leaks apiKey", async () => {
    const longDetail = `${"x".repeat(350)} ${TEST_API_KEY}`;
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          code: "invalid_request",
          message: `Bad token ${TEST_API_KEY}: ${longDetail}`,
        },
        400,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await executeAction("get_organization", { id: "org_1" });

    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
    expect(result.summary).toContain(
      "WorkOS get_organization failed (HTTP 400)",
    );
    expect(result.summary).toContain("invalid_request");
    expect(result.summary).not.toContain(TEST_API_KEY);
    expect(result.summary.length).toBeLessThanOrEqual(360);

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          code: "unprocessable_entity",
          message: "Validation failed",
          errors: [{ field: "email", code: "email_not_available" }],
        },
        422,
      ),
    );
    const invalid = await executeAction("create_user", {
      email: "taken@example.com",
    });
    expect(invalid.summary).toBe(
      "WorkOS create_user failed (HTTP 422): unprocessable_entity: Validation failed: (email email_not_available)",
    );
  });

  it("returns retryAfter in data for HTTP 429 responses", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        jsonResponse(
          { code: "rate_limit_exceeded", message: "Too many requests" },
          429,
          { "Retry-After": "12" },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await executeAction("list_users", {});

    expect(result).toEqual({
      ok: false,
      status: 429,
      summary:
        "WorkOS list_users failed (HTTP 429): rate_limit_exceeded: Too many requests",
      data: { retryAfter: "12" },
    });
  });

  it("says whether a write may have been applied when WorkOS cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed")),
    );

    await expect(
      executeAction("delete_organization", { id: "org_1", confirm: true }),
    ).rejects.toThrow(
      "WorkOS delete_organization could not reach api.workos.com. WorkOS may have applied the change.",
    );
    await expect(executeAction("list_users", {})).rejects.toThrow(
      "WorkOS list_users could not reach api.workos.com. Nothing was changed.",
    );
  });

  it("refuses before calling fetch when the deadline has passed or the step was cancelled", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      executeAction(
        "list_organizations",
        {},
        { operation: { deadlineAt: Date.now() - 1 } },
      ),
    ).rejects.toThrow(
      "time limit has already passed. Nothing was sent to WorkOS.",
    );
    await expect(
      executeAction(
        "list_organizations",
        {},
        { operation: { signal: AbortSignal.abort() } },
      ),
    ).rejects.toThrow("the step was cancelled. Nothing was sent to WorkOS.");
    await expect(
      executeAction(
        "list_organizations",
        {},
        { operation: { deadlineAt: Number.NaN } },
      ),
    ).rejects.toThrow("time limit has already passed");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts an in-flight request when caller operation signal aborts", async () => {
    const controller = new AbortController();
    let capturedSignal: AbortSignal | undefined;

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          capturedSignal = init?.signal ?? undefined;
          capturedSignal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const pending = executeAction(
      "list_users",
      {},
      { operation: { signal: controller.signal } },
    );
    await Promise.resolve();
    controller.abort(new Error("caller cancelled"));

    await expect(pending).rejects.toThrow("was cancelled");
    expect(capturedSignal?.aborted).toBe(true);
  });
});
