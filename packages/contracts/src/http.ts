import type { Static } from "typebox";
import type * as schemas from "./schemas/index.ts";

// Public JSON types are derived from the same schemas used by Fastify.
export type SubscriptionView = Static<typeof schemas.SubscriptionViewSchema>;
export type SubscriptionSaveInput = Static<
	typeof schemas.SubscriptionSaveSchema
>;
export type QbittorrentConnectionSettings = Static<
	typeof schemas.QbittorrentConnectionSettingsSchema
>;
export type QbittorrentConnectionUpdate = Static<
	typeof schemas.QbittorrentConnectionUpdateSchema
>;
export type QbittorrentConnectionProbe = Static<
	typeof schemas.QbittorrentConnectionProbeSchema
>;
export type ResourceId = Static<typeof schemas.ResourceIdSchema>;
export type ScanWarningSummaryDto = Static<
	typeof schemas.ScanWarningSummaryDtoSchema
>;
export type LibraryIssueDto = Static<typeof schemas.LibraryIssueDtoSchema>;
export type ScanStateDto = Static<typeof schemas.ScanStateDtoSchema>;
export type DirectoryDto = Static<typeof schemas.DirectoryDtoSchema>;
export type FileDto = Static<typeof schemas.FileDtoSchema>;
export type ResourceDto = Static<typeof schemas.ResourceDtoSchema>;
export type LibraryResponse = Static<typeof schemas.LibraryResponseSchema>;
export type ScanResponse = Static<typeof schemas.ScanResponseSchema>;
export type SettingsResponse = Static<typeof schemas.SettingsResponseSchema>;
export type ProfileCatalogIssue = Static<
	typeof schemas.ProfileCatalogIssueSchema
>;
export type UpdateSettingsRequest = Static<
	typeof schemas.UpdateSettingsRequestSchema
>;
export type DirectoryResponse = Static<typeof schemas.DirectoryResponseSchema>;
export type DirectorySearchResponse = Static<
	typeof schemas.DirectorySearchResponseSchema
>;
export type FileResponse = Static<typeof schemas.FileResponseSchema>;
export type ApiErrorResponse = Static<typeof schemas.ApiErrorResponseSchema>;
export type PlaybackProgressDto = Static<
	typeof schemas.PlaybackProgressDtoSchema
>;
export type OpenPlaybackRequest = Static<
	typeof schemas.OpenPlaybackRequestSchema
>;
export type PlaybackSessionResponse = Static<
	typeof schemas.PlaybackSessionResponseSchema
>;
export type PreparationTaskResponse = Static<
	typeof schemas.PreparationTaskSchema
>;
export type PreparationStartResponse = Static<
	typeof schemas.PreparationStartResponseSchema
>;
export type PreparationListResponse = Static<
	typeof schemas.PreparationListResponseSchema
>;
export type SavePlaybackProgressRequest = Static<
	typeof schemas.SavePlaybackProgressRequestSchema
>;
export type SavePlaybackProgressResponse = Static<
	typeof schemas.SavePlaybackProgressResponseSchema
>;
export type HistoryResponse = Static<typeof schemas.HistoryResponseSchema>;
export type SubtitleDiscoveryResponse = Static<
	typeof schemas.SubtitleDiscoveryResponseSchema
>;

export type CompatibilityVideoStream = Static<
	typeof schemas.VideoStreamDescriptionSchema
>;
export type CompatibilityAudioStream = Static<
	typeof schemas.AudioStreamDescriptionSchema
>;
export type CompatibilityStream =
	| CompatibilityVideoStream
	| CompatibilityAudioStream;

export type TranscodeProfileCatalog = Static<
	typeof schemas.TranscodeProfileCatalogSchema
>;
export type SelectTranscodeProfileRequest = Static<
	typeof schemas.SelectTranscodeProfileSchema
>;

export type MediaTimeline = Static<typeof schemas.MediaTimelineSchema>;
export type FilePlaybackResource = Static<
	typeof schemas.FilePlaybackResourceSchema
>;
export type PlaybackOptionsRequest = Static<
	typeof schemas.PlaybackOptionsRequestSchema
>;
export type PlaybackOptionsResponse = Static<
	typeof schemas.PlaybackOptionsResponseSchema
>;
export type PlaybackSelectionRequest = Static<
	typeof schemas.PlaybackSelectionRequestSchema
>;
export type PlaybackSelectionResponse = Static<
	typeof schemas.PlaybackSelectionResponseSchema
>;

export type PreparationSummaryResponse = Static<
	typeof schemas.PreparationSummaryResponseSchema
>;

export type MetadataProvidersResponse = Static<
	typeof schemas.MetadataProvidersResponseSchema
>;
export type MetadataSearchResponse = Static<
	typeof schemas.MetadataSearchResponseSchema
>;
export type MetadataDetailsResponse = Static<
	typeof schemas.MetadataDetailsResponseSchema
>;
export type MetadataRelationsResponse = Static<
	typeof schemas.MetadataRelationsResponseSchema
>;
export type MetadataEpisodesResponse = Static<
	typeof schemas.MetadataEpisodesResponseSchema
>;
export type MetadataAiringResponse = Static<
	typeof schemas.MetadataAiringResponseSchema
>;

export type CatalogSourceResponse = Static<typeof schemas.CatalogSourceSchema>;
export type LocalWorkDetailResponse = Static<
	typeof schemas.LocalWorkDetailSchema
>;
export type CatalogReviewResponse = Static<
	typeof schemas.CatalogReviewListSchema
>;
export type CatalogReviewGroupResponse = Static<
	typeof schemas.CatalogReviewGroupSchema
>;
export type CatalogPreviewRequest = Static<
	typeof schemas.CatalogPreviewRequestSchema
>;
export type CatalogPreviewResponse = Static<
	typeof schemas.CatalogPreviewSchema
>;
export type CatalogConfirmationRequest = Static<
	typeof schemas.CatalogConfirmationRequestSchema
>;
export type CatalogConfirmationResponse = Static<
	typeof schemas.CatalogConfirmationSchema
>;

export type CatalogDecisionRequest = Static<
	typeof schemas.CatalogDecisionRequestSchema
>;
export type CatalogRefreshRequest = Static<typeof schemas.CatalogRefreshSchema>;
export type CatalogReviewItem = Static<typeof schemas.CatalogReviewSchema>;

export type IdentificationStatusResponse = Static<
	typeof schemas.IdentificationStatusSchema
>;

export type CatalogFileReviewsResponse = Static<
	typeof schemas.CatalogFileReviewsSchema
>;

export type AuthSessionResponse = Static<
	typeof schemas.AuthSessionResponseSchema
>;
export type DeviceLoginRequest = Static<
	typeof schemas.DeviceLoginRequestSchema
>;
export type DeviceLoginResponse = Static<
	typeof schemas.DeviceLoginResponseSchema
>;
export type DeviceSession = Static<typeof schemas.DeviceSessionSchema>;
export type MediaAccessLinkResponse = Static<
	typeof schemas.MediaAccessLinkResponseSchema
>;

export type TrackingAccountResponse = Static<
	typeof schemas.TrackingStatusSchema
>;
export type TrackingPreviewResponse = Static<
	typeof schemas.TrackingPreviewSchema
>;

export type AnimeScheduleResponse = Static<typeof schemas.AnimeScheduleSchema>;
export type AnimeLibraryResponse = Static<typeof schemas.AnimeLibrarySchema>;
export type TrackingListResponse = Static<typeof schemas.TrackingListSchema>;
export type TrackingEntryResponse = Static<typeof schemas.TrackingEntrySchema>;

export type TrackingOperationResponse = Static<
	typeof import("./schemas/tracking-update.js").TrackingOperationSchema
>;
export type TrackingOperationsResponse = Static<
	typeof import("./schemas/tracking-update.js").TrackingOperationsSchema
>;
export type TrackingUpdateRequest = Static<
	typeof import("./schemas/tracking-update.js").TrackingUpdateSchema
>;

export type TrackingEpisodeTargetResponse = NonNullable<
	TrackingEpisodeResolutionResponse["target"]
>;
export type TrackingEpisodeCommandRequest = Static<
	typeof import("./schemas/tracking-update.js").TrackingEpisodeCommandSchema
>;

export type TrackingEpisodeResolutionResponse = Static<
	typeof import("./schemas/tracking-update.js").TrackingEpisodeResolutionSchema
>;

export type DownloadSettings = Static<
	typeof import("./schemas/downloads.js").DownloadSettingsSchema
>;
export type EpisodeDownloadRequest = Static<
	typeof import("./schemas/downloads.js").EpisodeDownloadRequestSchema
>;
export type EpisodeDownloadResult = Static<
	typeof import("./schemas/downloads.js").EpisodeDownloadResultSchema
>;
export type ManualEpisodePreviewInput = Static<
	typeof import("./schemas/downloads.js").ManualEpisodePreviewInputSchema
>;
export type ManualEpisodePreviewResult = Static<
	typeof import("./schemas/downloads.js").ManualEpisodePreviewResultSchema
>;
export type ManualEpisodeDownloadInput = Static<
	typeof import("./schemas/downloads.js").ManualEpisodeDownloadInputSchema
>;
export type EpisodeBatchRequest = Static<
	typeof import("./schemas/downloads.js").EpisodeBatchRequestSchema
>;
export type EpisodeBatchResult = Static<
	typeof import("./schemas/downloads.js").EpisodeBatchResultSchema
>;
export type ManualBatchPreviewInput = Static<
	typeof import("./schemas/downloads.js").ManualBatchPreviewInputSchema
>;
export type ManualBatchPreviewResult = Static<
	typeof import("./schemas/downloads.js").ManualBatchPreviewResultSchema
>;
export type ManualBatchDownloadInput = Static<
	typeof import("./schemas/downloads.js").ManualBatchDownloadInputSchema
>;
export type DownloadActivity = Static<
	typeof import("./schemas/downloads.js").DownloadActivitySchema
>;

export type AnimeDetailResponse = Static<typeof schemas.AnimeDetailSchema>;
export type AnimeStatusResponse = Static<typeof schemas.AnimeStatusSchema>;

export type AcquisitionProfileCatalog = Static<
	typeof schemas.AcquisitionProfileCatalogSchema
>;

export type SourceConnectorSettings = Static<
	typeof schemas.SourceSettingsSchema
>;
export type SourceConnectorUpdate = Static<typeof schemas.SourceUpdateSchema>;
export type SourceProviders = Static<typeof schemas.SourceProvidersSchema>;
export type SourceProbe = Static<typeof schemas.SourceProbeSchema>;
export type SourceTestInput = Static<typeof schemas.SourceTestInputSchema>;
export type SourceTestResult = Static<typeof schemas.SourceTestSchema>;

export type WatchingAutomationStatus = Static<
	typeof import("./schemas/watching.js").WatchingStatusSchema
>;
export type WatchingAutomationConfig = WatchingAutomationPreview["config"];
export type WatchingAutomationPreview = Static<
	typeof import("./schemas/watching.js").WatchingPreviewSchema
>;
export type WatchingAutomationOverride = Static<
	typeof import("./schemas/watching.js").WatchingOverrideSchema
>;
export type BuildInfo = Static<typeof schemas.BuildInfoSchema>;
export type UpdateCheck = Static<typeof schemas.UpdateCheckSchema>;

export type MediaAsset = Static<typeof schemas.MediaAssetSchema>;
export type PlaybackSource = Static<typeof schemas.PlaybackSourceSchema>;

export type AssetInspection = Static<typeof schemas.AssetInspectionSchema>;
export type ActivePlayback = Static<typeof schemas.ActivePlaybackSchema>;
export type PlaybackAssetChoice = Static<
	typeof schemas.PlaybackAssetChoiceSchema
>;

export type ResourceCommand = Static<typeof schemas.ResourceCommandSchema>;
export type ResourceCommandResult = Static<
	typeof schemas.ResourceCommandResultSchema
>;

export type PreparedMediaQuery = Static<
	typeof schemas.PreparedMediaQuerySchema
>;
export type PreparedMediaItem = Static<typeof schemas.PreparedMediaItemSchema>;
export type PreparedMediaList = Static<typeof schemas.PreparedMediaListSchema>;
export type PreparedMediaDeleteResponse = Static<
	typeof schemas.PreparedMediaDeleteResponseSchema
>;

export type PreparationRequest = Static<
	typeof schemas.PreparationRequestSchema
>;

export type TrackingBindingSummary = Static<
	typeof schemas.TrackingBindingSummarySchema
>;
export type TrackingBindingRecommendation = Static<
	typeof schemas.TrackingBindingRecommendationSchema
>;
export type TrackingBindingInspectionResponse = Static<
	typeof schemas.TrackingBindingInspectionSchema
>;
export type TrackingBindingSaveRequest = Static<
	typeof schemas.TrackingBindingSaveSchema
>;
