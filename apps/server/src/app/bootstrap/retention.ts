import type Database from "better-sqlite3";
import type { Logger } from "pino";

const day = 86_400_000;

export function startRetention(
	connection: Database.Database,
	logger?: Logger,
): NodeJS.Timeout {
	const sweep = connection.transaction((now: number) => {
		const statements: ReadonlyArray<readonly [string, number]> = [
			["DELETE FROM auth_device_sessions WHERE expires_at <= ?", now],
			[
				"DELETE FROM playback_completions WHERE outcome_state IN ('accepted', 'ignored') AND attempted_at <= ?",
				now,
			],
			[
				"DELETE FROM tracking_operations WHERE state IN ('succeeded', 'cancelled') AND updated_at < ?",
				now - day,
			],
		];
		let deleted = 0;
		for (const [statement, cutoff] of statements)
			deleted += connection.prepare(statement).run(cutoff).changes;
		return deleted;
	});

	const run = () => {
		try {
			const deleted = sweep.immediate(Date.now());
			if (connection.pragma("auto_vacuum", { simple: true }) === 2)
				connection.pragma("incremental_vacuum(128)");
			logger?.info(
				{ event: "database.retention_completed", deleted },
				"Expired database records pruned.",
			);
		} catch (err) {
			logger?.warn(
				{ event: "database.retention_failed", err },
				"Database retention sweep will retry.",
			);
		}
	};

	run();
	return setInterval(run, day).unref();
}
