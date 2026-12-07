import {
	DownloadActivitySchema,
	DownloadDestinationSchema,
	DownloadRetrySchema,
	DownloadSettingsInputSchema,
	DownloadSettingsSchema,
	DownloadValidationSchema,
	EpisodeBatchRequestSchema,
	EpisodeBatchResultSchema,
	EpisodeDownloadRequestSchema,
	EpisodeDownloadResultSchema,
	ManualBatchDownloadInputSchema,
	ManualBatchPreviewInputSchema,
	ManualBatchPreviewResultSchema,
	ManualEpisodeDownloadInputSchema,
	ManualEpisodePreviewInputSchema,
	ManualEpisodePreviewResultSchema,
	maximumAcquisitionTorrentBase64,
} from "@anishelf/contracts/schemas/downloads";
import { Type } from "typebox";
import type { HttpInstance } from "../../../../transport/instance.js";
import { withRequestSignal } from "../../../../transport/request-signal.js";
import type { AcquisitionDownloadsApi } from "../../public.js";
export function registerDownloadRoutes(
	app: HttpInstance,
	downloads: AcquisitionDownloadsApi,
) {
	const path = "/api/acquisition/downloads";
	app.post(
		`${path}/batch`,
		{
			schema: {
				body: EpisodeBatchRequestSchema,
				response: { 200: EpisodeBatchResultSchema },
			},
		},
		(request) => downloads.requestBatch(request.body),
	);
	app.post(
		`${path}/batch/manual/preview`,
		{
			bodyLimit: maximumAcquisitionTorrentBase64 + 128 * 1024,
			schema: {
				body: ManualBatchPreviewInputSchema,
				response: { 200: ManualBatchPreviewResultSchema },
			},
		},
		(request, reply) =>
			withRequestSignal(request, reply, (signal) =>
				downloads.previewManualBatch(request.body, signal),
			),
	);
	app.post(
		`${path}/batch/manual`,
		{
			bodyLimit: 512 * 1024,
			schema: {
				body: ManualBatchDownloadInputSchema,
				response: { 200: EpisodeBatchResultSchema },
			},
		},
		(request) => downloads.requestManualBatch(request.body),
	);
	app.post(
		`${path}/episodes/manual/preview`,
		{
			bodyLimit: maximumAcquisitionTorrentBase64 + 16 * 1024,
			schema: {
				body: ManualEpisodePreviewInputSchema,
				response: { 200: ManualEpisodePreviewResultSchema },
			},
		},
		(request, reply) =>
			withRequestSignal(request, reply, (signal) =>
				downloads.previewManualEpisode(request.body, signal),
			),
	);
	app.post(
		`${path}/episodes/manual`,
		{
			schema: {
				body: ManualEpisodeDownloadInputSchema,
				response: { 200: EpisodeDownloadResultSchema },
			},
		},
		(request) => downloads.requestManualEpisode(request.body),
	);
	app.post(
		`${path}/episodes`,
		{
			schema: {
				body: EpisodeDownloadRequestSchema,
				response: { 200: EpisodeDownloadResultSchema },
			},
		},
		(request) => downloads.requestEpisode(request.body),
	);
	app.get(
		`${path}/settings`,
		{ schema: { response: { 200: DownloadSettingsSchema } } },
		() => downloads.settings(),
	);
	app.put(
		`${path}/settings`,
		{
			schema: {
				body: DownloadSettingsInputSchema,
				response: { 200: DownloadDestinationSchema },
			},
		},
		(request) => downloads.saveDestination(request.body),
	);
	app.post(
		`${path}/validate`,
		{
			schema: {
				body: DownloadValidationSchema,
				response: { 200: DownloadDestinationSchema },
			},
		},
		(request) => downloads.validate(request.body.revision),
	);
	app.get(
		path,
		{
			schema: {
				querystring: Type.Object({
					workKey: Type.String({ minLength: 1, maxLength: 1024 }),
					page: Type.Optional(Type.String({ pattern: "^[1-9][0-9]{0,3}$" })),
				}),
				response: { 200: DownloadActivitySchema },
			},
		},
		(request) =>
			downloads.activity(
				request.query.workKey,
				Number(request.query.page ?? 1),
			),
	);
	app.post(
		`${path}/:id/retry`,
		{
			schema: {
				params: Type.Object({
					id: Type.String({ minLength: 1, maxLength: 64 }),
				}),
				body: DownloadRetrySchema,
				response: { 200: Type.Object({ accepted: Type.Boolean() }) },
			},
		},
		(request) => {
			downloads.retry(
				request.params.id,
				request.body.revision,
				request.body.commandId,
				request.body.kind,
			);
			return { accepted: true };
		},
	);
}
