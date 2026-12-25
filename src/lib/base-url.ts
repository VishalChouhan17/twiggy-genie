export function getAppOrigin(request: Request) {
  if (process.env.APP_URL) {
    return new URL(process.env.APP_URL).origin;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return new URL(request.url).origin;
}
