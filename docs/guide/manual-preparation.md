# Manual preparation

Automatic playback prefers the newest ready copy for the current source version.
When you request a specific audio track, the copy must contain that track to be
eligible. Playback uses the original when no eligible copy is ready. You can
choose the original or a specific copy in **Playback options → Playback version**.
Preparation starts through the **Pre-transcode** action.

Choose **Pre-transcode** in a file's actions or playback options. Select the
preparation profile in Settings. Select which audio tracks to retain when offered;
all source audio tracks are retained by default. Tasks can be monitored, cancelled,
retried and completed copies deleted from the prepared-media page.

The default **Balanced** profile creates H.264/AAC MKV while retaining embedded
subtitles, font attachments and chapters. All four built-in profiles use Matroska
and retain their encoding settings.
Custom containers that cannot satisfy the preservation policy are rejected before
work starts; choose Matroska rather than losing subtitles silently.

[Transcode profiles](transcode-profiles.md) describe video/audio encoding. Matching
streams may be copied according to profile rules and container constraints, without
browser capability checks. FFmpeg encoders and filters must exist on the server.

On Web and desktop, the player uses JASSUB to render selected ASS/SSA tracks
with styles, effects and supported TTF/OTF attachments from the active file.
If styled rendering fails, the player falls back to basic subtitles.

Existing copies survive profile changes/removal. Older copies created without
embedded subtitles remain unchanged; use the original or explicitly prepare a new
copy to include those tracks. Sidecar subtitles continue to refer to the source
file and its timeline. Automatic preparation settings and presets are retired.

Updating does not restart interrupted commands. Retry manually after checking
source access, available space and tool/configuration errors. Missing source files
invalidate their copies; temporary root unavailability defers cleanup.
