import type {
	ProfileYamlDraft,
	ProfileYamlFile,
	ProfileYamlResult,
} from "@anishelf/contracts/schemas/profile-yaml";
import { useMutation, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "../api/client.js";
import {
	applyProfileYaml,
	getProfileYaml,
	type ProfileYamlKind,
	validateProfileYaml,
} from "../api/profile-yaml.js";
import { getErrorTranslationKey } from "../lib/error-translation.js";
import { ActionButton } from "./ui/action-button.js";
import { Button } from "./ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "./ui/dialog.js";
import { InlineError } from "./ui/inline-error.js";
import { LoadingState } from "./ui/loading-state.js";
import { toast } from "./ui/toast.js";

const ProfileYamlField = lazy(() => import("./profile-yaml-field.js"));

const files = {
	acquisition: {
		filename: "acquisition-profiles.yaml",
		example: `version: 1
profiles:
  - id: custom:hd
    name: HD
    levels:
      - name: 1080p
        match: { resolutions: [1080] }
        acceptAfterMinutes: 0
      - name: 720p
        match: { resolutions: [720] }
        acceptAfterMinutes: 120`,
	},
	transcode: {
		filename: "transcode-profiles.yaml",
		example: `version: 2
profiles:
  - id: custom:h264
    name: H.264
    description: H.264 video and stereo AAC audio.
    container: matroska
    video:
      encoder: libx264
      codec: h264
      options: { crf: 23 }
    audio:
      encoder: aac
      codec: aac
      channels: 2`,
	},
} satisfies Record<ProfileYamlKind, { filename: string; example: string }>;

function normalizeLineEndings(content: string) {
	return content.replace(/\r\n?/g, "\n");
}

function draftContent(value: string, original: string) {
	if (value === normalizeLineEndings(original)) return original;
	if (
		original.includes("\r\n") &&
		!original.replaceAll("\r\n", "").includes("\n")
	)
		return value.replaceAll("\n", "\r\n");
	return value;
}

export function ProfileYamlEditor({
	kind,
	disabled,
	onApplied,
}: {
	kind: ProfileYamlKind;
	disabled?: boolean;
	onApplied(): void;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [locked, setLocked] = useState(false);
	function close() {
		setLocked(false);
		setOpen(false);
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next || !locked) setOpen(next);
			}}
		>
			<DialogTrigger render={<Button variant="outline" disabled={disabled} />}>
				{t("profileYaml.edit")}
			</DialogTrigger>
			<DialogContent className="sm:max-w-3xl" showCloseButton={!locked}>
				<DialogHeader>
					<DialogTitle>{files[kind].filename}</DialogTitle>
					<DialogDescription>{t("profileYaml.description")}</DialogDescription>
				</DialogHeader>
				{open && (
					<YamlDraft
						kind={kind}
						onLockChange={setLocked}
						onDiscard={close}
						onApplied={() => {
							onApplied();
							close();
							toast.add({ type: "success", title: t("profileYaml.applied") });
						}}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}

function YamlDraft({
	kind,
	onLockChange,
	onDiscard,
	onApplied,
}: {
	kind: ProfileYamlKind;
	onLockChange(value: boolean): void;
	onDiscard(): void;
	onApplied(): void;
}) {
	const { t } = useTranslation();
	const editorId = useId();
	const { example } = files[kind];
	const file = useQuery({
		queryKey: ["profile-yaml", kind],
		queryFn: ({ signal }) => getProfileYaml(kind, { signal }),
		gcTime: 0,
	});
	const [draft, setDraft] = useState<{
		value: string;
		base: ProfileYamlFile;
	}>();
	const base = draft?.base ?? file.data;
	const value = draft?.value ?? normalizeLineEndings(base?.content ?? "");
	const dirty =
		base !== undefined && value !== normalizeLineEndings(base.content);
	const [feedback, setFeedback] = useState<ProfileYamlResult>();
	const [error, setError] = useState<unknown>();
	const [conflict, setConflict] = useState(false);
	const disk = useMutation({
		mutationFn: () => getProfileYaml(kind),
	});
	const edit = useMutation({
		mutationFn: ({
			draft,
			apply,
		}: {
			draft: ProfileYamlDraft;
			apply: boolean;
		}) =>
			apply
				? applyProfileYaml(kind, draft)
				: validateProfileYaml(kind, draft.content),
		onSuccess: (result) => {
			setFeedback(result);
			if (result.status === "applied") {
				console.info("[Settings] Custom profiles applied.", kind);
				onApplied();
			}
		},
		onError: (failure, { apply }) => {
			setError(failure);
			if (
				failure instanceof ApiClientError &&
				failure.code === "PROFILE_FILE_CHANGED"
			)
				setConflict(true);
			console.warn(
				"[Settings] Profile YAML request failed.",
				kind,
				apply ? "apply" : "validate",
			);
		},
		onSettled: (result) => {
			if (result?.status !== "applied") onLockChange(dirty);
		},
	});
	function change(value: string, base: ProfileYamlFile) {
		setDraft({ value, base });
		setFeedback(undefined);
		setError(undefined);
		onLockChange(value !== normalizeLineEndings(base.content));
	}
	function submit(apply: boolean) {
		if (!base || edit.isPending) return;
		onLockChange(true);
		setError(undefined);
		setFeedback(undefined);
		edit.mutate({
			draft: {
				content: draftContent(value, base.content),
				revision: base.revision,
			},
			apply,
		});
	}
	function message(failure: unknown) {
		return t(getErrorTranslationKey(failure) ?? "errors.requestFailed");
	}

	if (file.isPending) return <LoadingState label={t("profileYaml.loading")} />;
	if (!base)
		return (
			<InlineError>
				<p>{message(file.error)}</p>
				<Button variant="outline" onClick={() => void file.refetch()}>
					{t("profileYaml.readDisk")}
				</Button>
			</InlineError>
		);
	return (
		<>
			<details className="text-sm">
				<summary className="cursor-pointer">{t("profileYaml.example")}</summary>
				<p className="mt-2 text-muted-foreground">
					{t(`profileYaml.${kind}Help`)}
				</p>
				<pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-muted p-3">
					{example}
				</pre>
			</details>
			<div className="grid min-w-0 gap-2">
				<p id={editorId} className="text-sm font-medium">
					{t("profileYaml.content")}
				</p>
				{!base.exists && (
					<p className="text-sm text-muted-foreground">
						{t("profileYaml.newFile")}
					</p>
				)}
				<Suspense
					fallback={
						<div className="h-[36dvh] min-h-40">
							<LoadingState label={t("profileYaml.loading")} />
						</div>
					}
				>
					<ProfileYamlField
						key={base.revision}
						kind={kind}
						labelledBy={editorId}
						value={value}
						readOnly={edit.isPending}
						errorId={
							feedback?.status === "invalid"
								? `${editorId}-feedback`
								: undefined
						}
						onChange={(value) => change(value, base)}
					/>
				</Suspense>
				<div className="min-h-5 text-sm">
					{feedback?.status === "invalid" && (
						<InlineError
							id={`${editorId}-feedback`}
							className="max-h-36 overflow-auto whitespace-pre-wrap break-words"
						>
							{feedback.detail}
						</InlineError>
					)}
					{feedback?.status === "valid" && (
						<p role="status">{t("profileYaml.valid")}</p>
					)}
					{conflict ? (
						<InlineError>
							<p>{t("errors.api.PROFILE_FILE_CHANGED")}</p>
							<ActionButton
								variant="outline"
								label={t("profileYaml.readDisk")}
								disabled={disk.isPending || edit.isPending}
								aria-busy={disk.isPending}
								onClick={() => disk.mutate()}
							/>
							{disk.error && <p>{message(disk.error)}</p>}
							{disk.data && (
								<>
									<p id={`${editorId}-disk`} className="font-medium">
										{t("profileYaml.diskVersion")}
									</p>
									<Suspense
										fallback={<LoadingState label={t("profileYaml.loading")} />}
									>
										<ProfileYamlField
											kind={kind}
											labelledBy={`${editorId}-disk`}
											preview
											value={normalizeLineEndings(disk.data.content)}
										/>
									</Suspense>
									<Button
										variant="outline"
										onClick={() => {
											if (!disk.data) return;
											change(
												normalizeLineEndings(disk.data.content),
												disk.data,
											);
											setConflict(false);
											disk.reset();
										}}
									>
										{t("profileYaml.useDisk")}
									</Button>
								</>
							)}
						</InlineError>
					) : (
						error !== undefined && <InlineError>{message(error)}</InlineError>
					)}
				</div>
			</div>
			<DialogFooter>
				<Button variant="ghost" disabled={edit.isPending} onClick={onDiscard}>
					{t(dirty ? "profileYaml.discard" : "actions.close")}
				</Button>
				<ActionButton
					variant="outline"
					label={t("profileYaml.validate")}
					disabled={edit.isPending}
					aria-busy={edit.isPending && !edit.variables?.apply}
					onClick={() => submit(false)}
				/>
				<ActionButton
					label={t("profileYaml.apply")}
					disabled={edit.isPending || conflict}
					aria-busy={edit.isPending && edit.variables?.apply}
					onClick={() => submit(true)}
				/>
			</DialogFooter>
		</>
	);
}
