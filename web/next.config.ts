import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// one .env at the repo root serves the app and the scripts
if (existsSync(join(here, "..", ".env"))) process.loadEnvFile(join(here, "..", ".env"));

const config: NextConfig = { reactStrictMode: true, serverExternalPackages: ["mailauth"], turbopack: { root: here } };

export default config;
