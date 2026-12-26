import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const api = "https://firuappbe-production.up.railway.app";
const www = new URL("./www/", import.meta.url);

// Use the existing React build without replacing the web server's build/ directory.
execFileSync(process.execPath, [process.env.npm_execpath, "run", "build"], {
  cwd: new URL("../", import.meta.url),
  stdio: "inherit",
  env: {
    ...process.env,
    BUILD_PATH: fileURLToPath(www),
    GENERATE_SOURCEMAP: "false",
    PUBLIC_URL: "/",
    REACT_APP_API_URL: api,
    REACT_APP_WS_URL: api,
  },
});

// The maps use Leaflet. Omit the unused Google Maps placeholder in the WebView.
const index = new URL("index.html", www);
const html = readFileSync(index, "utf8");
writeFileSync(index, html.replace(/<script\b[^>]*YOUR_GOOGLE_MAPS_API_KEY[^>]*><\/script>/, ""));
