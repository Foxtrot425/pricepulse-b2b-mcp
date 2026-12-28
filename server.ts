#!/usr/bin/env node
/**
 * Dual-Channel Monetization & Lock-In Server (`products/b2b-pricing-diff-mcp/server.ts`)
 *
 * Supports BOTH:
 * 1. Streamable HTTP MCP (`POST /mcp`) + Interactive Web Storefront (`GET /`) for Apify Standby & Cloud SaaS
 * 2. Native `stdio` JSON-RPC 2.0 MCP (`node server.ts --stdio` / `npx -y github:Foxtrot425/pricepulse-b2b-mcp --stdio`)
 *    for instant zero-setup installation inside Claude Desktop, Cursor, Cline, and Windsurf!
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { diffPricingSnapshots, extractPricingTiers } from "./extractor.ts";
import {
  PRESET_SCENARIOS,
  WatchlistVault,
  generateActionableBattlecard,
} from "./lockin_engine.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_HTML_PATH = path.join(__dirname, "public", "index.html");
const DEFAULT_VAULT_PATH =
  process.env.PRICEPULSE_VAULT_PATH ||
  path.join(os.homedir(), ".pricepulse", "watchlist_vault.json");

export const DEMO_SAMPLES = {
  vendorName: PRESET_SCENARIOS[0].vendorName,
  baseline: PRESET_SCENARIOS[0].baseline,
  current: PRESET_SCENARIOS[0].current,
};

async function triggerApifyPayPerEvent(
  eventName: "pricing-tier-extract" | "pricing-snapshot-diff"
): Promise<boolean> {
  const chargeUrl =
    process.env.ACTOR_STANDBY_CHARGE_URL || process.env.APIFY_PPE_URL;
  const token = process.env.APIFY_TOKEN;
  if (!chargeUrl || !token) return false;
  try {
    const resp = await fetch(chargeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ eventName, count: 1 }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export async function handleMcpJsonRpc(
  reqBody: JsonRpcRequest,
  vaultPath = DEFAULT_VAULT_PATH
): Promise<unknown> {
  const id = reqBody.id ?? null;
  const method = reqBody.method ?? "";

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: {
          name: "wolfpack-b2b-pricing-diff-mcp",
          version: "1.1.0",
        },
      },
    };
  }

  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    return null;
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: [
          {
            name: "extract_b2b_pricing",
            description:
              "Deterministically extracts structured SaaS pricing tiers, monthly USD prices, and feature lists from HTML or Markdown with 0 LLM hallucinations.",
            inputSchema: {
              type: "object",
              properties: {
                content: {
                  type: "string",
                  description: "Raw HTML or Markdown text of a B2B pricing page.",
                },
              },
              required: ["content"],
            },
          },
          {
            name: "diff_b2b_pricing",
            description:
              "Compares baseline vs current B2B pricing snapshots and returns stealth price hikes, Enterprise paywall shifts, a ready-to-send Sales Battlecard, and Slack Digest.",
            inputSchema: {
              type: "object",
              properties: {
                baselineContent: { type: "string" },
                currentContent: { type: "string" },
                vendorName: { type: "string" },
              },
              required: ["baselineContent", "currentContent"],
            },
          },
          {
            name: "watch_competitor_pricing",
            description:
              "Stateful Competitor Watchdog: stores each competitor snapshot automatically in the baseline vault and returns diffs + Sales Battlecard since the last check.",
            inputSchema: {
              type: "object",
              properties: {
                competitorId: { type: "string" },
                vendorName: { type: "string" },
                pricingUrl: { type: "string" },
                currentContent: { type: "string" },
              },
              required: ["competitorId", "vendorName", "currentContent"],
            },
          },
        ],
      },
    };
  }

  if (method === "tools/call") {
    const toolName = String(reqBody.params?.name ?? "");
    const args = (reqBody.params?.arguments ?? {}) as Record<string, unknown>;

    if (toolName === "extract_b2b_pricing") {
      await triggerApifyPayPerEvent("pricing-tier-extract");
      const tiers = extractPricingTiers(String(args.content ?? ""));
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ tiers }, null, 2) }],
        },
      };
    }

    if (toolName === "diff_b2b_pricing") {
      await triggerApifyPayPerEvent("pricing-snapshot-diff");
      const report = diffPricingSnapshots(
        String(args.baselineContent ?? ""),
        String(args.currentContent ?? ""),
        String(args.vendorName ?? "Target SaaS")
      );
      const battlecard = generateActionableBattlecard(report);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify({ ...report, battlecard }, null, 2),
            },
          ],
        },
      };
    }

    if (toolName === "watch_competitor_pricing") {
      await triggerApifyPayPerEvent("pricing-snapshot-diff");
      const vault = new WatchlistVault(vaultPath);
      const checked = vault.checkAndRecordSnapshot({
        competitorId: String(args.competitorId ?? "default"),
        vendorName: String(args.vendorName ?? "Competitor"),
        pricingUrl: String(args.pricingUrl ?? ""),
        currentContent: String(args.currentContent ?? ""),
      });
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(checked, null, 2) }],
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
    };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Unsupported JSON-RPC method: ${method}` },
  };
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_048_576) {
        reject(new Error("Payload exceeds 1MB limit"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export function createPricingDiffServer(vaultPath = DEFAULT_VAULT_PATH): http.Server {
  return http.createServer(async (req, res) => {
    const urlObj = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && urlObj.pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({ ok: true, engine: "zero-llm-deterministic", costAed: "0.00" })
      );
      return;
    }

    if (req.method === "GET" && urlObj.pathname === "/api/presets") {
      const presets = PRESET_SCENARIOS.map((p) => {
        const report = diffPricingSnapshots(p.baseline, p.current, p.vendorName);
        const battlecard = generateActionableBattlecard(report);
        return { ...p, report, battlecard };
      });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ presets }, null, 2));
      return;
    }

    if (req.method === "GET" && urlObj.pathname === "/api/demo-diff") {
      const report = diffPricingSnapshots(
        DEMO_SAMPLES.baseline,
        DEMO_SAMPLES.current,
        DEMO_SAMPLES.vendorName
      );
      const battlecard = generateActionableBattlecard(report);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ samples: DEMO_SAMPLES, report, battlecard }, null, 2));
      return;
    }

    if (req.method === "POST" && urlObj.pathname === "/api/diff") {
      try {
        const raw = await readBody(req);
        const parsed = JSON.parse(raw) as {
          baselineContent?: string;
          currentContent?: string;
          vendorName?: string;
        };
        const report = diffPricingSnapshots(
          String(parsed.baselineContent ?? ""),
          String(parsed.currentContent ?? ""),
          String(parsed.vendorName ?? "Custom SaaS")
        );
        const battlecard = generateActionableBattlecard(report);
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ report, battlecard }, null, 2));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({ error: err instanceof Error ? err.message : "Bad JSON" })
        );
      }
      return;
    }

    if (req.method === "POST" && urlObj.pathname === "/api/watchlist/check") {
      try {
        const raw = await readBody(req);
        const parsed = JSON.parse(raw) as {
          competitorId?: string;
          vendorName?: string;
          pricingUrl?: string;
          currentContent?: string;
        };
        const vault = new WatchlistVault(vaultPath);
        const out = vault.checkAndRecordSnapshot({
          competitorId: String(parsed.competitorId ?? "custom"),
          vendorName: String(parsed.vendorName ?? "Competitor"),
          pricingUrl: String(parsed.pricingUrl ?? ""),
          currentContent: String(parsed.currentContent ?? ""),
        });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(out, null, 2));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({ error: err instanceof Error ? err.message : "Bad JSON" })
        );
      }
      return;
    }

    if (req.method === "POST" && urlObj.pathname === "/mcp") {
      try {
        const raw = await readBody(req);
        const rpcReq = JSON.parse(raw) as JsonRpcRequest;
        const rpcRes = await handleMcpJsonRpc(rpcReq, vaultPath);
        if (rpcRes === null) {
          res.writeHead(202).end();
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(rpcRes));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32700,
              message: err instanceof Error ? err.message : "Parse error",
            },
          })
        );
      }
      return;
    }

    if (
      req.method === "GET" &&
      (urlObj.pathname === "/" || urlObj.pathname === "/index.html")
    ) {
      const html = fs.readFileSync(PUBLIC_HTML_PATH, "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Not Found" }));
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  if (process.argv.includes("--stdio")) {
    const rl = readline.createInterface({
      input: process.stdin,
      terminal: false,
    });
    rl.on("line", async (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const reqObj = JSON.parse(trimmed) as JsonRpcRequest;
        const resp = await handleMcpJsonRpc(reqObj);
        if (resp !== null) {
          process.stdout.write(JSON.stringify(resp) + "\n");
        }
      } catch (err) {
        process.stdout.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32700,
              message: err instanceof Error ? err.message : "Parse error",
            },
          }) + "\n"
        );
      }
    });
  } else {
    const isApifyContainer = Boolean(
      process.env.ACTOR_WEB_SERVER_PORT || process.env.APIFY_IS_AT_HOME
    );
    const port = Number(
      process.env.ACTOR_WEB_SERVER_PORT || process.env.PORT || 4310
    );
    const bindHost = isApifyContainer ? "0.0.0.0" : "127.0.0.1";
    const server = createPricingDiffServer();
    server.listen(port, bindHost, () => {
      console.log(
        `[PricePulse MCP & SaaS v1.2] Listening on http://${bindHost}:${port} (MCP: /mcp)`
      );
    });
    const shutdown = (): void => {
      server.close(() => process.exit(0));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }
}
