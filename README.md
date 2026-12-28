# ⚡ PricePulse MCP — B2B SaaS Pricing Watchdog, Stealth Paywall Detector & Sales Battlecards

[![MCP Protocol](https://img.shields.io/badge/MCP-Streamable_HTTP_2025--03--26-10b981)](https://modelcontextprotocol.io)
[![Engine](https://img.shields.io/badge/Engine-Zero--LLM_Deterministic_(%3C2ms)-3b82f6)](#why-teams-lock-into-pricepulse-3-second-value)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D24.0-339933)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](./LICENSE)

**Stop checking competitor pricing pages by hand — and never burn LLM tokens on HTML parsing again.**

**PricePulse MCP** is a deterministic, sub-2ms **Model Context Protocol (MCP) Server & REST Watchdog** built for AI coding/RevOps agents (`Claude Desktop`, `Cursor`, `Cline`, `Windsurf`), SaaS founders, and B2B sales teams.

---

## 🔥 Why Teams Lock Into PricePulse (3-Second Value)

| Pain Without PricePulse | With PricePulse MCP (`< 2ms` · `0` Hallucinations) |
| :--- | :--- |
| Manually checking 15 rival `/pricing` pages every Friday | **Stateful Baseline Vault (`watch_competitor_pricing`)** remembers past snapshots automatically |
| Missing stealth Enterprise paywall moves (`SSO`, `Audit Logs`, `SOC2`) | **Automatic Paywall-Shift Detection** flags features moved from `Pro` ➔ `Enterprise` |
| Raw HTML/JSON dumps nobody in Sales reads | **Ready-to-Send Sales Battlecards & `#competitive-intel` Slack Digests** generated on every change |
| `$0.15+` per page in slow, hallucination-prone LLM scraping | **`$0.02–$0.04` Pay-Per-Event** (or self-hosted/Docker) with 100% deterministic accuracy |

---

## 🔌 10-Second Setup for Cline, Claude Desktop & Cursor

### Option A: Zero-Key Local `stdio` Mode (Node.js >= 24, Zero `npm install`)
Add this block to `cline_mcp_settings.json`, `claude_desktop_config.json`, or `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "pricepulse-watchdog": {
      "command": "npx",
      "args": ["-y", "github:Foxtrot425/pricepulse-b2b-mcp", "--stdio"]
    }
  }
}
```

### Option B: Remote Streamable HTTP Mode (`POST /mcp` — Apify Standby / Cloud)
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

### Exposed MCP Tools
1. **`watch_competitor_pricing`** *(Stateful Baseline Vault)*: Pass `competitorId`, `vendorName`, and `currentContent`. Automatically compares against the stored baseline, appends to the 90-snapshot audit history, and returns visual diffs + a **Sales Battlecard**.
2. **`diff_b2b_pricing`**: Stateless comparison between `baselineContent` and `currentContent`, returning `severity` (`NONE` | `LOW` | `MEDIUM` | `HIGH` | `CRITICAL_PRICE_HIKE`), `paywallShifts`, `battlecard`, and `slackDigestMarkdown`.
3. **`extract_b2b_pricing`**: Extracts normalized pricing tiers (`Free`, `Starter`, `Pro`, `Team`, `Scale`, `Enterprise`), USD monthly rates, and feature allowances from raw HTML or Markdown.

---

## 🚀 Local & Docker Quickstart (Zero External Dependencies)

Requires **Node.js 24+** (`0` npm packages needed — runs natively with TypeScript type-stripping):

```bash
git clone https://github.com/Foxtrot425/pricepulse-b2b-mcp.git
cd pricepulse-b2b-mcp
node server.ts
# Interactive Web Dashboard & Live Battlecard Sandbox: http://127.0.0.1:4310
# Streamable HTTP MCP Endpoint: POST http://127.0.0.1:4310/mcp
```

Or via Docker:
```bash
docker build -t pricepulse-mcp .
docker run -p 4310:4310 pricepulse-mcp
```

---

## 🎯 Example Output (`Sales Battlecard + Slack Digest`)

```text
🚨 [PricePulse Watchdog] CloudScale AI: Pro hiked +25.32% ($79 -> $99/mo) + 2 feature(s) locked behind Enterprise
• Pro Price: $79 ➔ $99/mo (+25.32%)
• 🔒 Paywall Shift: SSO SAML authentication moved Pro ➔ Enterprise
• 🔒 Paywall Shift: Audit logs (90 days) moved Pro ➔ Enterprise
• 🎯 Sales Play: Prospects using CloudScale AI just hit friction: Pro jumped from $79 to $99/mo (+25.32%) while "SSO SAML authentication, Audit logs (90 days)" moved behind Enterprise. Pitch our transparent lock-in rate with those features included on day one.
```

---

## 📄 License
MIT License — see [LICENSE](./LICENSE).
