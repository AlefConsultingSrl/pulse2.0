export function pulseViteBase(mode: string): string {
  return mode === "development" ? "/pulse/" : "/";
}

export function pulseRouterBasename(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

export function pulseServerFnBase(mode: string): string {
  return mode === "development" ? "/pulse/_serverFn" : "/_serverFn";
}
