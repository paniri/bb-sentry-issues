import { register } from "node:module";
import { pathToFileURL } from "node:url";

register("./tests/test-loader.mjs", pathToFileURL("./"));

// Each test that exercises Sentry supplies its own transport, including background refreshes.
globalThis.fetch = async () => { throw new Error("Missing test transport"); };
