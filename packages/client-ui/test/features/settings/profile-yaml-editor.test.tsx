// @vitest-environment happy-dom
import { EditorView } from "@uiw/react-codemirror";
import { afterEach, expect, test, vi } from "vitest";
import * as api from "../../../src/shared/api/client.js";
import { ProfileYamlEditor } from "../../../src/shared/components/profile-yaml-editor.js";
import "../../../src/shared/i18n.js";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "../../support/query-test-utils.js";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

test("keeps a conflicted draft and applies only after explicitly loading the disk version", async () => {
	const path = "/api/acquisition/profiles/yaml";
	const initial = "version: 1\nprofiles: []\n";
	const draft = `# draft\n${initial}`;
	const disk = `# changed on disk\n${initial}`;
	const applied = vi.fn();
	let stale = false;
	const request = vi
		.spyOn(api, "request")
		.mockImplementation(async (_path, method) => {
			if (method === "GET")
				return stale
					? { content: disk, revision: "disk", exists: true }
					: { content: initial, revision: "initial", exists: true };
			if (method === "POST")
				return { status: "invalid", detail: "Invalid field at line 2" };
			if (stale) return { status: "applied", revision: "disk" };
			stale = true;
			throw new api.ApiClientError({
				kind: "http",
				status: 409,
				code: "PROFILE_FILE_CHANGED",
				message: "File changed",
			});
		});
	render(<ProfileYamlEditor kind="acquisition" onApplied={applied} />);
	fireEvent.click(screen.getByRole("button", { name: "Edit custom profiles" }));
	const editor = await screen.findByRole("textbox", { name: "YAML content" });
	const container = editor.closest<HTMLElement>(".cm-editor");
	if (!container) throw new Error("Expected a CodeMirror editor.");
	const view = EditorView.findFromDOM(container);
	if (!view) throw new Error("Expected a CodeMirror view.");
	act(() => {
		view.dispatch({
			changes: { from: 0, to: view.state.doc.length, insert: draft },
		});
	});
	fireEvent.click(screen.getByRole("button", { name: "Validate" }));
	await screen.findByText("Invalid field at line 2");
	expect(view.state.doc.toString()).toBe(draft);
	fireEvent.click(screen.getByRole("button", { name: "Save and apply" }));
	fireEvent.click(
		await screen.findByRole("button", { name: "Read disk version" }),
	);
	const diskPreview = await screen.findByRole("textbox", {
		name: "Current YAML on disk",
	});
	expect(diskPreview.getAttribute("aria-readonly")).toBe("true");
	expect(diskPreview.getAttribute("contenteditable")).toBe("false");
	expect(diskPreview.textContent).toContain("# changed on disk");
	expect(view.state.doc.toString()).toBe(draft);
	expect(applied).not.toHaveBeenCalled();
	fireEvent.click(
		screen.getByRole("button", { name: "Replace draft with disk version" }),
	);
	const updated = await screen.findByRole("textbox", { name: "YAML content" });
	expect(updated.textContent).toContain("# changed on disk");
	fireEvent.click(screen.getByRole("button", { name: "Save and apply" }));
	await waitFor(() => expect(applied).toHaveBeenCalledOnce());
	expect(request).toHaveBeenLastCalledWith(
		path,
		"PUT",
		{},
		{ content: disk, revision: "disk" },
	);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
