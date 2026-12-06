import type { Logger } from "pino";
import { sourcePolicy } from "../domain/model.js";
import type { SourceContext } from "./context.js";

/** One bounded scheduler for managed evidence and existing subscription consumers. */
export class SourceScheduler {
	private timer: ReturnType<typeof setInterval> | undefined;
	private ticking: Promise<void> | undefined;
	constructor(
		private readonly context: SourceContext,
		private readonly logger: Logger,
		private readonly activeIds: () => string[],
		private readonly read: (
			id: string,
		) => { id: string; nextAttemptAt: number; connection?: string } | null,
		private readonly poll: (id: string) => Promise<void>,
	) {}
	start() {
		this.timer = setInterval(() => {
			void this.tick();
		}, sourcePolicy.tickMs);
		this.timer.unref();
		void this.tick();
	}
	private tick(): Promise<void> {
		if (this.ticking || this.context.signal.aborted)
			return this.ticking ?? Promise.resolve();
		const task = (async () => {
			const due = new Set(this.activeIds());
			const running = new Map<string, Promise<void>>();
			while ((due.size || running.size) && !this.context.signal.aborted) {
				const owned = new Set(this.activeIds());
				for (const id of due) {
					if (running.size >= sourcePolicy.concurrentRefreshes) break;
					const source = owned.has(id) ? this.read(id) : null;
					if (!source || source.nextAttemptAt > this.context.now()) {
						due.delete(id);
						continue;
					}
					const slot = source.connection ?? id;
					if (running.has(slot)) continue;
					due.delete(id);
					const task = this.poll(id)
						.catch(() => this.logFailure(id))
						.finally(() => running.delete(slot));
					running.set(slot, task);
				}
				if (running.size) await Promise.race(running.values());
			}
			await Promise.all(running.values());
		})().catch(() => {
			this.logFailure();
		});
		this.ticking = task;
		void task.finally(() => {
			this.ticking = undefined;
		});
		return task;
	}
	private logFailure(sourceId?: string) {
		this.logger.warn(
			{ event: "acquisition.scheduler_failed", sourceId },
			"Source scheduler will retry.",
		);
	}
	async close() {
		if (this.timer) clearInterval(this.timer);
		await this.ticking;
	}
}
