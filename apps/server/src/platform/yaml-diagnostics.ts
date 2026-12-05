import type { Document, LineCounter, ParsedNode } from "yaml";

export function yamlLocation(
	document: Document,
	lines: LineCounter,
	path: readonly (string | number)[],
): string {
	const field = path
		.map((key) => String(key).replaceAll("~", "~0").replaceAll("/", "~1"))
		.join("/");
	for (let length = path.length; length >= 0; length--) {
		const node = document.getIn(path.slice(0, length), true) as
			| ParsedNode
			| undefined;
		if (node?.range) {
			const { line, col } = lines.linePos(node.range[0]);
			return `/${field} at line ${line}, column ${col}`;
		}
	}
	return `/${field}`;
}

export function yamlFieldPath(pointer: string): string[] {
	return pointer
		.split("/")
		.slice(1)
		.map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
}
