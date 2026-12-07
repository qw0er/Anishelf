import type Database from "better-sqlite3";
import type { Logger } from "pino";

const day = 86_400_000;

export function startRetention(
	connection: Database.Database,
	logger?: Logger,
): NodeJS.Timeout {
	const sweep = connection.transaction((now: number) => {
		const statements: ReadonlyArray<readonly [string, number]> = [
			["DELETE FROM auth_sessions WHERE expires_at <= ?", now],
			["DELETE FROM auth_device_sessions WHERE expires_at <= ?", now],
			["DELETE FROM media_access_links WHERE expires_at <= ?", now],
			[
				`DELETE FROM catalog_operations WHERE created_at < ? OR key IN (
				SELECT key FROM catalog_operations ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET 2000
			)`,
				now - 90 * day,
			],
			[
				`DELETE FROM catalog_reviews_result_proposals WHERE parent_id IN (
				SELECT id FROM catalog_reviews WHERE decision <> 'pending' AND decision_at < ?
			)`,
				now - 30 * day,
			],
			[
				`DELETE FROM tracking_commands WHERE rowid IN (
				SELECT command.rowid FROM tracking_commands AS command
				LEFT JOIN tracking_operations AS operation ON operation.id = command.operation_id
				WHERE (operation.id IS NULL OR operation.revision <> command.revision
					OR operation.state IN ('cancelled', 'succeeded'))
					AND (command.created_at < ? OR command.rowid IN (
						SELECT rowid FROM tracking_commands ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET 2000
					))
			)`,
				now - 90 * day,
			],
			[
				`DELETE FROM acquisition_request_commands WHERE created_at < ?
				AND request_id IN (SELECT id FROM acquisition_requests WHERE state IN ('available', 'missing'))
			`,
				now - 30 * day,
			],
			[
				`DELETE FROM acquisition_candidates WHERE id IN (
				SELECT id FROM (
					SELECT id, coalesce(retired_at, recorded_at) AS last_seen, row_number() OVER (
						PARTITION BY work_key ORDER BY coalesce(retired_at, recorded_at) DESC, rowid DESC
					) AS position
					FROM acquisition_candidates WHERE status = 'skipped' OR retired_at IS NOT NULL
				) WHERE last_seen < ? OR position > 500
			) AND NOT EXISTS (SELECT 1 FROM acquisition_requests WHERE candidate_id = acquisition_candidates.id)
			`,
				now - 90 * day,
			],
			[
				`DELETE FROM preparation_tasks WHERE id IN (
				SELECT id FROM (
					SELECT task.id, task.updated_at_ms, row_number() OVER (
						ORDER BY task.updated_at_ms DESC, task.id
					) AS position
					FROM preparation_tasks AS task
					WHERE task.status IN ('ready', 'failed', 'cancelled')
						AND NOT EXISTS (SELECT 1 FROM prepared_artifacts WHERE task_id = task.id)
				) WHERE updated_at_ms < ? OR position > 200
			)`,
				now - 30 * day,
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
