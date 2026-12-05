import { AcquisitionProfilesFileSchema } from "@anishelf/contracts/acquisition-profiles";
import { TranscodeProfilesFileSchema } from "@anishelf/contracts/schemas/transcode-profiles";
import { yaml, yamlLanguage } from "@codemirror/lang-yaml";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { linter, lintGutter } from "@codemirror/lint";
import { tags } from "@lezer/highlight";
import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { stateExtensions } from "codemirror-json-schema";
import { yamlCompletion, yamlSchemaLinter } from "codemirror-json-schema/yaml";
import { useMemo } from "react";

const theme = EditorView.theme({
	"&": {
		backgroundColor: "var(--surface-container-low)",
		color: "var(--foreground)",
		borderRadius: "var(--radius)",
	},
	"&.cm-focused": { outline: "none" },
	".cm-content": { caretColor: "var(--foreground)", padding: "0.5rem 0" },
	".cm-line": { padding: "0 0.625rem" },
	".cm-gutters": {
		backgroundColor: "var(--surface-container-low)",
		color: "var(--muted-foreground)",
		borderColor: "var(--border)",
	},
	".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--accent)" },
	".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--foreground)" },
	"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": {
		backgroundColor: "var(--primary-soft)",
	},
	".cm-tooltip, .cm-panels": {
		backgroundColor: "var(--card)",
		color: "var(--foreground)",
		borderColor: "var(--border-strong)",
	},
	".cm-tooltip-autocomplete > ul > li[aria-selected]": {
		backgroundColor: "var(--primary-soft)",
		color: "var(--foreground)",
	},
	".cm-panels input, .cm-panels button": {
		backgroundImage: "none",
		backgroundColor: "var(--card)",
		color: "var(--foreground)",
		borderColor: "var(--input)",
	},
});

const highlighting = syntaxHighlighting(
	HighlightStyle.define([
		{
			tag: tags.comment,
			color: "var(--muted-foreground)",
			fontStyle: "italic",
		},
		{ tag: tags.propertyName, color: "var(--primary)" },
		{
			tag: [tags.content, tags.string, tags.special(tags.string)],
			color: "var(--success)",
		},
		{ tag: tags.invalid, color: "var(--destructive)" },
	]),
);

const yamlExtensions = [yaml(), highlighting];

const draftExtensions = [
	yamlLanguage.data.of({ autocomplete: yamlCompletion() }),
	linter(yamlSchemaLinter()),
	lintGutter(),
];

const schemas = {
	acquisition: stateExtensions(AcquisitionProfilesFileSchema),
	transcode: stateExtensions(TranscodeProfilesFileSchema),
};

const basicSetup = { highlightSelectionMatches: false };

export default function ProfileYamlField({
	kind,
	value,
	labelledBy,
	errorId,
	readOnly = false,
	preview = false,
	onChange,
}: {
	kind: keyof typeof schemas;
	value: string;
	labelledBy: string;
	errorId?: string | undefined;
	readOnly?: boolean;
	preview?: boolean;
	onChange?(value: string): void;
}) {
	const extensions = useMemo(
		() => [
			...yamlExtensions,
			...(preview ? [] : [...draftExtensions, ...schemas[kind]]),
			EditorView.contentAttributes.of({
				"aria-labelledby": labelledBy,
				...(preview ? { tabindex: "0" } : {}),
				...(errorId
					? { "aria-invalid": "true", "aria-describedby": errorId }
					: {}),
				autocapitalize: "off",
				spellcheck: "false",
			}),
		],
		[kind, labelledBy, errorId, preview],
	);

	return (
		<CodeMirror
			value={value}
			{...(onChange ? { onChange } : {})}
			readOnly={readOnly || preview}
			editable={!preview}
			extensions={extensions}
			basicSetup={basicSetup}
			indentWithTab={false}
			theme={theme}
			height={preview ? "9rem" : "max(10rem, 36dvh)"}
			className="min-w-0 rounded-[var(--radius)] border border-input text-sm focus-within:border-ring"
		/>
	);
}
