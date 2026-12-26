export function getAppOrigin(request: Request) {
  const reqOrigin = new URL(request.url).origin;
  const isLocalRequest =
    reqOrigin.includes("localhost") || reqOrigin.includes("127.0.0.1");

  if (isLocalRequest) {
    return reqOrigin;
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.APP_URL) {
    return new URL(process.env.APP_URL).origin;
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") ?? "https";
  if (forwardedHost) {
    const firstHost = forwardedHost.split(",")[0]?.trim();
    const firstProto = forwardedProto.split(",")[0]?.trim() || "https";
    if (firstHost) {
      return `${firstProto}://${firstHost}`;
    }
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return reqOrigin;
}
