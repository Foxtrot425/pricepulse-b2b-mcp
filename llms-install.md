# LLM / Cline Automatic Installation Guide — PricePulse MCP

This file provides deterministic, copy-paste setup instructions so **Cline**, **Claude Desktop**, **Cursor**, or **Windsurf** can install and verify **PricePulse B2B Pricing & Paywall Watchdog (`Foxtrot425/pricepulse-b2b-mcp`)** with zero API keys required.

## Recommended Local / Cline Setup (`stdio` — Zero Dependencies, No API Key Needed)

Prerequisite: **Node.js >= 24.0.0** (`node -v`).

1. Clone the repository into your MCP servers directory (e.g., `~/Documents/Cline/MCP/pricepulse-b2b-mcp`):
   ```bash
   git clone https://github.com/Foxtrot425/pricepulse-b2b-mcp.git
   cd pricepulse-b2b-mcp
   ```
   *(No `npm install` is required — PricePulse uses zero third-party packages and runs natively on Node.js 24+.)*

2. Add `"pricepulse-watchdog"` to `cline_mcp_settings.json` (or `claude_desktop_config.json` / `.cursor/mcp.json`), replacing `/ABSOLUTE/PATH/TO/` with the cloned path:
   ```json
   {
     "mcpServers": {
       "pricepulse-watchdog": {
         "command": "node",
         "args": ["/ABSOLUTE/PATH/TO/pricepulse-b2b-mcp/server.ts", "--stdio"]
       }
     }
   }
   ```
   *(Alternatively, one-liner via `npx` on Node 24+: `"command": "npx", "args": ["-y", "github:Foxtrot425/pricepulse-b2b-mcp", "--stdio"]`.)*

3. Verify via JSON-RPC `tools/list`:
   ```bash
   printf '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n' | node server.ts --stdio
   ```
   Expected tools returned: `extract_b2b_pricing`, `diff_b2b_pricing`, `watch_competitor_pricing`.
