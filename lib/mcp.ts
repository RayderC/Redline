// The Model Context Protocol, just the parts a list of tools needs: how Claude's app talks to Redline. Every request
// stands alone, so there are no sessions to keep. Answers both the 2026-07-28 protocol and the older ones that start
// with "initialize".
import { callTool, INSTRUCTIONS, toolList } from "./claudeTools";
import type { Viewer } from "./trips";

const MODERN = ["2026-07-28"];
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SERVER = { name: "redline", title: "Redline", version: "1.0.0" };
const META = "io.modelcontextprotocol/";

export interface Reply { status: number; body?: unknown }
type Params = Record<string, unknown> & { _meta?: Record<string, unknown> };
type Headers = Record<string, string | string[] | undefined>;

export async function answer(viewer: Viewer, msg: unknown, headers: Headers): Promise<Reply> {
  const m = (msg && typeof msg === "object" && !Array.isArray(msg) ? msg : {}) as { jsonrpc?: string; id?: string | number | null; method?: unknown; params?: Params };
  const fail = (status: number, code: number, message: string, data?: unknown): Reply =>
    ({ status, body: { jsonrpc: "2.0", id: m.id ?? null, error: { code, message, ...(data ? { data } : {}) } } });
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(400, -32600, "Invalid request");
  if (m.id == null) return { status: 202 };      // a notification: nothing to answer

  const params = (m.params && typeof m.params === "object" ? m.params : {}) as Params;
  const asked = params._meta?.[`${META}protocolVersion`];
  const modern = asked !== undefined;
  if (modern) {
    if (!MODERN.includes(String(asked))) return fail(400, -32022, "Unsupported protocol version", { supported: [...MODERN, ...LEGACY], requested: asked });
    if (headers["mcp-protocol-version"] !== asked) return fail(400, -32020, "MCP-Protocol-Version doesn't match the request");
    if (headers["mcp-method"] !== m.method) return fail(400, -32020, "Mcp-Method doesn't match the request");
    if (m.method === "tools/call" && headers["mcp-name"] !== params.name) return fail(400, -32020, "Mcp-Name doesn't match the request");
  }
  const ok = (result: object, lasting = false): Reply => ({
    status: 200,
    body: { jsonrpc: "2.0", id: m.id, result: modern ? { resultType: "complete", ...result, ...(lasting ? { ttlMs: 300_000, cacheScope: "private" } : {}) } : result },
  });

  switch (m.method) {
    case "initialize": {
      const v = String(params.protocolVersion);
      return ok({ protocolVersion: LEGACY.includes(v) ? v : LEGACY[0], capabilities: { tools: {} }, serverInfo: SERVER, instructions: INSTRUCTIONS });
    }
    case "server/discover":
      return ok({ supportedVersions: [...MODERN, ...LEGACY], capabilities: { tools: {} }, instructions: INSTRUCTIONS, _meta: { [`${META}serverInfo`]: SERVER } }, true);
    case "ping": return ok({});
    case "tools/list": return ok({ tools: toolList() }, true);
    case "tools/call": {
      const out = await callTool(viewer, params.name, params.arguments);
      return out ? ok(out) : fail(modern ? 400 : 200, -32602, `Unknown tool: ${String(params.name).slice(0, 60)}`);
    }
    default: return fail(modern ? 404 : 200, -32601, "Method not found");
  }
}
