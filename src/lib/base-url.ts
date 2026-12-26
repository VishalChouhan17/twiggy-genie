export function getAppOrigin(request: Request) {
  const reqOrigin = new URL(request.url).origin;
  const isLocalRequest =
    reqOrigin.includes("localhost") || reqOrigin.includes("127.0.0.1");

  if (isLocalRequest) {
    return reqOrigin;
  }
  if (process.env.APP_URL) {
    return new URL(process.env.APP_URL).origin;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return reqOrigin;
}
