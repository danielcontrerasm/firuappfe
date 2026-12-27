import { execFileSync } from "node:child_process";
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
