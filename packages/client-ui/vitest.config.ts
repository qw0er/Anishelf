import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		environment: "node",
		// Resolve the schema extension's extensionless ESM imports through Vite.
		server: { deps: { inline: ["codemirror-json-schema"] } },
		setupFiles: ["test/setup.ts"],
		maxWorkers: Math.min(8, availableParallelism()),
		include: ["test/**/*.test.{ts,tsx}"],
	},
});
