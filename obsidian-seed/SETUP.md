---
project: all
date: 2026-12-08
status: active
---
# Setup: Obsidian Vault + Local REST API + `mcp-obsidian`

See [[Index]] and [[MEMORY-PROTOCOL]]. Both `uvx` and `npx` are already installed on this laptop.

## Recommended: 1-Command Automated Setup (Windows PowerShell)
Run this single idempotent script from PowerShell (it installs Obsidian if missing, copies all `.md` seed notes into `C:\Users\anves\Projects\obsidian-memory` without overwriting existing edits, installs & configures the `obsidian-local-rest-api` plugin with a local 64-hex key, registers the vault, updates both `.gemini\config\mcp_config.json` and `.gemini\antigravity\mcp_config.json` without touching existing MCP servers, warms `uvx mcp-obsidian`, and launches Obsidian):

```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\anves\Projects\brave-buddies\obsidian-seed\setup-obsidian.ps1
```

Optional custom paths:
```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\anves\Projects\brave-buddies\obsidian-seed\setup-obsidian.ps1 -VaultPath "C:\Users\anves\Projects\obsidian-memory" -SeedPath "C:\Users\anves\Projects\brave-buddies\obsidian-seed"
```

After the script opens Obsidian:
1. Click **"Trust author and enable plugins"** when Obsidian prompts for Community Plugins.
2. In Antigravity, open **Additional Options (...) > MCP Servers** and refresh.
3. If Obsidian regenerates a new API key on first trust, re-run the script once — it reads the live key from `data.json` and syncs both `mcp_config.json` files automatically (never printing the key).

---

## Manual Fallback Setup

### Step 1: Create the Obsidian Vault from `obsidian-seed/`
1. Download and install **Obsidian** from `https://obsidian.md` (if not already installed).
2. Create a folder on disk for your centralized memory vault, for example:
   `C:\Users\anves\Obsidian\Memory` (or `C:\Users\anves\Projects\memory-vault`).
3. Copy **everything inside `obsidian-seed/`** (`Index.md`, `MEMORY-PROTOCOL.md`, `SETUP.md`, and the four folders `Brave Buddies/`, `laptop-ai/`, `DreamTale/`, `Quiet Universe/`) directly into that new vault folder.
4. Open Obsidian -> **Open folder as vault** -> select your new vault folder.

### Step 2: Install & Enable the "Local REST API" Plugin
1. In Obsidian, open **Settings** (gear icon, bottom-left) -> **Community plugins**.
2. Click **Turn on community plugins** (disable Restricted Mode).
3. next to Community plugins, click **Browse**, search for **`Local REST API`** (author: *Adam Coddington*), and click **Install**, then **Enable**.
4. In the left sidebar of Settings, under *Community plugins*, click **Local REST API**:
   - Note the **HTTPS port** (default: **`27124`**, bound to `127.0.0.1` with a local self-signed certificate; `mcp-obsidian` uses HTTPS on `27124` by default).
   - Under **API Key**, click **Copy** to copy your generated bearer key.
   - **Where the key goes:** Keep this key ONLY inside the Local REST API plugin settings and inside your local user-level `mcp_config.json` (Step 3). Never commit it to Git, never save it in a vault note, and never paste it into chat.

> **Important:** Obsidian must be running in the background (minimized is fine) whenever an agent uses `mcp-obsidian`, because the Local REST API is served by the Obsidian desktop process.

### Step 3: Add `mcp-obsidian` to `mcp_config.json`
Open your agent client's `mcp_config.json` (for example, Antigravity's `C:\Users\anves\.gemini\antigravity\mcp_config.json`; or the `mcpServers` block in Claude Desktop / Claude Code / Cursor MCP settings) and merge the `"obsidian"` server entry below into `"mcpServers"`.

Paste the API key you copied in Step 2 between the quotes of `"OBSIDIAN_API_KEY"`:

```json
{
  "mcpServers": {
    "obsidian": {
      "command": "uvx",
      "args": [
        "mcp-obsidian"
      ],
      "env": {
        "OBSIDIAN_API_KEY": "",
        "OBSIDIAN_HOST": "127.0.0.1",
        "OBSIDIAN_PORT": "27124"
      }
    }
  }
}
```

*(If your `mcp_config.json` already has other entries under `"mcpServers"`, add only the `"obsidian": { ... }` property inside `"mcpServers"` and keep `"OBSIDIAN_API_KEY": ""` empty in any shared or version-controlled template.)*

#### Troubleshooting HTTP vs HTTPS
- By default, `mcp-obsidian` connects over HTTPS to `127.0.0.1:27124` and accepts the plugin's self-signed local certificate.
- If a client environment rejects the self-signed certificate, open **Settings -> Local REST API** in Obsidian, enable **Enable Non-encrypted (HTTP) Server** (port `27123`, loopback `127.0.0.1` only), and add `"OBSIDIAN_PROTOCOL": "http"` with `"OBSIDIAN_PORT": "27123"` in the `"env"` block above.

### Step 4: Verify the Connection
1. Keep Obsidian open with the vault loaded.
2. Restart your agent session (or reload MCP servers in the IDE).
3. Ask the agent: *"Using Obsidian MCP, read `Index.md` and `Brave Buddies/Handoff.md` and summarize open risks."*
4. Fill in missing project details in [[Quiet Universe/Handoff]] once ready.
