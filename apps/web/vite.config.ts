import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

/**
 * The build prerenders pages through a Vite preview server, which React Router marks with this
 * variable. The Worker does not render pages, so it stays out of that one server.
 */
const isPrerendering = (): boolean => process.env["IS_RR_BUILD_REQUEST"] === "yes";

export default defineConfig(({ command, isPreview }) => ({
  plugins: [
    isPrerendering()
      ? null
      : cloudflare({
          viteEnvironment: { name: "worker" },
          // In `vite dev` a browser's page load must reach the Worker: there is no `404.html` to serve yet.
          config: (worker) => {
            if (command === "serve" && !isPreview && worker.assets) worker.assets.not_found_handling = "none";
          },
        }),
    tailwindcss(),
    reactRouter(),
  ],
  // Found at startup, not on the first request: a late find reloads the page, or the Worker with two copies of React Router.
  environments: {
    client: { optimizeDeps: { include: ["react", "react/jsx-dev-runtime", "react-dom/client", "react-router", "react-router/dom", "lucide", "h3-js", "@radix-ui/react-dialog", "@radix-ui/react-switch", "@radix-ui/react-tabs", "@radix-ui/react-toggle-group", "sonner"] } },
    worker: {
      build: { minify: true },
      optimizeDeps: { include: ["react", "react/jsx-dev-runtime", "react-dom/server", "react-router", "lucide", "h3-js", "sonner"] },
    },
  },
  // The host the Worker names when it reads its own static assets.
  server: { allowedHosts: ["assets.internal"] },
  preview: { allowedHosts: ["assets.internal"] },
}));
