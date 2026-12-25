import type {
  McpServer,
  ServerContext,
} from "@modelcontextprotocol/server";
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  SearchRestaurantsInputSchema,
  ToolEnvelopeSchema,
  TrackOrderInputSchema,
  ViewCartInputSchema,
} from "@/domain/schemas";
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "@/db/repositories";

function getUserId(ctx: ServerContext) {
  const userId = ctx.http?.authInfo?.extra?.userId;
  if (typeof userId !== "string" || userId.length === 0) {
    throw new CommerceError(
      "NOT_FOUND",
      "Authenticated user id is missing.",
    );
  }
  return userId;
}

function success(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: {
      ok: true,
      data,
    },
  };
}

function failure(error: unknown) {
  const message =
    error instanceof Error ? error.message : "Unexpected MCP tool error.";
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
    structuredContent: {
      ok: false,
      data: null,
      error: message,
    },
  };
}

export function registerTwiggyTools(server: McpServer) {
  server.registerTool(
    "search_restaurants",
    {
      title: "Search restaurants",
      description:
        "Search restaurants and dishes using the authenticated profile.",
      inputSchema: SearchRestaurantsInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (input, ctx) => {
      try {
        return success(
          await searchRestaurants(getUserId(ctx), input),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get menu",
      description:
        "Get a restaurant menu with diet and allergen policy flags.",
      inputSchema: GetMenuInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (input, ctx) => {
      try {
        return success(await getMenu(getUserId(ctx), input.restaurantId));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add to cart",
      description:
        "Add a dish to the authenticated user's cart after policy checks.",
      inputSchema: AddToCartInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (input, ctx) => {
      try {
        return success(
          await addToCart(
            getUserId(ctx),
            input.dishId,
            input.quantity,
          ),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "view_cart",
    {
      title: "View cart",
      description: "View the authenticated user's current cart.",
      inputSchema: ViewCartInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (_input, ctx) => {
      try {
        return success(await viewCart(getUserId(ctx)));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview order",
      description:
        "Compute cart totals and ETA, and create a confirmation id when all overrides are satisfied.",
      inputSchema: PreviewOrderInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (input, ctx) => {
      try {
        return success(
          await previewOrder(getUserId(ctx), input),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "place_order",
    {
      title: "Place order",
      description:
        "Place an order using a valid, unexpired confirmation id.",
      inputSchema: PlaceOrderInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (input, ctx) => {
      try {
        return success(
          await placeOrder(getUserId(ctx), input.confirmationId),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "track_order",
    {
      title: "Track order",
      description: "Read the current status of an authenticated user's order.",
      inputSchema: TrackOrderInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (input, ctx) => {
      try {
        return success(
          await trackOrder(getUserId(ctx), input.orderId),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel order",
      description:
        "Cancel an order only while it is PLACED or ACCEPTED.",
      inputSchema: CancelOrderInputSchema,
      outputSchema: ToolEnvelopeSchema,
    },
    async (input, ctx) => {
      try {
        return success(
          await cancelOrder(getUserId(ctx), input.orderId),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );
}
