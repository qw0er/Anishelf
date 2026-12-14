import { JackettConfigurationFile } from "./configuration.js";
import type { JackettBootstrapState } from "./model.js";

export type BootstrapState = JackettBootstrapState;

/** Stored inside acquisition/jackett.json alongside Jackett connection settings. */
export class JackettBootstrapStateFile {
	private readonly config: JackettConfigurationFile;
	constructor(dataDir: string) {
		this.config = new JackettConfigurationFile(dataDir);
	}
	read(): Promise<BootstrapState | null> {
		return this.config.readBootstrap();
	}
	write(value: BootstrapState): Promise<void> {
		return this.config.writeBootstrap(value);
	}
}
