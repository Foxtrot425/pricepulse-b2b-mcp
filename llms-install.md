# LLM / Cline Automatic Installation Guide — PricePulse MCP

This guide allows AI coding agents (Cline, Claude Code, Cursor) to install and verify **PricePulse MCP** automatically.

## Option A: Remote Streamable HTTP MCP (Recommended — Zero Local Setup)
Add `"pricepulse-watchdog"` to the user's MCP settings JSON (`cline_mcp_settings.json`, `claude_desktop_config.json`, or `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "pricepulse-watchdog": {
      "url": "https://apify.com/actors/b2b-pricing-paywall-diff-mcp/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_API_TOKEN>"
      }
    }
  }
}
```

## Option B: Local Zero-Dependency Server (Node.js >= 24)
1. Clone the repository:
   ```bash
   git clone https://github.com/Foxtrot425/pricepulse-b2b-mcp.git
   cd pricepulse-b2b-mcp
   ```
2. Start the server (no `npm install` needed — uses Node 24 native TypeScript execution):
   ```bash
   node server.ts
   ```
3. Verify health check:
   ```bash
   curl http://127.0.0.1:4310/healthz
   ```
4. Register `"http://127.0.0.1:4310/mcp"` as a Streamable HTTP MCP server in your client configuration.
