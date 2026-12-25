import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerTwiggyTools } from "@/mcp/tools";
import { verifyMcpBearerToken } from "@/mcp/auth";

const mcpHandler = createMcpHandler(
  (server) => {
    registerTwiggyTools(server);
  },
  {
    serverInfo: {
      name: "twiggy-genie",
      version: "1.0.0",
    },
  },
);

const authenticatedHandler = withMcpAuth(
  mcpHandler,
  verifyMcpBearerToken,
  {
    required: true,
    ...(process.env.MCP_RESOURCE_URL
      ? { resourceUrl: process.env.MCP_RESOURCE_URL }
      : {}),
  },
);

export const POST = authenticatedHandler;
export const GET = authenticatedHandler;
export const DELETE = authenticatedHandler;
