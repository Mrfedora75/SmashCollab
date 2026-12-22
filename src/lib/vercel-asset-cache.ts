/**
 * Nitro 3.0.260610-beta's Vercel preset applies
 * `cache-control: public,max-age=31536000,immutable` to `/assets(.*)` with
 * `continue: true` *before* the filesystem handler. When a hashed chunk is
 * missing (old deploy, bot, or a visitor holding stale HTML), the request
 * falls through to the SSR 404 HTML and that HTML is cached as immutable
 * for a year. Browsers then fail dynamic import (`routes-….js`) because the
 * response is HTML, and they keep the bad response.
 *
 * This patch inserts the same post-filesystem 404 + `no-store` rule that
 * later Nitro Vercel presets emit, and pins HTML documents to revalidate.
 */

export const HTML_CACHE_CONTROL = "public, max-age=0, must-revalidate";
export const MISSING_ASSET_CACHE_CONTROL = "no-store";
export const MISSING_ASSET_SRC = "/assets/(.*)";

export type VercelRoute = {
  src?: string;
  dest?: string;
  handle?: string;
  status?: number;
  headers?: Record<string, string>;
  continue?: boolean;
  [key: string]: unknown;
};

export type VercelBuildConfig = {
  routes?: VercelRoute[];
  [key: string]: unknown;
};

function headerValue(headers: Record<string, string> | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const key = Object.keys(headers).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}

export function isMissingAssetRule(route: VercelRoute): boolean {
  return (
    route.src === MISSING_ASSET_SRC &&
    route.status === 404 &&
    headerValue(route.headers, "cache-control") === MISSING_ASSET_CACHE_CONTROL
  );
}

export function patchVercelAssetCache(config: VercelBuildConfig): VercelBuildConfig {
  const routes = [...(config.routes ?? [])];
  const filesystemIndex = routes.findIndex((route) => route.handle === "filesystem");
  if (filesystemIndex === -1) {
    throw new Error("Vercel output config is missing the filesystem handler");
  }

  if (!routes.some(isMissingAssetRule)) {
    routes.splice(filesystemIndex + 1, 0, {
      src: MISSING_ASSET_SRC,
      status: 404,
      headers: { "cache-control": MISSING_ASSET_CACHE_CONTROL },
    });
  }

  for (const route of routes) {
    if (route.dest && route.src === "/(.*)") {
      route.headers = { ...route.headers, "cache-control": HTML_CACHE_CONTROL };
    }
  }

  return { ...config, routes };
}
