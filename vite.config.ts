import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import qrMenuAssetsPlugin from "./scripts/qr-menu-assets-plugin.mjs";

const env = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;

function resolveBasePath(): string {
  const explicit = env?.VITE_BASE_PATH?.trim();
  if (explicit) {
    if (explicit === "/") return "/";
    const normalized = explicit.replace(/^\/+|\/+$/g, "");
    return `/${normalized}/`;
  }

  const repoName = env?.GITHUB_REPOSITORY?.split("/")[1]?.trim();
  if (repoName) {
    return `/${repoName}/`;
  }

  return "/";
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), qrMenuAssetsPlugin()],
  base: resolveBasePath(),
  build: {
    outDir: "docs",
    emptyOutDir: true,
  },
});
