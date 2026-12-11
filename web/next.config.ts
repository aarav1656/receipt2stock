import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// one .env at the repo root serves the app and the scripts
if (existsSync(join(here, "..", ".env"))) process.loadEnvFile(join(here, "..", ".env"));

const config: NextConfig = { reactStrictMode: true, distDir: process.env.NEXT_DIST_DIR || ".next", serverExternalPackages: ["mailauth"], turbopack: {
    root: here,
    // the node build of Base Account pulls optional payment packages; the server render only needs the browser build to resolve
    resolveAlias: { "@base-org/account": "@base-org/account/browser", "@base-org/account/spend-permission": "@base-org/account/spend-permission/browser" },
  },
};

export default config;
