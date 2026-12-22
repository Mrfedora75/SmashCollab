import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { patchVercelAssetCache } from "../src/lib/vercel-asset-cache.ts";

const configPath = resolve(".vercel/output/config.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));
writeFileSync(configPath, `${JSON.stringify(patchVercelAssetCache(config), null, 2)}\n`);
console.log(`Patched ${configPath}: missing /assets/* now 404 with Cache-Control: no-store`);
