"use client";

import { useEffect, useState } from "react";

type McpConnectModalProps = {
  onClose: () => void;
};

export default function McpConnectModal({ onClose }: McpConnectModalProps) {
  const [token, setToken] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/auth/token");
        if (!res.ok) throw new Error("Unable to generate MCP token.");
        const data = (await res.json()) as { token: string; mcpUrl: string };
        if (active) {
          setToken(data.token);
          setMcpUrl(data.mcpUrl);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load token.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1800);
    } catch {
      setError("Clipboard permission denied. Copy manually from the box.");
    }
  }

  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl || "https://YOUR_DOMAIN/mcp",
          headers: {
            Authorization: `Bearer ${token || "<token>"}`,
          },
        },
      },
    },
    null,
    2,
  );

  const curlSnippet = `curl -X POST ${
    mcpUrl ? mcpUrl.replace(/\/mcp$/, "") : "https://YOUR_DOMAIN"
  }/api/eval/token \\
  -H "content-type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-[#faf7f2] p-6 text-[#1b2631] shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1f6e4a]">
              Remote MCP · Streamable HTTP
            </p>
            <h2 className="mt-1 text-2xl font-semibold">
              Connect Claude, Cursor, or MCP Inspector
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm text-[#5c6773] hover:bg-[#ebe4d8]"
          >
            Close
          </button>
        </div>

        {loading && (
          <p className="mt-5 text-sm text-[#5c6773]">
            Generating your bearer token...
          </p>
        )}
        {error && (
          <p className="mt-4 rounded-xl bg-[#fdebe6] px-3 py-2 text-sm text-[#96321e]">
            {error}
          </p>
        )}

        {!loading && token && (
          <div className="mt-5 space-y-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#5c6773]">
                  Endpoint URL
                </span>
                <button
                  type="button"
                  onClick={() => copyText("url", mcpUrl)}
                  className="text-xs font-semibold text-[#c84b31]"
                >
                  {copiedKey === "url" ? "Copied!" : "Copy URL"}
                </button>
              </div>
              <code className="mt-1 block break-all rounded-xl border border-[#d6cec1] bg-white px-4 py-2.5 text-xs">
                {mcpUrl}
              </code>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#5c6773]">
                  Your Bearer Token (per-user isolated)
                </span>
                <button
                  type="button"
                  onClick={() => copyText("token", token)}
                  className="text-xs font-semibold text-[#c84b31]"
                >
                  {copiedKey === "token" ? "Copied!" : "Copy Token"}
                </button>
              </div>
              <code className="mt-1 block max-h-20 overflow-y-auto break-all rounded-xl border border-[#d6cec1] bg-white px-4 py-2.5 text-xs">
                {token}
              </code>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#5c6773]">
                  Cursor / Claude MCP JSON config
                </span>
                <button
                  type="button"
                  onClick={() => copyText("config", cursorConfig)}
                  className="text-xs font-semibold text-[#c84b31]"
                >
                  {copiedKey === "config" ? "Copied!" : "Copy JSON"}
                </button>
              </div>
              <pre className="mt-1 overflow-x-auto rounded-xl bg-[#1b2631] p-4 text-xs text-[#e6edf3]">
                {cursorConfig}
              </pre>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#5c6773]">
                  Eval token contract (fresh user)
                </span>
                <button
                  type="button"
                  onClick={() => copyText("curl", curlSnippet)}
                  className="text-xs font-semibold text-[#c84b31]"
                >
                  {copiedKey === "curl" ? "Copied!" : "Copy cURL"}
                </button>
              </div>
              <pre className="mt-1 overflow-x-auto rounded-xl bg-[#1b2631] p-4 text-xs text-[#e6edf3]">
                {curlSnippet}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
