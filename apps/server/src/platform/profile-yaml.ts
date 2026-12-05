import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import {
	type ProfileYamlDraft,
	type ProfileYamlFile,
	type ProfileYamlResult,
	profileYamlMaxBytes,
} from "@anishelf/contracts/schemas/profile-yaml";
import type { Logger } from "pino";
import { DomainError } from "../shared/errors.js";
import { fingerprint } from "../shared/fingerprint.js";
import { writeStateFile } from "./state-file.js";

export class ProfileYamlEditor<T> {
	private pending: Promise<void> = Promise.resolve();

	constructor(
		private readonly options: {
			path: string;
			filename: string;
			initialContent: string;
			parse(content: string): T;
			prepareApply(catalog: T): Promise<() => void> | (() => void);
		},
	) {}

	async read(): Promise<ProfileYamlFile> {
		const { path, initialContent } = this.options;
		let content: string;
		try {
			if (!(await lstat(path)).isFile())
				throw new Error("Expected a regular configuration file.");
			const file = await open(
				path,
				constants.O_RDONLY |
					(constants.O_NOFOLLOW ?? 0) |
					(constants.O_NONBLOCK ?? 0),
			);
			try {
				if (!(await file.stat()).isFile())
					throw new Error("Expected a regular configuration file.");
				const buffer = Buffer.alloc(profileYamlMaxBytes + 1);
				let offset = 0;
				while (offset < buffer.length) {
					const { bytesRead } = await file.read(buffer, offset);
					if (bytesRead === 0) break;
					offset += bytesRead;
				}
				if (offset > profileYamlMaxBytes)
					throw new Error("File exceeds 1 MiB.");
				content = new TextDecoder("utf-8", {
					fatal: true,
					ignoreBOM: true,
				}).decode(buffer.subarray(0, offset));
			} finally {
				await file.close();
			}
		} catch (cause) {
			if ((cause as NodeJS.ErrnoException).code === "ENOENT")
				return {
					content: initialContent,
					revision: fingerprint(null),
					exists: false,
				};
			throw new DomainError(
				"PROFILE_FILE_UNREADABLE",
				"Cannot open profile YAML.",
				{ cause },
			);
		}
		return { content, revision: fingerprint(content), exists: true };
	}

	validate(content: string): ProfileYamlResult {
		const checked = this.check(content);
		return checked.status === "valid" ? { status: "valid" } : checked;
	}

	apply(draft: ProfileYamlDraft, logger: Logger): Promise<ProfileYamlResult> {
		const result = this.pending.then(async () => {
			const checked = this.check(draft.content);
			if (checked.status === "invalid") return checked;
			try {
				const previous = await this.read();
				this.assertRevision(previous, draft.revision);
				const publish = await this.options.prepareApply(checked.catalog);
				if (!previous.exists || previous.content !== draft.content) {
					await writeStateFile(this.options.path, draft.content, {
						beforeReplace: async () =>
							this.assertRevision(await this.read(), draft.revision),
					});
				} else {
					this.assertRevision(await this.read(), draft.revision);
				}
				publish();
				logger.info(
					{
						event: "configuration.profile_yaml_applied",
						file: this.options.filename,
					},
					"Custom profiles applied.",
				);
				return {
					status: "applied" as const,
					revision: fingerprint(draft.content),
				};
			} catch (cause) {
				logger.warn(
					{
						event: "configuration.profile_yaml_apply_failed",
						file: this.options.filename,
						code: (cause as NodeJS.ErrnoException).code,
					},
					"Could not apply custom profiles.",
				);
				if (cause instanceof DomainError) throw cause;
				throw new DomainError(
					"CONFIG_WRITE_FAILED",
					"Cannot save profile YAML.",
					{ cause },
				);
			}
		});
		this.pending = result.then(
			() => {},
			() => {},
		);
		return result;
	}

	private check(content: string) {
		try {
			if (Buffer.byteLength(content) > profileYamlMaxBytes)
				throw new DomainError("CONFIG_INVALID", "File exceeds 1 MiB.");
			return { status: "valid" as const, catalog: this.options.parse(content) };
		} catch (error) {
			if (!(error instanceof DomainError) || error.code !== "CONFIG_INVALID")
				throw error;
			return {
				status: "invalid" as const,
				detail: error.message.slice(0, 4000),
			};
		}
	}

	private assertRevision(file: ProfileYamlFile, expected: string): void {
		if (file.revision !== expected)
			throw new DomainError(
				"PROFILE_FILE_CHANGED",
				"Profile YAML changed on disk.",
			);
	}
}
