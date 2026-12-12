import type { Logger } from "pino";
import { DomainError } from "../../../../shared/errors.js";
import type { ResourceSettingsCoordinator } from "../../public.js";
import type { PersistentSettings, SettingsStore } from "../settings.js";
export type SettingsUpdate = Partial<PersistentSettings>;
/** System owns every setting write; Resources coordinates only resource-related changes. */
export class SettingsApplication {
	constructor(
		private readonly configuration: Pick<SettingsStore, "settings"> & {
			patchSettings(
				patch: Partial<PersistentSettings>,
			): Promise<Readonly<PersistentSettings>>;
		},
		private readonly resources: ResourceSettingsCoordinator,
		private readonly logger: Logger,
		private readonly metadataKeys: readonly string[],
	) {}
	get defaultMetadataProvider() {
		return this.metadataKeys[0];
	}
	getSettings(): Readonly<PersistentSettings> {
		return { ...this.configuration.settings };
	}
	async updateSettings(
		input: SettingsUpdate,
	): Promise<Readonly<PersistentSettings>> {
		const patch: Partial<PersistentSettings> = structuredClone(input);

		if (
			patch.defaultMetadataProvider !== undefined &&
			!this.metadataKeys.includes(patch.defaultMetadataProvider)
		) {
			this.logger.warn(
				{
					event: "settings.unknown_metadata_provider",
					provider: patch.defaultMetadataProvider,
				},
				"Rejected unknown metadata provider.",
			);
			throw new DomainError("INVALID_REQUEST", "Unknown metadata provider.");
		}
		const started = Date.now();
		this.logger.debug(
			{ event: "settings.update_started" },
			"Settings update started.",
		);
		const save = async (patch: Partial<PersistentSettings>) => {
			try {
				return await this.configuration.patchSettings(patch);
			} catch (err) {
				this.logger.error(
					{
						event: "settings.persistence_failed",
						err,
						durationMs: Date.now() - started,
					},
					"Settings persistence failed.",
				);
				throw err;
			}
		};
		const saved =
			patch.resourceRoots === undefined
				? await save(patch)
				: await this.resources.applySettingsChange(patch, save);
		this.logger.info(
			{
				event: "settings.updated",
				fields: Object.keys(patch),
				...(patch.titleDisplayPreference === undefined
					? {}
					: { titleDisplayPreference: patch.titleDisplayPreference }),
				...(patch.defaultMetadataProvider === undefined
					? {}
					: { defaultMetadataProvider: patch.defaultMetadataProvider }),
				durationMs: Date.now() - started,
			},
			"Settings saved.",
		);
		return { ...saved };
	}
}
