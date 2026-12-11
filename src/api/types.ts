import { Collections } from 'detritus-client';
import { RequestFile } from 'detritus-rest';

import {
  GamePointsGames,
  GamePointsPeriods,
  GoogleCardTypes,
  GoogleImageVideoTypes,
  GoogleLocales,
  GuildLoggerTypes,
  GuildReportTypes,
  GuildPrefixCommandPermissions,
  GuildRuleActions,
  GuildRuleTargetTypes,
  GuildSettingsResponseDisplayTypes,
  PostGalleryTypes,
  GuildWarningAutoTriggers,
  MeasurementUnits,
  MediaAudioBitcrushModes,
  MediaAudioMultiPitchEngines,
  MediaEyeTypes,
  MediaAudioToImageModes,
  MediaImageToAudioModes,
  MediaImageToAudioScales,
  MediaMemeFonts,
  MediaPixelSortFunctions,
  MediaPixelSortIntervals,
  MediaQuadartTypes,
  MediaNoiseColors,
  MediaSongSounds,
  MediaSSTVModes,
  MediaFSKModes,
  MediaFaxModes,
  MediaTextAlignments,
  MusicLoopModes,
  MusicStatsPeriods,
  MusicStatsSorts,
  RedditSortTypes,
  RedditTimeTypes,
  ReportStatuses,
  ReportTypes,
  ScreenshotBrowsers,
  TagBlobStorageTypes,
  TagDirectoryCategories,
  TagDirectoryVerificationStates,
  TagVariableStorageTypes,
  TranscribeFileFormats,
  UserSettingsApplicationCommandResponseTypes,
  UserSettingsFallbacksMediaImageTypes,
  UserSettingsResponseDisplayTypes,
  UserSettingsSearchProviders,
  UserSettingsUploadThresholdTypes,
  UserSettingsUploadTypes,
  YoutubeResultTypes,
} from '../constants';

import { GoogleSearchImageResult } from './structures/googlesearchimageresult';
import {
  CommunitySettings,
  CommunitySettingsLogger,
  CommunitySettingsPrefix,
} from './structures/communitysettings';
import { User, UserFull, UserWarningPending } from './structures/user';


export namespace RestOptions {
  export interface PutPlatformDiscordUser {
    accentColor?: null | number,
    avatar?: null | string,
    blocked?: boolean,
    blockedReason?: null | string,
    bot?: boolean,
    discriminator?: number | string | null,
    dmChannelId?: null | string,
    entitlements?: Array<Record<string, any>>,
    globalName?: null | string,
    username?: string,
  }

  export interface PutPlatformDiscordCommunity {
    features?: Array<string>,
    icon?: null | string,
    kind?: 'context' | 'guild',
    memberCount?: number,
    name?: string,
    ownerId?: null | string,
  }

  export interface CreateGuildLogger {
    channelId: string,
    type: GuildLoggerTypes,
    webhookId: string,
    webhookToken: string,
  }

  export interface CreateReminder {
    channelId?: string,
    communityId?: string,
    content: string,
    isAllDay?: boolean,
    messageId?: null | string,
    timestampEnd?: number,
    timestampStart: number,
  }

  export interface CreateReport {
    channelId?: string,
    communityId?: string,
    content: string,
    messageId?: null | string,
    platform?: string,
    platformCommunityId?: string,
    platformUserId?: string,
    // message reports of a tag's output
    tagId?: string,
    targetId?: string,
    type: ReportTypes,
  }

  export interface CreateReportMessage {
    content: string,
  }

  export interface CreateTagUse {
    communityId?: string,
    timestamp: number,
    userId: string,
  }

  export interface CreateUserCommand {
    channelId: string,
    commandType?: number,
    communityId?: string,
    // the NotSoAI response the reply holds, so replying to it continues the conversation
    llmResponseId?: string,
    // what else the run sent besides `messageResponseId` (known by now), deleted with it
    extraResponseIds?: Array<string>,
    messageResponseId?: string,
    messageTriggerId?: string,
    result?: string,
    // the rest is only for the usage stats (the api's `UserCommandUse`)
    // where it was used: guild, bot_dm or private_channel
    contextType?: string,
    // milliseconds, through its job's end
    duration?: number,
    // editing the message ran it
    edited?: boolean,
    // which install it came through: guild or user
    install?: string,
    // the reply's language
    locale?: string,
    // why it didn't run (`getRecordedCommandReason`)
    reason?: string,
    // the reply had the prefix commands ending tip
    tip?: boolean,
    // auto_embed or ai_reply when nobody typed the command, entry_point for Discord's Launch button (recorded as `/editor`)
    trigger?: string,
  }

  // the server's saved font (the caller checked Manage Server) with `communityId`, the user's own without it
  export interface CreateSavedFont {
    communityId?: string,
    file?: RequestFile,
    name: string,
    url?: string,
  }

  export interface CreateVoiceClone {
    file?: RequestFile,
    name?: string,
    // the server it's used in gets the voice instead
    server?: boolean,
    // `VoiceCloneTypes`, ZONOS3 (free) when left out, fish.audio needs NotSoCredits
    type?: number,
    url?: string,
  }


  export interface DeleteCommandsResponses {
    channelId?: string,
    triggerIds: Array<string>,
  }

  // messages a command sent on top of its recorded response
  export interface CreateCommandResponseExtra {
    channelId: string,
    responseIds: Array<string>,
  }

  // channels and roles the server doesn't have anymore
  export interface SweepGuild {
    channelIds?: Array<string>,
    roleIds?: Array<string>,
  }

  export interface DeleteGuildLogger {
    channelId: string,
    type: GuildLoggerTypes,
  }

  export interface EditGuildLogger {
    channelId: string,
    ignoredIds: Array<string>,
    type: GuildLoggerTypes,
  }

  export interface DeleteTags {
    content?: string,
    name?: string,
    userId?: string,
  }

  export interface DeleteTagSearch {
    communityId?: string,
    name: string,
  }

  export interface DeleteGuildLLMKnowledge {
    // the entry the prompt showed at the position (`GenerateTag.knowledge_ids`), the api acts on it instead
    id?: string,
  }

  export interface DeleteUserLLMMemory {
    // the memory the prompt showed at the position (`GenerateTag.memory_ids`), the api acts on it instead
    id?: string,
  }

  export interface DeleteTagVariable {
    name: string,
  }


  // a rule that already exists for the same action, target and command/category gets the new value instead
  export interface PutGuildRule {
    action: GuildRuleActions,
    // only changed on an existing rule when given, null follows the server's setting
    adminBypass?: boolean | null,
    category?: string | null,
    command?: string | null,
    targetId: string,
    targetType: GuildRuleTargetTypes,
    value: {allow: boolean, message?: string | null},
  }

  export interface EditGuildRule {
    // null follows the server's setting
    adminBypass?: boolean | null,
    value?: {allow: boolean, message?: string | null},
  }

  export interface EditGuildSettings {
    // replaces the `GuildAutoEmbedSites` that get auto-embedded, empty or null turns it off
    autoEmbed?: Array<string> | null,
    // `PostGalleryTypes` for auto-embeds, null: like a command would (the poster's, then `postGallery`)
    autoEmbedGallery?: PostGalleryTypes | null,
    // members with premium can auto-embed their own links for the sites the server doesn't, null resets it to on
    autoEmbedMembers?: boolean | null,
    // a post that's only text is drawn as a screenshot of it, null resets it to off
    autoEmbedScreenshot?: boolean | null,
    // null resets it to on
    autoEmbedText?: boolean | null,
    // seconds, null resets it to 1 day
    banClean?: number | null,
    blocked?: boolean,
    blockedReason?: null | string,
    blockedUntil?: null | string,
    disabledLoggerEvents?: number,
    locale?: string | null,
    // a `MediaMemeFonts` name, null clears it
    mediaFont?: string | null,
    mlDiffusionModel?: string | null,
    mlLLMModel?: string | null,
    mlLLMPersonality?: string | null,
    // `GuildModerationDmFlags` members don't get, null resets it to 0 (every dm)
    moderationDmDisabled?: number | null,
    musicDjRoleId?: null | string,
    name?: string | null,
    // `PostGalleryTypes` for members without their own, null: gallery
    postGallery?: PostGalleryTypes | null,
    // which of the server's discord command permissions (Integrations) prefix commands follow, null resets it to COMMANDS
    prefixCommandPermissions?: GuildPrefixCommandPermissions | null,
    prefixes?: Array<string>,
    responseDisplay?: GuildSettingsResponseDisplayTypes | null,
    // null resets it to on
    rulesAdminBypass?: boolean | null,
    searchProviderImages?: UserSettingsSearchProviders | null,
    searchProviderWeb?: UserSettingsSearchProviders | null,
    timezone?: string | null,
    // replaces the whole ladder, empty or null turns it off
    warningsActions?: Array<RestResponsesRaw.GuildWarningAction> | null,
    // replaces every auto-warn rule, empty or null turns them off
    warningsAuto?: Array<RestResponsesRaw.GuildWarningAuto> | null,
    // who every auto-warn rule skips, null: nobody
    warningsAutoExempt?: RestResponsesRaw.GuildWarningAutoExempt | null,
    // seconds, null: warnings never expire
    warningsExpire?: number | null,
    // seconds, null resets it to 30 days
    warningsWindow?: number | null,
  }

  export interface EditReminder {
    channelId?: null | string,
    communityId?: null | string,
    content?: string,
    messageId?: null | string,
    timestampEnd?: null | number,
    timestampStart?: number,
  }

  export interface EditTag {
    content?: string,
    isCommand?: boolean,
    isUrlRefresh?: boolean,
    name?: string,
    referenceTagId?: string,
  }

  export interface EditTagsDirectoryTag {
    category?: TagDirectoryCategories,
    contentPublic?: boolean,
    description?: string,
    title?: string,
  }

  export interface EditUser {
    blocked?: boolean,
    blockedReason?: null | string,
    // iso time the block lifts on its own, null when blocking makes it permanent
    blockedUntil?: null | string,
    channelId?: null | string,
  }

  export interface CreateUserWarning {
    reason: string,
  }

  // the games a result can be posted of (notsobot.api `SharedGame`), its post's Play
  export type SharedGame =
    | 'hold_line'
    | 'loose_ends'
    | 'lily_pads'
    | 'mahjong_solitaire'
    | 'pecking_order'
    | 'pull_through'
    | 'head_count'
    | 'pond_patrol'
    | 'chute_sort';

  export interface StoreEditorActivityLaunch {
    channelId?: string | null,
    guildId?: string | null,
    locale?: string | null,
    // the media it was opened on (Edit Media / Edit Avatar), the activity can't read the channel itself
    mediaUrl?: string | null,
    // `/editor template:`, its steps go on the media (or whatever's picked on the start screen)
    templateCode?: string | null,
    // `invite`: the room invite's code, the activity redeems it and opens in its room
    inviteCode?: string | null,
    // `entry_point_join`: whose launch message the Join was on, the choice lists them first under "Jump in with someone"
    joinedUserId?: string | null,
    // `join`: the Join button on the launch message, it never posts one of its own, and `entry_point_join` the Join on
    // an `entry_point` launch's message (the mode choice, like it). `template_post`: Try it on a template the api posted
    // for someone (the activity's "Post in chat"). `games`: `/games play`, the activity opens on its game rooms, and
    // `games_join` the Join on its message. `flag_guesser`: Open in Activity on Flag Guesser's
    // messages in chat, straight to its rooms. `invite`: Join on a room invite's card. `game_post`: Play on a game's
    // result the api posted (Share in Hold the Line), opens in that game (`game`)
    surface: 'entry_point' | 'entry_point_join' | 'edit_media' | 'edit_avatar' | 'command' | 'join' | 'template_post' | 'games' | 'games_join' | 'flag_guesser' | 'invite' | 'game_post',
    // `game_post`: the game the result was of (the api's `SharedGame`)
    game?: SharedGame | null,
    // `flag_guesser`: the in-chat game it was pressed on, the activity offers a room continuing it (its difficulty, the
    // flag that was up first). The code stays on the api
    flagGame?: {difficulty: string, code: string | null} | null,
    userId: string,
  }

  export interface AcknowledgeUserWarnings {
    // only these, none: every pending one
    warningIds?: Array<string>,
  }

  export interface CreateGuildLLMKnowledge {
    content: string,
  }

  export interface CreateUserLLMMemory {
    content: string,
    // only for the server the request comes from
    server?: boolean,
  }

  export interface EditGuildLLMKnowledge {
    content: string,
    // the entry the prompt showed at the position (`GenerateTag.knowledge_ids`), the api acts on it instead
    id?: string,
  }

  export interface EditUserLLMMemory {
    content: string,
    // the memory the prompt showed at the position (`GenerateTag.memory_ids`), the api acts on it instead
    id?: string,
  }

  export interface EditUserSettings {
    applicationCommandResponseType?: null | UserSettingsApplicationCommandResponseTypes,
    // replaces the `GuildAutoEmbedSites` their own links get auto-embedded for, empty or null turns it off
    autoEmbed?: Array<string> | null,
    // a post that's only text is drawn as a screenshot of it, null resets it to off
    autoEmbedScreenshot?: boolean | null,
    // null resets it to on
    autoEmbedText?: boolean | null,
    downloadQuality?: null | string,
    fallbacksMediaImage?: null | UserSettingsFallbacksMediaImageTypes,
    fileUploadThreshold?: null | UserSettingsUploadThresholdTypes,
    fileUploadType?: null | UserSettingsUploadTypes,
    locale?: null | string,
    mediaFont?: null | string,
    mlAudioElevenlabs?: boolean | null,
    mlDiffusionModel?: null | string,
    mlLLMMemoryDisabled?: boolean,
    mlLLMModel?: null | string,
    mlLLMPersonality?: null | string,
    // `PostGalleryTypes`, null follows the server's
    postGallery?: null | PostGalleryTypes,
    premiumBadgeHidden?: boolean | null,
    responseDisplay?: null | UserSettingsResponseDisplayTypes,
    searchProviderImages?: null | UserSettingsSearchProviders,
    searchProviderWeb?: null | UserSettingsSearchProviders,
    timezone?: null | string,
    ttsVoice?: null | string,
    units?: null | string,
    vanity?: null | string,
  }


  export interface FetchCommandsResponses {
    after?: string,
    before?: string,
    channelId?: string,
    limit?: number,
    responseIds?: Array<string>,
    triggerIds?: Array<string>,
    userId?: string,
  }

  export interface FetchCommandsUsage {
    after?: number | string,
    before?: number | string,
    channelId?: string,
    commandId?: string,
    commandType?: number,
    communityId?: string,
    limit?: number,
    since?: number,
    userId?: string,
  }

  export interface FetchReminders {
    after?: string,
    before?: string,
    communityId?: number | string,
    limit?: number,
    platform?: string,
    timestampMax?: number,
    timestampMin?: number,
    userId?: string,
  }

  export interface PutGuildTimedBans {
    moderatorId: string,
    timestampEnd: number,
    userIds: Array<string>,
  }

  // a decoy's fields the bot changes, left out: unchanged, null clears it (`webhookId` and `webhookToken` go together)
  export interface GuildDecoyFields {
    baitEnabled?: boolean,
    baitInterval?: number,
    cleanSeconds?: number | null,
    nameGenerated?: boolean,
    noticeContent?: string | null,
    noticeMessageId?: string | null,
    noticePendingUserId?: string | null,
    noticeUserId?: string | null,
    webhookId?: string | null,
    webhookToken?: string | null,
  }

  export interface PutGuildDecoy extends GuildDecoyFields {
    channelId: string,
    userId: string,
  }

  export interface DeleteGuildDecoy {
    // only if it's still this channel's
    channelId?: string,
  }

  export interface FetchDecoys {
    after?: string,
    limit?: number,
  }

  export interface PutSelectedMedia {
    channelId: string,
    guildId?: string | null,
    items: Array<RestResponsesRaw.SelectedMediaItem>,
    message?: Record<string, any> | null,
    messageId: string,
    text?: string | null,
    url?: string | null,
  }

  export interface DeleteSelectedMedia {
    // only if it's still this message's selection
    messageId?: string,
  }

  export interface DeleteGuildTimedBan {
    // only delete it if it's still this one
    timedBanId?: string,
  }

  // the scheduler unbanned them, before it deletes the row (marked once, only while it's still this one)
  export interface PostGuildTimedBanLifted {
    timedBanId: string,
  }

  export interface DeleteGuildTimedBans {
    userIds: Array<string>,
  }

  export interface PutGuildWarnings {
    moderatorId: string,
    reason?: string | null,
    // what made them, only for the api's stats: `manual` (`warn`) or the auto-warn rule's trigger
    source: 'manual' | GuildWarningAutoTriggers,
    userIds: Array<string>,
    // how many warnings each one counts as (1 by default)
    weight?: number,
  }

  export interface FetchGuildWarnings {
    // paging back from the newest
    before?: string,
    limit?: number,
    userId?: string,
  }

  export interface DeleteGuildWarnings {
    userIds: Array<string>,
  }

  export interface CreateGuildReport {
    reason: string,
    targetId: string,
    type: GuildReportTypes,
    // the reporter
    userId: string,
    // message reports only, with the message's text in case it gets deleted
    channelId?: string,
    messageContent?: string | null,
    messageId?: string,
  }

  export interface FetchGuildReports {
    // paging back from the newest
    before?: string,
    limit?: number,
    status?: ReportStatuses,
  }

  export interface CreateGuildReportMessage {
    // the moderator, or the reporter (the api only takes it on their own report)
    authorId: string,
    content: string,
    moderator: boolean,
  }

  export interface EditGuildReport {
    moderatorId: string,
    status: ReportStatuses,
  }

  export interface EditGuildReportLogMessages {
    messages: Array<RestResponsesRaw.GuildReportLogMessage>,
  }

  export interface FetchMusicSessions {
    shardCount: number,
    shardIds: Array<number>,
  }

  export interface PutGuildMusicSession {
    channelId: string,
    // the node's stacked live effects, kept for a restart
    effects?: Array<string>,
    // paused too long, we left (`paused` and `position` are where it stopped), joining again clears it
    held?: boolean,
    // people (not bots) in the channel right now, the api keeps the session's most at once
    listeners?: number,
    nodeId?: null | string,
    paused?: boolean,
    // milliseconds, where the track is right now
    position?: number,
    // the node's `speed` (the effects' and the tempo's together), the api's position estimate goes on at it
    speed?: number,
    // the node's tempo (percent, the pitch kept), kept for a restart
    tempo?: number,
    // the node's volume (percent), kept for a restart
    volume?: number,
  }

  // what played ends (`finishedId`, the queue's loop decides if it goes) and the next item becomes the playing one
  export interface PostGuildMusicNext {
    finishedId?: string,
    finishedReason?: 'failed' | 'finished' | 'skipped',
  }

  // the server's saved effects, volume or tempo while we're not playing (what the next session starts with)
  export interface EditGuildMusicSound {
    effects?: Array<string>,
    // percent, the pitch kept
    tempo?: number,
    // percent
    volume?: number,
  }

  export interface EditGuildMusicSession {
    channelId?: string,
    // the node's stacked live effects, kept for a restart
    effects?: Array<string>,
    // people (not bots) in the channel, sent when it's more than we said before (the api keeps the most at once)
    listeners?: number,
    mode?: 'music' | 'tabletop',
    nodeId?: null | string,
    paused?: boolean,
    // with `paused`, `pause_alone` paused it (the dashboard can't resume it then). Left out is anyone else's pause
    pausedAlone?: boolean,
    // milliseconds, where the track is right now
    position?: number,
    // the node's `speed` (the effects' and the tempo's together), the api's position estimate goes on at it
    speed?: number,
    // the node's tempo (percent, the pitch kept), kept for a restart
    tempo?: number,
    // the node's volume (percent), kept for a restart
    volume?: number,
  }

  export interface PostGuildTabletopSfx {
    action?: 'trigger' | 'stop_all',
    assetId?: string,
    canManageMusic?: boolean,
    channelId: string,
    source?: 'starter' | 'community' | 'guild' | 'discord_soundboard',
    userId: string,
  }

  export interface PostGuildTabletopMusicNext {
    canManageMusic?: boolean,
    channelId: string,
    userId: string,
  }

  export interface PostGuildTabletopMusicIntensity {
    canManageMusic?: boolean,
    channelId: string,
    intensity: number,
    userId: string,
  }

  export interface PostGuildTabletopScene {
    canManageMusic?: boolean,
    channelId: string,
    sceneId: string,
    source: 'starter' | 'community' | 'guild',
    userId: string,
  }

  export interface PatchGuildTabletopTrack {
    id?: string,
    source?: string,
    title: string,
    trackIndex?: number,
    url: string,
  }

  export interface PutGuildMusicQueue {
    // 1 is next, the end by default
    position?: number,
    // a `searchMusic` result as it came: an opus.rip `track` (and its service page as `url`), or only `url` for a link
    track?: RestResponsesRaw.MusicTrack | null,
    url?: null | string,
    userId: string,
  }

  export interface PutGuildMusicQueueBatch {
    // the album's/playlist's (`collection.name`)
    name?: null | string,
    // an album's/playlist's `searchMusic` results as they came
    tracks: Array<{track: RestResponsesRaw.MusicTrack, url: null | string}>,
    userId: string,
  }

  export interface EditGuildMusic {
    // seconds a track fades into the next, 0 off (it only fades on a premium server)
    crossfade?: number,
    // dj mode, controlling the music needs manage server or the dj role (on by default)
    djOnly?: boolean,
    // the dj role, null clears it (roles named "notsomusic" count then)
    djRoleId?: null | string,
    // taking turns between who queued (a server setting, it stays)
    fairQueue?: boolean,
    loop?: MusicLoopModes,
    // the longest track that can be queued (seconds), 0 for no limit
    maxDuration?: number,
    // no track queued twice at once
    noDuplicates?: boolean,
    // pausing when nobody else in the channel can hear it (on by default, only a premium server can turn it off)
    pauseAlone?: boolean,
    // seconds paused before the bot leaves with the track held, without 24/7 (0 right away, up to 5 minutes)
    pauseTimeout?: number,
    // 24/7, staying in voice (on by default, it only does anything with premium)
    stay?: boolean,
    // pausing someone else's track is a vote
    votePause?: boolean,
    // resuming someone else's track is a vote
    voteResume?: boolean,
    // skipping someone else's track is a vote
    voteSkip?: boolean,
  }

  export interface FetchGuildMusicHistory {
    // older than this entry, for the next page
    before?: string,
    limit?: number,
  }

  export interface AwardGamePoints {
    // null in a dm, a group dm or a user install outside a server
    communityId?: null | string,
    game: GamePointsGames,
    points: number,
    source: 'chat',
    userId: string,
  }

  export interface FetchGamePointsLeaderboard {
    // needed for the `community` / `guild` scope
    communityId?: null | string,
    // every game summed when left out
    game?: GamePointsGames,
    // up to 25, 10 by default
    limit?: number,
    period?: GamePointsPeriods,
    scope: 'community' | 'global' | 'guild',
  }

  export interface FetchGamePointsUser {
    // its rank in this community too
    communityId?: null | string,
  }

  export interface FetchGamePondUser {
    // this community's wetland too
    communityId?: null | string,
  }

  export interface PostSrdRoll {
    expression: string,
    mode?: 'normal' | 'adv' | 'dis',
    crit?: boolean,
    label?: string,
  }

  export interface PostBotCharacterRoll {
    action_type: 'initiative' | 'ability' | 'save' | 'skill' | 'weapon' | 'spell',
    target_id?: string,
    mode?: 'normal' | 'adv' | 'dis',
    slot_level?: number,
    crit?: boolean,
  }

  export interface FetchGuildMusicStats {
    // per top list, up to 50 (10 by default)
    limit?: number,
    period?: MusicStatsPeriods,
    sort?: MusicStatsSorts,
  }

  export interface EditGuildMusicQueueItem {
    position: number,
  }

  export interface DeleteGuildMusicQueue {
    // only what was queued together (an album/playlist)
    batchId?: string,
    // only these, or only what this user queued, everything queued by default (never what's playing)
    itemIds?: Array<string>,
    userId?: string,
  }

  export interface FetchTimedBans {
    after?: string,
    before?: string,
    limit?: number,
    timestampMax?: number,
    timestampMin?: number,
  }

  export interface FetchReports {
    limit?: number,
    status?: ReportStatuses,
  }

  export interface PostTagsImport {
    canManage?: boolean,
    communityId?: string | null,
    // names from a previous import's conflicts to replace
    overwrite?: Array<string>,
    url: string,
  }

  export interface FetchTagsExport {
    content?: string,
    name?: string,
    userId?: string,
  }

  export interface FetchTagsDirectory {
    limit?: number,
    // false leaves out nsfw tags
    nsfw?: boolean,
    // title/description/name, or `id:<tag id>` / `user:<owner id>`
    query?: string,
  }

  export interface FetchTags{
    after?: string,
    before?: string,
    communityId?: string,
    content?: string,
    limit?: number,
    name?: string,
    sortBy?: number,
    userId?: string,
  }

  export interface FetchTagBlobs {
    channelId: string,
    communityId?: string,
    userId: string,
  }

  export interface FetchTagSearch {
    communityId?: string,
    name: string,
  }

  export interface FetchTagSearchRandom {
    communityId?: string,
    content?: string,
    name?: string,
    userId?: string,
  }

  export interface FetchTagStorage {
    communityId?: string | null,
    maxFileSize?: number,
  }

  export interface FetchTagVariable {
    name: string,
  }

  export interface FetchTagVariables{
    channelId: string,
    communityId?: string,
    userId: string,
  }

  export interface FetchUserReminders {
    after?: string,
    before?: string,
    communityId?: number | string,
    limit?: number,
  }

  export interface FetchUserTags {
    after?: string,
    before?: string,
    content?: string,
    limit?: number,
    name?: string,
  }


  export interface FunAsciiArtFromImage extends MediaBaseOptions {
    size?: number,
  }

  export interface FunAsciiArtFromText {
    text: string,
  }

  export interface FunTextToSpeech extends MediaUploadBaseOptions {
    text: string,
    voice?: string,
    voiceId?: string,
    // 48khz stereo ogg opus (a minute at most), what `VoiceNode.speak` plays over the music
    voiceClip?: boolean,
  }

  
  // where NotSoAI is being asked and who by, what changes what a right answer is (which command form works, what they're
  // allowed to change). Only NotSoAI's own command sends it, never a tag's `{ai}`
  export interface GenerateTagSituation {
    channel_name?: string,
    display_name?: string,
    // how they asked: a prefix, an @mention, replying to NotSoAI, `/ai`, one of its `ai` buttons, or talking in voice
    // (`.ai listen`)
    invoked: 'button' | 'mention' | 'prefix' | 'reply' | 'slash' | 'voice',
    // `server_user_app` is a server NotSoBot isn't in (only its slash commands work there), `private_channel` a dm or
    // group dm between users through the user app
    location: 'bot_dm' | 'group_dm' | 'private_channel' | 'server' | 'server_user_app',
    manage_server?: boolean,
    // can control the music without a vote (manage server, the dj role, or manage channel on our voice channel)
    music_dj?: boolean,
    // the server's prefixes, the first is what commands should be written with
    prefixes?: Array<string>,
    server_name?: string,
    // the prefix this message used, when it was one
    used_prefix?: string,
    // the voice channel they're in
    voice_channel_id?: string,
    // a voice turn's (`.ai listen`) others in their voice channel, at most `MAX_AI_VOICE_MEMBERS` (people, not bots or
    // us), and how many there are in all
    voice_members?: Array<{deaf?: boolean, id: string, name: string}>,
    voice_members_count?: number,
  }

  export interface GenerateTag extends MediaBaseOptionsMultiple {
    // the reply can show `credits_alert`, only NotSoAI's own replies (a tag's `{ai}` has nowhere to put it)
    creditsAlert?: boolean,
    // an `{ai}` call inside of NotSoAI's own reply, it doesn't count toward a server's NotSoAI messages again
    fromAI?: boolean,
    // send the user's memories along, never for `{ai}` inside of a user's tag
    memory?: boolean,
    model?: string,
    // the NotSoAI response in the message being replied to, its conversation is sent along as earlier turns
    parentId?: string,
    personality?: null | string,
    personalityPreference?: string,
    prompt: string,
    // aborts the request (the bot stops waiting), like the run being cancelled by an edit or the tag's deadline
    signal?: AbortSignal,
    situation?: GenerateTagSituation,
  }

  export interface GoogleContentVisionBase {
    file?: RequestFile,
    url?: string,
  }

  export interface GoogleTranslate {
    from?: GoogleLocales,
    text: string,
    to?: GoogleLocales,
  }

  export interface MediaUploadBaseOptions {
    doNotError?: boolean,
    safe?: boolean,
    upload?: boolean,
    uploadExpiresIn?: number,
    // expires even for users whose uploads are permanent (the max time, or `uploadExpiresIn`)
    uploadTemporary?: boolean,
  }

  export interface MediaBaseOptions extends MediaUploadBaseOptions {
    file?: RequestFile,
    filename?: string,
    maxFileSize?: number,
    url?: string,
  }

  export interface MediaBaseOptionsMultiple extends MediaBaseOptions {
    files?: Array<RequestFile>,
    urls?: Array<string | {filename?: string, url: string}>,
  }

  export interface MediaACreateFSK extends MediaUploadBaseOptions {
    maxFileSize?: number,
    mode?: MediaFSKModes,
    text: string,
  }

  export interface MediaACreateSong extends MediaUploadBaseOptions {
    bars?: number,
    bpm?: number,
    chords?: string,
    drums?: boolean,
    maxFileSize?: number,
    sound?: MediaSongSounds,
  }

  export interface MediaACreateSFX extends MediaUploadBaseOptions {
    duration?: number,
    loop?: boolean,
    maxFileSize?: number,
    platform?: 'stable_audio' | 'elevenlabs',
    prompt: string,
    promptInfluence?: number,
    seed?: number,
    steps?: number,
  }

  export interface MediaACreateMusic extends MediaUploadBaseOptions {
    duration?: number,
    instrumental?: boolean,
    maxFileSize?: number,
    platform?: 'stable_audio' | 'elevenlabs',
    prompt: string,
    seed?: number,
    steps?: number,
  }

  export interface MediaAIVManipulationADHD extends MediaBaseOptions {
    horizontal?: boolean,
  }

  export interface MediaAIVManipulationAndroid extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaAIVManipulationAudioPutBase extends MediaBaseOptionsMultiple {
    longest?: boolean,
    noloop?: boolean,
  }

  export interface MediaAIVManipulationConvert extends MediaBaseOptions {
    removeAudio?: boolean,
    size?: string,
    to?: string,
  }

  export interface MediaAIVManipulationFadeIn extends MediaBaseOptions {
    color?: string,
    duration?: number,
  }

  export interface MediaAIVManipulationFadeOut extends MediaAIVManipulationFadeIn {

  }

  export interface MediaAIVManipulationInterpolate extends MediaBaseOptionsMultiple {
    noloop?: boolean,
    segment?: number,
  }

  export interface MediaAIVManipulationJoin extends MediaBaseOptionsMultiple {
    noloop?: boolean,
    noresize?: boolean,
    vertical?: boolean,
  }

  export interface MediaAIVManipulationKine extends MediaBaseOptions {
    // the .kine as an upload or a url, one of them is needed
    kineFile?: RequestFile,
    kineUrl?: string,
  }

  export interface MediaAIVManipulationOverlay extends MediaBaseOptionsMultiple {
    blend?: number,
    color?: string,
    fade?: boolean,
    fadeDuration?: number,
    fadeStart?: number,
    noloop?: boolean,
    opacity?: number,
    resize?: string,
    similarity?: number,
    x?: string,
    y?: string,
  }

  export interface MediaAIVManipulationReverse extends MediaBaseOptions {
    noaudio?: boolean,
  }

  export interface MediaAIVManipulationShuffle extends MediaBaseOptions {
    segment?: number,
  }

  export interface MediaAIVManipulationSpeed extends MediaBaseOptions {
    pitch?: boolean,
    speed: number,
  }

  export interface MediaAIVManipulationVeg extends MediaBaseOptions {
    cutoff?: boolean,
    // more medias for the project's other sources (at most 3), in the order the sources first play
    extraUrls?: Array<string>,
    // the .veg as an upload or a url, one of them is needed
    vegFile?: RequestFile,
    vegUrl?: string,
  }

  export interface MediaAIVManipulationVep extends MediaBaseOptions {
    // the .vep as an upload or a url, one of them is needed
    vepFile?: RequestFile,
    vepUrl?: string,
  }

  export interface MediaAIVManipulationWlmp extends MediaBaseOptions {
    // the .wlmp as an upload or a url, one of them is needed
    wlmpFile?: RequestFile,
    wlmpUrl?: string,
  }

  export interface MediaAIVManipulationSnip extends MediaBaseOptions {
    audioOnly?: boolean,
    end?: number,
    start?: number,
  }

  export interface MediaAVManipulationAudioAutotune extends MediaBaseOptions {
    key?: string,
    strength?: number,
  }

  export interface MediaAVManipulationAudioBitcrush extends MediaBaseOptions {
    bits?: number,
    mix?: number,
    mode?: MediaAudioBitcrushModes,
    samples?: number,
  }

  export interface MediaAVManipulationAudioChorus extends MediaBaseOptions {
    delay?: number,
    depth?: number,
    mix?: number,
    rate?: number,
    voices?: number,
  }

  export interface MediaAVManipulationAudioCompress extends MediaBaseOptions {
    norevert?: boolean,
  }

  export interface MediaAVManipulationAudioDelay extends MediaBaseOptions {
    delay?: number,
    snip?: boolean,
  }

  export interface MediaAVManipulationAudioDistortion extends MediaBaseOptions {
    drive?: number,
    lowPass?: number,
    mix?: number,
  }

  export interface MediaAVManipulationAudioEqualizer extends MediaBaseOptions {
    air?: number,
    bass?: number,
    highMids?: number,
    lowMids?: number,
    mids?: number,
    subBass?: number,
    treble?: number,
  }

  export interface MediaAVManipulationAudioFlanger extends MediaBaseOptions {
    delay?: number,
    depth?: number,
    phase?: number,
    regen?: number,
    speed?: number,
    width?: number,
  }

  export interface MediaAVManipulationAudioGapper extends MediaBaseOptions {
    frequency?: number,
    length?: number,
    snip?: boolean,
  }

  export interface MediaAVManipulationAudioMultiPitch extends MediaBaseOptions {
    engine?: MediaAudioMultiPitchEngines,
    formants?: boolean,
    normalize?: boolean,
    semitones?: string,
  }

  export interface MediaAVManipulationAudioNormalize extends MediaBaseOptions {
    strength?: number,
  }

  export interface MediaAVManipulationAudioPaulstretch extends MediaBaseOptions {
    resolution?: number,
    stretch?: number,
  }

  export interface MediaAVManipulationAudioPingPong extends MediaBaseOptions {
    keepLength?: boolean,
    length?: number,
  }

  export interface MediaAVManipulationAudioPitch extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaAVManipulationAudioReverb extends MediaBaseOptions {
    decay?: number,
    delay?: number,
    volume?: number,
  }

  export interface MediaAVManipulationAudioSentenceMix extends MediaBaseOptions {
    bpm?: number,
    gap?: number,
    sentence: string,
    skipMissing?: boolean,
  }

  export interface MediaAVManipulationAudioTremolo extends MediaBaseOptions {
    depth?: number,
    frequency?: number,
  }

  export interface MediaAVManipulationAudioVibrato extends MediaBaseOptions {
    blend?: boolean,
    depth?: number,
    frequency?: number,
    points?: string,
    semitones?: number,
  }

  export interface MediaAVManipulationAudioVocoder extends MediaBaseOptionsMultiple {
    bands?: number,
    chord?: string,
    synth?: string,
  }

  export interface MediaAVManipulationAudioVocoderMelody extends MediaBaseOptions {
    bands?: number,
    bpm?: number,
    // the notes, or a .mid's url
    melody?: string,
    midiUrl?: string,
    synth?: string,
  }

  export interface MediaAVManipulationAudioVolume extends MediaBaseOptions {
    volume?: number,
  }

  export interface MediaAVManipulationAudioWahWah extends MediaBaseOptions {
    depth?: number,
    rate?: number,
  }

  export interface MediaAVManipulationSetBitRate extends MediaBaseOptions {
    audio?: number,
    video?: number,
  }

  export interface MediaAVManipulationStammer extends MediaBaseOptionsMultiple {
    colorMode?: string,
    matcherMode?: string,
  }

  export interface MediaAVManipulationWaveform extends MediaBaseOptions {
    color?: string,
    split?: boolean,
  }

  export interface MediaAVToolsAudioToImage extends MediaBaseOptions {
    high?: number,
    invert?: boolean,
    low?: number,
    mode?: MediaAudioToImageModes,
    scale?: MediaImageToAudioScales,
  }

  export interface MediaAVToolsAutoSubtitle extends MediaBaseOptions {
    // a bundled font or a saved font's name (theirs, then the server's). unset: the user's Default Font setting, then
    // the server's, then Arial (the api picks)
    font?: MediaMemeFonts | string,
    // a font file of their own instead, only read by a sandboxed ffmpeg in the api
    fontUrl?: string,
    // the cue's words with the one being said in the other color
    highlight?: boolean,
    // a google locale, the subtitles translated to it (the api leaves `highlight` out then)
    translate?: string,
    yellow?: boolean,
  }

  export interface MediaAVToolsExtractAudio extends MediaBaseOptions {
    allowedMimetypes?: Array<string>,
    mimetype?: string,
    waveform?: boolean,
  }

  export interface MediaAVToolsFSKDecode extends MediaBaseOptions {
    mode?: MediaFSKModes,
  }

  export interface MediaAVToolsTranscribe extends MediaBaseOptions {
    // also give the transcription as a subtitles (ass, srt) or lyrics (lrc) file (the api's `file`, `file` here is an upload)
    fileFormat?: TranscribeFileFormats,
    // the ass highlights the word being said, the lrc times each word
    highlight?: boolean,
    // a voice session id: also says which voice said what (`speakers`), the same person keeping the same number in it
    speakers?: string,
    // only what sounds like speech is transcribed (nothing invented over silence or music, singing can be dropped)
    vad?: boolean,
  }

  export interface MediaAVToolsIdentify extends MediaBaseOptions {
    start?: number,
  }

  export interface MediaICreateRetrowave {
    background?: number,
    line1?: string,
    line2?: string,
    line3?: string,
    safe?: boolean,
    textStyle?: number,
  }

  export interface MediaICreateBsod {
    aspect?: string,
    backgroundColor?: number,
    bit64?: boolean,
    crt?: boolean,
    driver?: string,
    face?: string,
    format?: string,
    hideFace?: boolean,
    hidePercent?: boolean,
    hideQr?: boolean,
    // STOP parameters as hex, up to 4 (the api makes up the rest)
    params?: Array<string>,
    percent?: number,
    qr?: string,
    resolution?: string,
    safe?: boolean,
    seed?: number,
    stopCode?: string,
    style?: string,
    system?: string,
    text?: string,
    textColor?: number,
    theme?: string,
    title?: string,
    url?: string,
  }

  export interface MediaICreateBsodStopCodes {
    system?: string,
  }

  export interface MediaICreateHacker {
    safe?: boolean,
    template?: number,
    text: string,
  }

  export interface MediaICreateWinError {
    buttons?: Array<{disabled?: boolean, name: string, recommended?: boolean}>,
    closeDisabled?: boolean,
    frameColor?: number,
    gradientColors?: Array<number>,
    icon?: string,
    safe?: boolean,
    scale?: number,
    system?: string,
    text: string,
    title?: string,
  }

  export interface MediaICreateWinErrorIcons {
    system?: string,
  }

  export interface MediaICreatePresidential {
    date?: string,
    safe?: boolean,
    text: string,
    time?: string,
  }

  export interface MediaICreateText {
    safe?: boolean,
    text: string,
  }

  export interface MediaICreateLucia extends MediaICreateText {
    // who "will appreciate this" (Default: Lucia)
    name?: string,
    // the headline (Default: PLAY WITH <name>)
    title?: string,
  }

  export interface MediaICreateLuciaPortrait extends MediaICreateLucia {
    // the image or video for the portrait, one that moves makes the card move
    url: string,
  }

  export interface MediaICreateTextLines extends MediaICreateText {
    text2?: string,
  }

  export interface MediaICreateFoggyWindow extends MediaICreateText {
    background?: number,
  }

  // a discord message drawn like discord does, `content` is its markdown
  // a member drawn like discord's member list, their name and badges over their username
  export interface MediaICreateQuoteMember {
    author: MediaICreateQuoteAuthor,
    light?: boolean,
    username: string,
  }

  export interface MediaICreateQuote {
    // image attachments under the content (discord's cdn only)
    attachments?: Array<string>,
    author: MediaICreateQuoteAuthor,
    compact?: boolean,
    components?: Array<MediaICreateQuoteComponent>,
    content?: string,
    edited?: boolean,
    embed?: null | {
      author?: null | string,
      color?: null | number,
      description?: null | string,
      fields?: Array<{inline?: boolean, name: string, value: string}>,
      footer?: null | string,
      imageUrl?: null | string,
      thumbnailUrl?: null | string,
      title?: null | string,
    },
    // one image under the content in place of `attachments`, from any url (someone picked it)
    imageUrl?: null | string,
    light?: boolean,
    // what `<@id>`, `<@&id>`, `<#id>` and `<t:...>` in the content show as, by the token
    mentions?: Record<string, string>,
    // the name's color in place of the author's: a color name, `#hex` or `r,g,b` as typed
    nameColor?: null | string,
    // the avatar in place of the author's, from any url
    portraitUrl?: null | string,
    // the pills under the message, a custom emoji as `<:name:id>`
    reactions?: Array<MediaICreateQuoteReaction>,
    // the line above a reply: who it replied to and the start of what they said
    reply?: null | {
      // only files, `content` is `Click to see attachment`
      attachment?: boolean,
      author?: null | MediaICreateQuoteAuthor,
      content?: string,
      // it's gone, `content` says so
      deleted?: boolean,
    },
    safe?: boolean,
    // already formatted, like `Today at 3:41 PM`
    timestamp?: string,
  }

  export interface MediaICreateQuoteReaction {
    count: number,
    emoji: string,
  }

  // who a post (`tweet`, `truth`) is from. with the post's `account` only what was set by hand, the rest is the account's
  export interface MediaICreatePostAuthor {
    avatarUrl?: null | string,
    // without the `@`
    handle?: null | string,
    name?: null | string,
    verified?: null | MediaICreatePostVerified,
  }

  export type MediaICreatePostVerified = 'none' | 'blue' | 'gold' | 'grey';

  // a post drawn like its site does. the counts left out are made up by the api to fit the ones that are set
  // which look of a site that has had two. `old` is always the earlier one, each site says which it draws by default
  export type MediaICreatePostLayout = 'old' | 'new';

  export interface MediaICreatePost {
    // a real account on the site to copy the name, handle, avatar and badge from
    account?: null | string,
    author?: MediaICreatePostAuthor,
    content?: string,
    imageUrl?: null | string,
    likes?: null | number,
    // the avatar when someone picked one, an error when it can't be loaded
    portraitUrl?: null | string,
    // a post shown inside it
    quote?: null | {
      author: MediaICreatePostAuthor,
      content?: string,
      imageUrl?: null | string,
      timestamp?: string,
    },
    // a real post by its link as the one it quotes, in place of `quote` (only the sites with a quoted post's card)
    quoteUrl?: null | string,
    // the handle of the `Replying to` line
    replyTo?: null | string,
    reposts?: null | number,
    safe?: boolean,
    // already formatted the site's way
    timestamp?: string,
    // whoever asked's, what a quoted real post's time is written in
    timezone?: string,
  }

  // a real post by its link, drawn by its site's template. nothing of the post can be set, only how it's drawn
  export interface MediaICreatePostUrl {
    layout?: null | MediaICreatePostLayout,
    // a post with only text that a download of `url` just gave (auto-embed's screenshot of a text post), the api draws
    // it from this without asking the site again. never from anything someone typed
    post?: RestResponsesRaw.FetchMediaPost,
    safe?: boolean,
    theme?: null | 'light' | 'dim' | 'dark',
    // whoever asked's, what the post's time is written in
    timezone?: string,
    url: string,
  }

  // what `from` offers for the start of a handle on a site, empty for the ones shown before anything is typed
  export interface MediaICreatePostAccounts {
    query?: string,
    site: 'bluesky' | 'mastodon' | 'threads' | 'steam' |'tiktok' | 'truth' | 'twitch' | 'x' | 'youtube',
  }

  // what a steam review's `game` offers for the start of a game's name
  export interface MediaICreatePostGames {
    query?: string,
  }

  // a steam review as the store shows one. the hours and counts left out are made up by the api
  export interface MediaICreateSteamReview extends MediaICreatePost {
    // the `Early Access Review` tag
    earlyAccess?: boolean,
    funny?: null | number,
    // the game it's of: a name, a steam app id or a store link
    game?: null | string,
    helpful?: null | number,
    // hours on record, to a tenth
    hours?: null | number,
    // the `(0.3 hrs at review time)` after them
    hoursAtReview?: null | number,
    // how many games the account has
    products?: null | number,
    // the `Product received for free` line
    receivedFree?: boolean,
    // thumbs up (the default) or down
    recommended?: boolean,
    // how many reviews the account wrote
    reviews?: null | number,
  }

  export interface MediaICreateTweet extends MediaICreatePost {
    bookmarks?: null | number,
    // a community note under the post
    note?: null | string,
    replies?: null | number,
    theme?: 'light' | 'dim' | 'dark',
    views?: null | number,
  }

  export interface MediaICreateBluesky extends MediaICreatePost {
    // its saves
    bookmarks?: null | number,
    replies?: null | number,
    theme?: 'light' | 'dim' | 'dark',
  }

  // an instagram post when it has an image, a comment when it has none. with `quote` that one is the post (or the
  // comment) and this the comment (or reply) under it. nobody is looked up there, the name drawn is the author's `name`
  export interface MediaICreateInstagram extends MediaICreatePost {
    // the post's
    comments?: null | number,
    theme?: 'light' | 'dark',
  }

  export type MediaICreateFacebookReaction = 'like' | 'love' | 'care' | 'haha' | 'wow' | 'sad' | 'angry';

  // a facebook post as its feed shows one. it has no accounts to copy, and `likes` is every reaction together
  export interface MediaICreateFacebook extends MediaICreatePost {
    comments?: null | number,
    // the reaction discs beside the counts, the one on top first (three are drawn). made up when left out
    // `old` is the card from before its one row: a line of counts over labelled Like, Comment and Share buttons
    layout?: MediaICreatePostLayout,
    reactions?: null | Array<MediaICreateFacebookReaction>,
    shares?: null | number,
    theme?: 'light' | 'dark',
  }

  export interface MediaICreateTruth extends MediaICreatePost {
    theme?: 'light' | 'dark',
  }

  // a threads post, only the handle shows there
  export interface MediaICreateThreads extends MediaICreatePost {
    replies?: null | number,
    // how many times it was sent on, the last of its four counts
    shares?: null | number,
    theme?: 'light' | 'dark',
  }

  // a mastodon post, its reposts are boosts. `account` may be `user@server`
  export interface MediaICreateMastodon extends MediaICreatePost {
    // `old` is the page 4.x servers show (every stable release so far), `new` is 5.0's. only the new one has a count
    // of replies and the short age. `old` is the default here
    layout?: MediaICreatePostLayout,
    quotes?: null | number,
    replies?: null | number,
    theme?: 'light' | 'dark',
    // the post's age beside the name (`4h`, `Jul 16`), `timestamp` is the whole date under the post
    timestampShort?: string,
  }

  // how far a linkedin post's author is from whoever looks at the feed (`• 2nd`), a 1st has no Follow link
  export type MediaICreateLinkedinDegree = '1st' | '2nd' | '3rd' | 'none';

  // a linkedin post as the feed shows its card. nobody is looked up there, `likes` is every reaction
  export interface MediaICreateLinkedin extends MediaICreatePost {
    comments?: null | number,
    degree?: MediaICreateLinkedinDegree,
    // the line under the name, what they do and where
    headline?: null | string,
    // `old` is the card from before its one bar: a line of counts over labelled Like, Comment, Repost and Send buttons
    layout?: MediaICreatePostLayout,
    // the same line for the author of the post shown inside it
    quoteHeadline?: null | string,
    theme?: 'light' | 'dark',
  }

  export type MediaICreateTwitchBadge = 'broadcaster' | 'mod' | 'vip' | 'sub' | 'partner' | 'prime' | 'turbo' | 'bits' | 'staff';

  // one twitch chat message drawn like the chat column draws it. not a post: no avatar, handle or counts
  export interface MediaICreateTwitch {
    // a real twitch account's login to copy the display name, name color and partner badge from
    account?: null | string,
    // the badges before the name, none for an empty list. left out, a partner's account gets that badge
    badges?: null | Array<MediaICreateTwitchBadge>,
    // one line, `/me ` at its start makes it an action
    content: string,
    name?: null | string,
    // a color name, `#hex` or `r,g,b` as typed. the account's or one of twitch's defaults without it
    nameColor?: null | string,
    // the message it replies to, the line above it
    reply?: null | {content?: string, name: string},
    safe?: boolean,
    style?: null | 'highlight' | 'first',
    theme?: 'dark' | 'light',
    // already formatted like chat writes it (`3:02`), nothing is drawn without it
    timestamp?: string,
  }

  // what a 4chan post's `File:` line says, an upload's own (the url sent is discord's resized copy). the api reads
  // what's left out off the image
  export interface MediaICreateGreentextFile {
    height?: null | number,
    name?: null | string,
    // in bytes
    size?: null | number,
    width?: null | number,
  }

  // one 4chan post, `Anonymous` without a name
  export interface MediaICreateGreentextPost {
    content?: string,
    file?: null | MediaICreateGreentextFile,
    imageUrl?: null | string,
    name?: null | string,
    subject?: null | string,
    // unix seconds
    time?: null | number,
    // already formatted the site's way, `11/23/26(Mon)15:41:07`
    timestamp?: string,
    tripcode?: null | string,
  }

  // a 4chan post (`greentext`), under the post it replies to when there's a `parent`. the api makes up the numbers that
  // aren't set and links the two posts
  export interface MediaICreateGreentext {
    // only picks the theme and how big the numbers are
    board?: null | string,
    // `post`'s, kept as typed
    number?: null | string,
    // the top post opened the thread
    op?: boolean,
    parent?: null | MediaICreateGreentextPost,
    post: MediaICreateGreentextPost,
    // how many backlinks `post` has
    replies?: null | number,
    safe?: boolean,
    theme?: 'yotsuba' | 'yotsuba-b',
  }

  // a youtube comment, only its handle shows. with `quote` it's the reply under that comment
  export interface MediaICreateYoutubeComment extends MediaICreatePost {
    // the video's creator when that isn't the commenter: the heart's avatar, the handle of the `Pinned by` line
    channel?: null | MediaICreatePostAuthor,
    // the commenter is the video's creator (the pill around the handle)
    creator?: boolean,
    edited?: boolean,
    heart?: boolean,
    pinned?: boolean,
    replies?: null | number,
    theme?: 'light' | 'dark',
  }

  // a tiktok comment, `imageUrl` is its photo. with `quote` it's the reply under that comment. with `sticker` it's the
  // reply bubble creators put over a video: `imageUrl` is what it's over, and with `quote` the bubble is the quoted
  // comment and `content` the caption under it
  export interface MediaICreateTikTok extends MediaICreatePost {
    // `tag`: the commenter is the video's creator. `liked`: the creator liked the comment
    creator?: null | 'tag' | 'liked',
    replies?: null | number,
    sticker?: boolean,
    theme?: 'light' | 'dark',
  }

  // a reddit comment, or with a `title` a post. `quote` is what it's under: a comment (this one is the reply), or with a
  // `title` the post (this one is a comment on it). the name drawn is the author's `handle`
  export interface MediaICreateReddit extends MediaICreatePost {
    // the post's
    comments?: null | number,
    // the pill under a post's title
    flair?: null | string,
    // without the `r/`, the author's own profile without one
    subreddit?: null | string,
    // `old` is old reddit
    layout?: MediaICreatePostLayout,
    // left out it's dark on today's site and light on old reddit
    theme?: 'dark' | 'light',
    title?: null | string,
    // the score, under 0 too
    upvotes?: null | number,
  }

  // a message component, in discord's own shape (sent as is): buttons and selects in action rows, components v2
  export interface MediaICreateQuoteComponent {
    accent_color?: null | number,
    accessory?: null | MediaICreateQuoteComponent,
    components?: Array<MediaICreateQuoteComponent>,
    content?: string,
    disabled?: boolean,
    divider?: boolean,
    // a custom one as `<:name:id>`, a unicode one as is
    emoji?: null | string,
    filename?: string,
    items?: Array<{spoiler?: boolean, url: string}>,
    label?: string,
    placeholder?: string,
    spacing?: number,
    spoiler?: boolean,
    style?: number,
    type: number,
    url?: null | string,
  }

  export interface MediaICreateQuoteAuthor {
    avatarUrl?: null | string,
    bot?: boolean,
    color?: null | string,
    // the frame around their avatar
    decorationUrl?: null | string,
    // discord's display name style, the font and effect on their name (discord's own ids)
    displayNameStyles?: null | {colors: Array<number>, effectId: number, fontId: number},
    // the server tag beside their name and its badge
    guildTag?: null | string,
    guildTagBadgeUrl?: null | string,
    name: string,
    // joined the server this week (discord's sprout badge)
    newMember?: boolean,
    // their top role's icon, an image or a unicode emoji
    roleIconEmoji?: null | string,
    roleIconUrl?: null | string,
    // a verified app, the checkmark in its APP tag
    verified?: boolean,
  }

  export interface MediaACreateNoise extends MediaUploadBaseOptions {
    amplitude?: number,
    color?: MediaNoiseColors,
    duration?: number,
    safe?: boolean,
    sampleRate?: number,
  }

  export interface MediaAIVManipulationAudioNoise extends MediaBaseOptions {
    amplitude?: number,
    color?: MediaNoiseColors,
    sampleRate?: number,
  }

  export interface MediaAIVManipulationRepeat extends MediaBaseOptions {
    amount?: number,
    // seconds, played over and over until then instead of `amount` times
    duration?: number,
  }

  export interface MediaAIVToolsFFMPEG extends MediaBaseOptions {
    // mediascript's `ffmpeg` options (`-vf negate -af "volume=2"`)
    options: string,
  }

  // mediascript's `text` look, `text` and `drawtext`
  export interface MediaTextStyle {
    align?: MediaTextAlignments,
    background?: string,
    color?: string,
    // a bundled font or one of their saved fonts
    font?: string,
    markup?: boolean,
    shadow?: string,
    size?: number,
    stroke?: string,
    strokeWidth?: number,
    text: string,
    width?: number,
  }

  export interface MediaICreateTextRender extends MediaUploadBaseOptions, MediaTextStyle {
    safe?: boolean,
  }

  export interface MediaIVManipulationBrightness extends MediaBaseOptions {
    percentage?: number,
  }

  export interface MediaIVManipulationContrast extends MediaBaseOptions {
    amount?: number,
  }

  export interface MediaIVManipulationContrastMultiply extends MediaBaseOptions {
    multiplier?: number,
  }

  export interface MediaIVManipulationCropTransparency extends MediaBaseOptionsMultiple {

  }

  export interface MediaIVManipulationOpacity extends MediaBaseOptions {
    percentage?: number,
  }

  export interface MediaIVManipulationSetFrameDelay extends MediaBaseOptions {
    delay: number,
  }

  export interface MediaIVManipulationSetLoop extends MediaBaseOptions {
    amount?: number,
  }

  export interface MediaIVManipulationSkew extends MediaBaseOptions {
    amount?: number,
    vertical?: boolean,
  }

  export interface MediaIVManipulationTextDraw extends MediaBaseOptions, MediaTextStyle {
    end?: number,
    start?: number,
    x?: string,
    y?: string,
  }

  export interface MediaICreateTombstone {
    line1?: string,
    line2?: string,
    line3?: string,
    line4?: string,
    line5?: string,
    safe?: boolean,
  }

  export interface MediaICreateWordcloud {
    // `transparent`, a hex code, `r,g,b(,a)` or a color name
    background?: string,
    exclude?: Array<string>,
    height?: number,
    safe?: boolean,
    seed?: number,
    shape?: string,
    theme?: string,
    width?: number,
    // texts (one per message), each line is split into words on its own
    words: Array<string>,
  }

  // the words fill the image's shape (its white/transparent parts stay empty) and take its colors
  export interface MediaICreateWordcloudBackground extends MediaICreateWordcloud {
    maxFileSize?: number,
    url: string,
  }

  export interface MediaIVManipulationFace extends MediaBaseOptions {
    face?: number,
  }

  export interface MediaIVManipulationDepth extends MediaBaseOptions {
    colormap?: string,
    invert?: boolean,
  }

  export interface MediaIVManipulationDepthBlur extends MediaBaseOptions {
    amount?: number,
    miniature?: boolean,
    range?: number,
    x?: number,
    y?: number,
  }

  export interface MediaIVManipulationDepthParallax extends MediaBaseOptions {
    amount?: number,
    duration?: number,
    motion?: string,
    x?: number,
    y?: number,
  }

  export interface MediaIVManipulationDepthStereo extends MediaBaseOptions {
    amount?: number,
    type?: string,
    x?: number,
    y?: number,
  }

  export interface MediaIVManipulationFaceAbove extends MediaBaseOptionsMultiple {
    faces?: Array<number>,
    size?: number,
  }

  export interface MediaIVManipulationFaceCutout extends MediaBaseOptionsMultiple {
    color?: string,
    face?: number,
    size?: number,
  }

  export interface MediaIVManipulationFaceAnime extends MediaIVManipulationFace {
    eyes?: string,
  }

  export interface MediaIVManipulationFaceFat extends MediaIVManipulationFace {
    size?: string,
  }

  export interface MediaIVManipulationFaceForehead extends MediaIVManipulationFace {
    size?: string,
  }

  export interface MediaIVManipulationFaceFeaturesExpressionMood extends MediaBaseOptions {
    level?: string,
    mood: string,
  }

  export interface MediaIVManipulationFaceFeaturesSwap extends MediaBaseOptionsMultiple {
    mode?: string,
    multiplier?: number,
    regions?: string,
  }

  export interface MediaIVManipulationFaceSwap extends MediaBaseOptionsMultiple {
    maxFaces?: number,
  }

  export interface MediaIVManipulationFaceSwapPreset extends MediaBaseOptions {
    maxFaces?: number,
  }

  export interface MediaIVManipulationAcid extends MediaBaseOptions {
    amount?: number,
    levels?: number,
    seed?: number,
  }

  export interface MediaIVManipulationAnimationDelay extends MediaBaseOptions {
    delay?: number,
  }

  export interface MediaIVManipulationAscii extends MediaBaseOptions {
    invert?: boolean,
    zoom?: boolean,
  }

  export interface MediaIVManipulationBackgroundRemoveOptions extends MediaBaseOptions {
    model?: string,
    trim?: boolean,
  }

  export interface MediaIVManipulationColorRemove extends MediaBaseOptions {
    blend?: number,
    color?: string,
    similarity?: number,
  }

  export interface MediaIVManipulationBlur extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaIVManipulationBounce extends MediaBaseOptions {
    axis?: string,
    bounces?: number,
    duration?: number,
    minimum?: number,
    style?: string,
  }

  export interface MediaIVManipulationFaceHalloweenHat extends MediaBaseOptions {
    hat?: string,
  }

  export interface MediaIVManipulationFaceBigHead extends MediaBaseOptions {
    size?: number,
  }

  export interface MediaIVManipulationFaceFilter extends MediaBaseOptions {
    filter?: string,
  }

  export interface MediaIVManipulationOverlaySpeechBubble extends MediaBaseOptions {
    direction?: string,
    transparent?: boolean,
  }

  export interface MediaIVManipulationFaceXmasCap extends MediaBaseOptions {
    color?: string,
  }

  export interface MediaIVManipulationInstantCamera extends MediaBaseOptions {
    text?: string,
  }

  export interface MediaIVManipulationOldTV extends MediaBaseOptions {
    animated?: boolean,
    grayscale?: boolean,
  }

  export interface MediaIVManipulationOverlayAchievement extends MediaBaseOptions {
    gamerscore?: number,
    text: string,
  }

  export interface MediaIVManipulationDemotivate extends MediaBaseOptions {
    text?: string,
    title: string,
  }

  export interface MediaIVManipulationOverlayNews extends MediaBaseOptions {
    label?: string,
    text: string,
    ticker?: string,
  }

  export interface MediaIVManipulationOverlayNotification extends MediaBaseOptions {
    text: string,
    title?: string,
  }

  export interface MediaIVManipulationOverlaySubtitle extends MediaBaseOptions {
    text: string,
    yellow?: boolean,
  }

  export interface MediaIVManipulationOverlayTikTok extends MediaBaseOptions {
    dark?: boolean,
    position?: number,
    text: string,
  }

  export interface MediaIVManipulationOverlayYouTube extends MediaBaseOptions {
    channel?: string,
    text: string,
  }

  export interface MediaIVManipulationOverlaySnapchat extends MediaBaseOptions {
    position?: number,
    text: string,
  }

  export interface MediaIVManipulationOverlayWatchMojo extends MediaBaseOptions {
    text: string,
  }

  export interface MediaIVManipulationCaption extends MediaBaseOptions {
    bottom?: string,
    // a bundled font or a saved font's name (theirs, then the server's). unset: the user's Default Font setting, then
    // the server's, then the command's own (the api picks)
    font?: MediaMemeFonts | string,
    // a font file of their own instead, checked and laid out in the api's font sandbox
    fontUrl?: string,
    top?: string,
  }

  export interface MediaIVManipulationCartoon extends MediaBaseOptions {
    amount?: number,
    brightness?: number,
    levels?: number,
    method?: string,
    pattern?: number,
    saturation?: number,
  }

  export interface MediaIVManipulationCharcoal extends MediaBaseOptions {
    radius?: number,
  }

  export interface MediaIVManipulationCircle extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaIVManipulationCrop extends MediaBaseOptions {
    height: string,
    width: string,
    x?: string,
    y?: string,
  }

  export interface MediaIVManipulationCropAuto extends MediaBaseOptions {
    zoom?: boolean,
  }

  export interface MediaIVManipulationCropFace extends MediaBaseOptions {
    face?: number,
    zoom?: boolean,
  }

  export interface MediaIVManipulationDance extends MediaBaseOptions {
    amount?: number,
    bpm?: number,
    model?: string,
  }

  export interface MediaIVManipulationDatamosh extends MediaBaseOptions {
    chance?: number,
    repeat?: number,
  }

  export interface MediaIVManipulationDeepfry extends MediaBaseOptions {
    keepTransparency?: boolean,
    scale?: number,
  }

  export interface MediaIVManipulationDice extends MediaBaseOptions {
    grid?: number,
    seed?: number,
  }

  export interface MediaIVManipulationDistort extends MediaBaseOptions {
    arguments?: Array<number>,
    method: string,
  }

  export interface MediaIVManipulationEdgeDetect extends MediaBaseOptions {
    invert?: boolean,
    method?: string,
    mix?: number,
    strength?: number,
  }

  export interface MediaIVManipulationEmboss extends MediaBaseOptions {
    azimuth?: number,
    compose?: string,
    elevation?: number,
    depth?: number,
    intensity?: number,
    gray?: number,
    method?: string,
  }

  export interface MediaIVManipulationEmojiMosaic extends MediaBaseOptions {
    size?: number,
  }

  export interface MediaIVManipulationExo extends MediaBaseOptions {
    rain?: boolean,
    swirl?: boolean,
  }

  export interface MediaIVManipulationExplode extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaIVManipulationEyes extends MediaBaseOptions {
    flipped?: boolean,
    type?: MediaEyeTypes,
  }

  export interface MediaIVManipulationGlitch extends MediaBaseOptions {
    amount?: number,
    iterations?: number,
    keepTransparency?: boolean,
    seed?: number,
  }

  export interface MediaIVManipulationGlobe extends MediaBaseOptions {
    tiled?: boolean,
  }

  export interface MediaIVManipulationGlow extends MediaBaseOptions {
    amount?: number,
  }

  export interface MediaIVManipulationGradientMap extends MediaBaseOptions {
    stops: string,
  }

  export interface MediaIVManipulationGrain extends MediaBaseOptions {
    flags?: string,
    strength?: number,
  }

  export interface MediaIVManipulationHidden extends MediaBaseOptions {
    share?: number,
    size?: number,
  }

  export interface MediaIVManipulationHueCurveRGBA extends MediaBaseOptions {
    all?: Array<[number, number]>,
    alpha?: Array<[number, number]>,
    blue?: Array<[number, number]>,
    green?: Array<[number, number]>,
    red?: Array<[number, number]>,
  }

  export interface MediaIVManipulationHueShiftCCS extends MediaBaseOptions {
    gain?: number,
    gamma?: number,
    hue?: number,
    offset?: number,
    saturation?: number,
  }

  export interface MediaIVManipulationHueShiftYIQ extends MediaBaseOptions {
    hue?: number,
  }

  export interface MediaIVManipulationHueShiftHSL extends MediaBaseOptions {
    hue?: number,
    lightness?: number,
    saturation?: number,
  }

  export interface MediaIVManipulationHueShiftHSV extends MediaBaseOptions {
    brightness?: number,
    hue?: number,
    saturation?: number,
  }

  export interface MediaIVManipulationHueShiftRGB extends MediaBaseOptions {
    blue?: number,
    green?: number,
    red?: number,
  }

  export interface MediaIVManipulationImplode extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaIVManipulationInvertLAB extends MediaBaseOptions {
    a?: number,
    b?: number,
    lightness?: number,
  }

  export interface MediaIVManipulationInvertRGBA extends MediaBaseOptions {
    alpha?: number,
    blue?: number,
    green?: number,
    red?: number,
  }

  export interface MediaIVManipulationJPEG extends MediaBaseOptions {
    keepTransparency?: boolean,
    quality?: number,
  }

  export interface MediaIVManipulationLegofy extends MediaBaseOptions {
    dither?: boolean,
    palette?: string,
    size?: number,
  }

  export interface MediaIVManipulationLightRays extends MediaBaseOptions {
    sensitivity?: number,
    strength?: number,
  }

  export interface MediaIVManipulationLUT extends MediaBaseOptions {
    // the .cube as an upload or a url, one of them is needed
    cubeFile?: RequestFile,
    cubeUrl?: string,
    interpolation?: string,
    strength?: number,
  }

  export interface MediaIVManipulationMagik extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaIVManipulationMagikAnimated extends MediaIVManipulationMagik {
    boomerang?: boolean,
  }

  export interface MediaIVManipulationMandalaScope extends MediaBaseOptions {
    amount?: number,
    rotation?: number,
    scale?: number,
    translation?: number,
    zoom?: number,
  }

  export interface MediaIVManipulationMeme extends MediaBaseOptions {
    bottom?: string,
    font?: MediaMemeFonts | string,
    fontUrl?: string,
    top: string,
  }

  export interface MediaIVManipulationMirror extends MediaBaseOptions {
    percentage?: number,
  }

  export interface MediaIVManipulationMitosis extends MediaBaseOptions {
    direction?: string,
    duration?: number,
    style?: string,
  }

  export interface MediaIVManipulationMotionBlur extends MediaBaseOptionsMultiple {
    strength?: number,
    vertical?: boolean,
  }

  export interface MediaIVManipulationMultiply extends MediaBaseOptions {
    grid?: number,
    rotate?: boolean,
    seed?: number,
  }

  export interface MediaIVManipulationObjectRemoveOptions extends MediaBaseOptions {
    object?: string,
  }

  export interface MediaIVManipulationOffset extends MediaBaseOptions {
    background?: string,
    x?: string,
    y?: string,
  }

  export interface MediaIVManipulationOrb extends MediaBaseOptions {
    direction?: string,
  }

  export interface MediaIVManipulationOverlayFace extends MediaBaseOptionsMultiple {
    scale?: number,
  }

  export interface MediaIVManipulationOverlayFlies extends MediaBaseOptions {
    amount?: number,
    degrees?: number,
    flyImage?: string,
    speed?: number,
  }

  export interface MediaIVManipulationOverlayWatermark extends MediaBaseOptionsMultiple {
    margin?: number,
    opacity?: number,
    size?: number,
  }

  export interface MediaIVManipulationPaint extends MediaBaseOptions {
    radius?: number,
  }

  export interface MediaIVManipulationPhoSimp extends MediaBaseOptions {
    filters: Array<number>,
    gridx?: number,
    gridy?: number,
  }

  export interface MediaIVManipulationPinchPunch extends MediaBaseOptions {
    intensity?: number,
    x?: number,
    xScale?: number,
    y?: number,
    yScale?: number,
  }

  export interface MediaIVManipulationPix2Pix extends MediaBaseOptions {
    model: string,
  }

  export interface MediaIVManipulationPixelate extends MediaBaseOptions {
    noLines?: boolean,
    pixelWidth?: number,
  }

  export interface MediaIVManipulationPixelSort extends MediaBaseOptions {
    angle?: number,
    interval?: MediaPixelSortIntervals,
    length?: number,
    lower?: number,
    randomness?: number,
    reverse?: boolean,
    seed?: number,
    sortBy?: MediaPixelSortFunctions,
    upper?: number,
  }

  export interface MediaIVManipulationPopArt extends MediaBaseOptions {
    grid?: number,
  }

  export interface MediaIVManipulationPrism extends MediaBaseOptions {
    angle?: number,
    clockwise?: boolean,
    repeat?: boolean,
    still?: boolean,
    tilt?: number,
  }

  export interface MediaIVManipulationQuadart extends MediaBaseOptions {
    type?: MediaQuadartTypes,
  }

  // uncaption's `tolerance`, then caption's options
  export interface MediaIVManipulationRecaption extends MediaIVManipulationCaption {
    tolerance?: number,
  }

  export interface MediaIVManipulationResize extends MediaBaseOptions {
    kernel?: string,
    ratio?: boolean,
    scale?: number,
    size?: string,
    type?: string,
  }

  export interface MediaIVManipulationRGBSplit extends MediaBaseOptions {
    offset?: number,
  }

  export interface MediaIVManipulationRipple extends MediaBaseOptions {
    amplitude?: number,
    offset?: number,
    power?: number,
    rmin?: number,
    type?: string,
    width?: number,
  }

  export interface MediaIVManipulationRotate extends MediaBaseOptions {
    crop?: boolean,
    degrees?: number,
  }

  export interface MediaIVManipulationRotate3d extends MediaBaseOptions {
    crop?: string,
    order?: string,
    pan?: number,
    roll?: number,
    tilt?: number,
    zoom?: number,
  }

  export interface MediaIVManipulationScramble extends MediaBaseOptions {
    grid?: number,
    norotate?: boolean,
    rotate?: boolean,
    seed?: number,
  }

  export interface MediaIVManipulationSetFPS extends MediaBaseOptions {
    fps: number,
  }

  export interface MediaIVManipulationSetFrameCount extends MediaBaseOptions {
    count: number,
  }

  export interface MediaIVManipulationShake extends MediaBaseOptions {
    horizontal?: number,
    randomize?: boolean,
    vertical?: number,
  }

  export interface MediaIVManipulationSharpen extends MediaBaseOptions {
    scale?: number,
  }

  export interface MediaIVManipulationSlide extends MediaBaseOptions {
    direction?: string,
    speed?: number,
  }

  export interface MediaIVManipulationSnipFrames extends MediaBaseOptions {
    end?: number,
    start?: number,
  }

  export interface MediaIVManipulationSpin extends MediaBaseOptions {
    circle?: boolean,
    clockwise?: boolean,
    crop?: boolean,
  }

  export interface MediaIVManipulationSpin3d extends MediaBaseOptions {
    clockwise?: boolean,
    tilt?: number,
    zoom?: number,
  }

  export interface MediaIVManipulationStretch extends MediaBaseOptions {
    crop?: boolean,
    height?: number,
    width?: number,
  }

  export interface MediaIVManipulationSwapRGBA extends MediaBaseOptions {
    channels?: string,
  }

  export interface MediaIVManipulationSwirl extends MediaBaseOptions {
    degrees?: number,
  }

  export interface MediaIVManipulationTimecodeVegas extends MediaBaseOptions {
    type?: string,
    x?: string,
    y?: string,
  }

  export interface MediaIVManipulationTrim extends MediaBaseOptions {
    margin?: number,
    threshold?: number,
  }

  export interface MediaIVManipulationTunnel extends MediaBaseOptions {
    spiral?: boolean,
  }

  export interface MediaIVManipulationTVSimulator extends MediaBaseOptions {
    detailZoom?: number,
    lineSync?: number,
    vertical?: boolean,
  }

  export interface MediaIVManipulationUncaption extends MediaBaseOptions {
    tolerance?: number,
  }

  export interface MediaIVManipulationUniverse extends MediaBaseOptions {
    space?: number,
  }

  export interface MediaIVManipulationVaporwave extends MediaBaseOptions {
    text?: string,
  }

  export interface MediaIVManipulationWatercolor extends MediaBaseOptions {
    contrast?: number,
    edge?: number,
    mixing?: number,
    smoothing?: number,
  }

  export interface MediaIVManipulationWave extends MediaBaseOptions {
    amplitude?: number,
    waveLength?: number,
  }

  export interface MediaIVManipulationWaveAnimated extends MediaIVManipulationWave {
    speed?: number,
  }

  export interface MediaIVManipulationWaveVegas extends MediaBaseOptions {
    xFrequency?: number,
    xIntensity?: number,
    xPhase?: number,
    xSpeed?: number,
    yFrequency?: number,
    yIntensity?: number,
    yPhase?: number,
    ySpeed?: number,
  }

  export interface MediaIVManipulationWiggle extends MediaBaseOptions {
    amount?: number,
    direction?: string,
    loop?: boolean,
    speed?: number,
    wavelengths?: number,
  }

  export interface MediaIVManipulationWobble extends MediaBaseOptions {
    amount?: number,
    duration?: number,
    wobbles?: number,
  }

  export interface MediaIVManipulationWrap extends MediaBaseOptionsMultiple {
    clip?: boolean,
    light?: number,
    opacity?: number,
    relief?: number,
    rotate?: number,
    size?: number,
    x?: number,
    y?: number,
  }

  export interface MediaIVManipulationXyt extends MediaBaseOptions {
    // a text bubble template's words (its own without them)
    text?: string,
    // the .xyt as an upload, a url, or a built-in template's id/name (the api's library), one of them is needed
    xytFile?: RequestFile,
    xytId?: string,
    xytUrl?: string,
  }

  export interface MediaIVManipulationZoom extends MediaBaseOptions {
    amount?: number,
  }

  export interface MediaIVManipulationZoomBlur extends MediaBaseOptions {
    amount?: number,
    expand?: boolean,
  }

  export interface MediaIVToolsImageToAudio extends MediaBaseOptions {
    duration?: number,
    high?: number,
    invert?: boolean,
    low?: number,
    mode?: MediaImageToAudioModes,
    scale?: MediaImageToAudioScales,
  }

  export interface MediaIVToolsOCRTranslate extends MediaBaseOptions {
    from?: GoogleLocales,
    to?: GoogleLocales,
  }

  export interface MediaIVToolsFax extends MediaBaseOptions {
    mode?: MediaFaxModes,
  }

  export interface MediaIVToolsSSTV extends MediaBaseOptions {
    mode?: MediaSSTVModes,
  }


  export interface ModerationSafetyScan extends MediaBaseOptionsMultiple {
    context?: ModerationTextContext,
    customCategory?: string,
    customInstruct?: string,
    customQuery?: string,
    customThreshold?: number,
    extractFrames?: boolean,
    logFlags?: boolean,
    safe?: boolean,
    sourceUrl?: string,
    text?: string,
  }

  export interface ModerationTextScan {
    context?: ModerationTextContext,
    safe?: boolean,
    text: string,
  }

  // where scanned text came from, so the scanner doesn't read tag games or dictionary definitions as someone's message
  export type ModerationTextContext = 'tag' | 'urban';


  export interface PutGeneratedTagError {
    error: string,
  }

  export interface PutGuildSettings {
    icon: null | string,
    name: string,
  }

  export interface PutInfoDiscordGuilds {
    guildIds: Array<string>,
    shardCount: number,
    shardId: number,
  }

  export interface PostInfoDiscordGuildsChanges {
    added: Array<{guildId: string, memberCount?: number, shardId: number}>,
    // guilds the bot left or was removed from
    removed: Array<string>,
    // guilds discord listed in READY that the bot had already left, deleted right after (no join/leave history)
    pruned: Array<string>,
    shardCount: number,
  }

  export interface PutInfoDiscord {
    clusterId: number,
    ramUsage: number,
    shardCount: number,
    shardsPerCluster: number,
    shards: Array<{
      shardId: number,
      status: string,
  
      applications?: number,
      channels?: number,
      channelThreads?: number,
      emojis?: number,
      events?: number,
      guilds?: number,
      guildScheduledEvents?: number,
      members?: number,
      memberCount?: number,
      messages?: number,
      permissionOverwrites?: number,
      presences?: number,
      presenceActivities?: number,
      roles?: number,
      stageInstances?: number,
      typings?: number,
      users?: number,
      voiceStates?: number,
    }>,
  }

  export interface PutInfoMetrics {
    clusterId: number,
    // the cluster's `usageevents.ts` counts since its last report
    events?: Array<{
      count: number,
      detail: string,
      kind: string,
      name: string,
    }>,
    histograms: Array<{
      counts: Array<number>,
      labels: Record<string, string>,
      name: string,
      sum: number,
    }>,
    samples: Array<{
      labels: Record<string, string>,
      name: string,
      value: number,
    }>,
  }

  export interface PutServerSettings {

  }

  export interface PutTag {
    communityId?: string,
    content?: string,
    name: string,
    referenceTagId?: string,
  }

  export interface PutTagsDirectoryTag {
    category?: TagDirectoryCategories,
    description?: string,
    title?: string,
  }

  export interface PutTagBlobs {
    blobs: Array<{
      storageId: string,
      storageType: TagBlobStorageTypes,
      value: Buffer | string,
    }>,
    channelId: string,
    communityId?: string,
    userId: string,
  }

  export interface PutTagVariable {
    name: string,
    value: string,
  }

  export interface PutTagVariables {
    channelId: string,
    communityId?: string,
    userId: string,
    variables: Array<{
      name: string,
      storageId: string,
      storageType: TagVariableStorageTypes,
      value: string,
    }>,
  }

  export interface PutUser {
    avatar: null | string,
    bot: boolean,
    blocked?: boolean,
    blockedReason?: null | string,
    channelId?: null | string,
    discriminator: string,
    username: string,
  }


  export interface Search4Chan {
    board: string,
    safe?: boolean,
  }

  export interface Search4ChanRandom {
    nsfw: boolean,
  }

  export interface SearchBing {
    query: string,
    safe?: boolean,
  }

  export interface SearchBingImages {
    query: string,
    safe?: boolean,
  }

  export interface SearchDuckDuckGo {
    query: string,
    safe?: boolean,
  }

  export interface SearchDuckDuckGoImages {
    query: string,
    safe?: boolean,
  }

  export interface SearchE621 {
    max_results?: number,
    query: string,
  }

  export interface SearchE926 {
    max_results?: number,
    query: string,
  }

  export interface SearchGoogle {
    locale?: GoogleLocales,
    maxResults?: number,
    query: string,
    safe?: boolean | string,
    showUnknown?: boolean | string,
  }

  export interface SearchGoogleImages {
    locale?: GoogleLocales,
    maxResults?: number,
    query: string,
    safe?: boolean | string,
  }

  export interface SearchGoogleReverseImages {
    url: string,
  }

  export interface SearchImgur {
    query: string,
  }


  export interface SearchOpenverse {
    query: string,
    safe?: boolean,
  }

  export interface SearchReddit {
    maxResults?: number,
    query: string,
    safe?: boolean | string,
    sort?: RedditSortTypes,
    subreddit?: string,
    time?: RedditTimeTypes,
  }

  export interface SearchRule34 {
    query: string,
  }

  export interface SearchRule34Paheal {
    query: string,
  }

  export interface SearchSteam {
    query: string,
    steamId?: string,
  }

  export interface SearchSteamEmojis {
    maxResults?: number,
    query: string,
  }

  export interface SearchSteamProfile {
    query: string,
  }

  export interface SearchUrban {
    query: string,
  }

  export interface SearchUrbanRandom {

  }

  export interface SearchWikihow {
    query: string,
  }

  export interface SearchWikihowRandom {

  }

  export interface SearchWolframAlpha {
    query: string,
  }

  export interface SearchYandex {
    query: string,
    safe?: boolean,
  }

  export interface SearchYandexImages {
    query: string,
    safe?: boolean,
  }

  export interface SearchYoutube {
    query: string,
    sp?: string,
  }


  // the commands page's before/after preview, a formatter command's `PREVIEW` (see `owner.upload.commands`). `inputs` are
  // the api's preview samples (`b1`, `face`, `voice`... see the api's `COMMAND_PREVIEW_SAMPLES`), the mediascript gets them as `FILE_1`, `FILE_2`... in order,
  // none for commands that make their media from nothing
  export interface CommandPreview {
    // what it shows, as typed without the prefix
    example: string,
    inputs: Array<'b1' | 'bordered' | 'captioned' | 'displacement' | 'face' | 'face2' | 'funface' | 'grade' | 'gradient' | 'greenscreen' | 'movie' | 'music' | 'photo' | 'preview1280' | 'preview2' | 'qr' | 'quiet' | 'stereo' | 'twirl' | 'video' | 'video2' | 'voice'>,
    script: string,
  }


  export interface UploadCommands {
    commands: Array<{
      aliases?: Array<string>,
      args?: Array<{
        aliases: Array<string>,
        choices?: Array<{description: string, description_localizations?: Record<string, string>, value: string}>,
        description?: string,
        // slash command options only, by language like `description_localizations`
        description_localizations?: Record<string, string>,
        name: string,
        name_localizations?: Record<string, string>,
        prefix: string,
        // slash command options only, prefixed args are all optional
        required?: boolean,
      }>,
      category: string,
      credits?: Array<{id?: string, name: string, url?: string}>,
      description?: string,
      // translations of `description` by language ('es', 'pt-BR'), for the site's commands page
      description_localizations?: Record<string, string>,
      dmable?: boolean,
      examples?: Array<string>,
      id: string,
      name: string,
      // slash/context menu commands only, the full name by language like `description_localizations`
      name_localizations?: Record<string, string>,
      ratelimits?: Array<{duration: number, key?: string, limit: number, type: string}>,
      type: number,
      usage: string,
    }>,
    previews?: Array<CommandPreview & {id: string}>,
  }


  export interface UtilitiesCodeRun extends MediaBaseOptionsMultiple {
    code: string,
    language: string,
    // a verified directory tag's code, it gets a premium user's time to run
    premiumLimits?: boolean,
    safe?: boolean,
    stdin?: string,
    urls?: Array<string | {filename?: string, url: string}>,
    version?: string,
  }

  export interface UtilitiesFetchMedia extends MediaUploadBaseOptions {
    signal?: AbortSignal,
    downloadQuality?: string,
    locale?: string,
    maxFileSize?: number,
    mediaFormat?: string,
    // a post with more than one media also brings the rest of its group of this many (0-9, 10-19, ..) holding
    // `mediaPosition`, as `files` with `gallery`, in one request
    mediaGallerySize?: number,
    mediaPosition?: number,
    url: string,
  }

  export interface UtilitiesFetchText {
    maxFileSize?: number,
    stripHtml?: boolean,
    url: string,
  }

  export interface UtilitiesLocations {
    limit?: number,
    query: string,
  }

  export interface UtilitiesMediascript extends MediaBaseOptionsMultiple {
    code: string,
    maxFileSize?: number,
    maxFileSizeStrict?: boolean,
    mlDiffusionModel?: string,
  }

  export interface UtilitiesMLEdit extends MediaBaseOptionsMultiple {
    expand?: boolean,
    model?: string,
    query: string,
    seed?: number,
    steps?: number,
    strength?: number,
  }

  export interface UtilitiesMLImagine extends MediaUploadBaseOptions {
    model?: string,
    query: string,
    seed?: number,
    steps?: number,
  }

  export interface UtilitiesMLInterrogate extends MediaBaseOptions {
    model?: string,
  }

  export interface UtilitiesMLMashup extends MediaBaseOptionsMultiple {
    model?: string,
    seed?: number,
    steps?: number,
    strength?: number,
  }

  export interface UtilitiesMLPixelart extends MediaUploadBaseOptions {
    // one sprite of a grid (0 to 3) made again alone and bigger, with the grid's `seed`
    index?: number,
    query: string,
    seed?: number,
  }

  export interface UtilitiesMLTone {
    text: string,
  }

  export interface UtilitiesProxyRequest {
    data?: Record<string, boolean | number | string>,
    dataJSON?: Record<string, any>,
    files?: Array<RequestFile>,
    headers?: Record<string, string>,
    method: string,
    query?: Record<string, string>,
    url: string,
  }

  export interface UtilitiesQrCreate {
    margin?: number,
    query: string,
    size?: number | string,
  }

  export interface UtilitiesQrScan {
    url: string,
  }

  export interface UtilitiesScreenshot extends MediaUploadBaseOptions {
    browser?: ScreenshotBrowsers,
    darkmode?: boolean,
    height?: number,
    timeout?: number,
    url: string,
    wait?: number,
    width?: number,
  }

  export interface UtilitiesUnicode {
    limit?: number,
    query: string,
  }

  export interface UtilitiesWeather {
    query?: string,
    units?: string,
  }

  export interface VoiceCloneAdd {
    file?: RequestFile,
    url?: string,
  }

  export interface DeleteSavedFont {
    communityId?: string,
  }

  export interface EditSavedFont {
    communityId?: string,
    name: string,
  }

  export interface FetchSavedFonts {
    communityId?: string,
  }

  export interface VoiceCloneEdit {
    name: string,
  }

  // `VoiceCloneTypes` to clone it again on, from its stored clips, moving to fish.audio needs NotSoCredits
  export interface VoiceCloneTransfer {
    platformType: number,
  }
}


export namespace RestResponses {
  export type CreateGuildLogger = Collections.BaseCollection<string, CommunitySettingsLogger>;
  export type CreateGuildPrefix = Collections.BaseCollection<string, CommunitySettingsPrefix>;

  export type CreateCommandResponseExtra = RestResponsesRaw.CreateCommandResponseExtra;
  export type DeleteCommandsResponses = RestResponsesRaw.DeleteCommandsResponses;
  export type DeleteGuildLogger = Collections.BaseCollection<string, CommunitySettingsLogger>;
  export type DeleteGuildPrefix = Collections.BaseCollection<string, CommunitySettingsPrefix>;
  export type DeleteGuildRules = CommunitySettings;
  export type EditGuildLogger = Collections.BaseCollection<string, CommunitySettingsLogger>;
  export type DeleteVoice = null;

  export type EditCommunitySettings = CommunitySettings;
  export type EditGuildRule = CommunitySettings;
  export type EditGuildSettings = CommunitySettings;
  export type EditUser = UserFull;

  export type FetchCommunitySettings = CommunitySettings;
  export type FetchGuildSettings = CommunitySettings;
  export type FetchUser = UserFull;

  export type SearchGoogleImages = Array<GoogleSearchImageResult>;

  export type PutCommunitySettings = CommunitySettings;
  export type PutGuildRules = CommunitySettings;
  export type PutGuildSettings = CommunitySettings;
  export type PutInfoDiscord = null;
  export type PutInfoMetrics = null;
  export type PutInfoDiscordGuilds = null;
  export type PostInfoDiscordGuildsChanges = null;
  export type PutUser = UserFull;
}


export namespace RestResponsesRaw {
  export interface AddGuildFeature {
    community_id: string,
    discord_guild_id: string | null,
    features: Array<string>,
    id: string,
  }

  // `likes` (hearts, favorites), `upvotes` (reddit's score), `notes` (tumblr), `saves` (pinterest), `reposts` (retweets,
  // shares), `comments` (replies), `views` (plays)
  export type FetchMediaPostStat = 'comments' | 'likes' | 'notes' | 'reposts' | 'saves' | 'upvotes' | 'views';

  // any field can be null, sites give different things
  export interface FetchMediaPost {
    author_name: null | string,
    author_url: null | string,
    author_username: null | string,
    // the site's name, like 'TikTok'
    site: null | string,
    // what the site counted when it was downloaded, only the ones it gave (missing on posts cached before stats)
    stats?: Partial<Record<FetchMediaPostStat, number>>,
    text: null | string,
    // unix seconds
    timestamp: null | number,
    // only on sites whose posts have one apart from their text (a video's or a reddit post's)
    title?: null | string,
    url: null | string,
    // the post the media is from when it isn't this one's own (an X quote tweet of a picture, the post itself only text)
    quoted?: null | FetchMediaPostQuoted,
  }

  export interface FetchMediaPostQuoted {
    author_name: null | string,
    author_url: null | string,
    author_username: null | string,
    text: null | string,
    url: null | string,
  }

  export interface RenderAllowance {
    hour_limit: number,
    hour_used: number,
    kind: 'code' | 'render',
    limit: number,
    used: number,
  }

  export interface FileResponse {
    arguments: null | Record<string, any>,
    // text to speech with a cloned voice, see `GenerateTag`
    credits_alert?: CreditsAlert,
    // a fetch of a post with more than one media (a gallery/carousel): how many it has (each item says which one it is,
    // its `position`, the ones of a `mediaGallerySize` group that couldn't be downloaded are left out). each is the same
    // url at another `media_position`
    pages?: {count: number},
    // ms a free job waited in the `low` queue (>= 5000ms), for a contextual upsell
    queue_wait_ms?: number,
    // remaining rolling 24h render allowance when <= 5 left (only when enforced)
    allowance?: RenderAllowance,
    // true when a free 4K-eligible still was shrunk down to 2048px, for a contextual upsell
    still_capped?: boolean,
    // every media of the response, never empty: the first is the main one (a job that made several, like pixel art's
    // sprites or a post's gallery, has them all here in order)
    items: Array<FileResponseItem>,
    took: number,
  }

  // one media of a `FileResponse` (or a code run's output)
  export interface FileResponseItem {
    file: {
      filename: string,
      filename_base: string,
      filename_safe: string,
      filename_safe_base: string,
      metadata: {
        duration: number,
        extension: string,
        framecount: number,
        height: number,
        mimetype: string,
        size: number,
        // its frames aren't all the same size (bouncing webms), width/height are the first one's
        variable_frame_sizes?: boolean,
        width: number,
      },
      has_nsfw: boolean,
      value: null | string,
    },
    // a fetch (`.download`) without (enough) premium whose video had a better quality than their cap, `tier` is the
    // lowest one that downloads `best`
    download_quality?: {best: string, capped: string, tier: 'premium' | 'premium_plus'},
    // what it was made from (the input before the edit, a download before it was converted), null when nothing was
    // edited (a code run's output)
    source: null | {
      metadata: {
        duration: number,
        extension: string,
        framecount: number,
        height: number,
        mimetype: string,
        size: number,
        width: number,
      },
    },
    // a fetch (`.download`) of a social media post: its text and who posted it, whatever the site gave (auto-embed's
    // text). per item since a page can have its own (a reddit gallery image's caption and link are in its text)
    post?: FetchMediaPost | null,
    // a fetch of a post with more than one media (`pages`): which of them this is (0 based, the one the site picked when
    // the asked one was past the end)
    position?: number,
    storage: null | FileResponseStorage,
  }

  export interface FileResponseStorage {
    expires_at: null | string,
    filename: string,
    filename_base: string,
    filename_safe: string,
    filename_safe_base: string,
    id: string,
    metadata: {
      duration: number,
      extension: string,
      framecount: number,
      height: number,
      mimetype: string,
      size: number,
      width: number,
    },
    temporary: boolean,
    urls: {
      cdn: string,
      delete?: string,
      vanity: string,
    },
    user: Record<string, any>,
    vanity: string,
  }

  export interface JobResponse {
    id: string,
    result: {
      error: string | null,
      // the same code and metadata the api would've errored with if it ran outside of a job
      error_code?: number | null,
      error_metadata?: Record<string, unknown>,
      response: FileResponse | null,
    },
    // while queued: how many jobs are ahead of it (0 is next), and which premium tier's queue it's in
    position?: number,
    queue?: 'free' | 'premium' | 'premium_server' | null,
    // while running (and `time_limit` while queued too): what it's doing, and the seconds it gets
    stage?: 'downloading' | 'processing' | null,
    time_limit?: number | null,
    status: string,
    user_id: string,
  }

  export interface MediaAVToolsIdentifySong {
    album: {name: string},
    artists: Array<{
      langs?: Array<{name: string, code: string}>,
      name: string,
      roles?: Array<string>,
    }>,
    duration: number,
    exids: string | null,
    genres: Array<string>,
    ids: {acrid: string, isrc: string, upc: string},
    label: string,
    platforms: {
      apple_music: MediaAVToolsIdentifySongPlatform | null,
      deezer: MediaAVToolsIdentifySongPlatform | null,
      musicbrainz: MediaAVToolsIdentifySongPlatformPartial | null,
      spotify: MediaAVToolsIdentifySongPlatform | null,
      youtube: MediaAVToolsIdentifySongPlatformPartial | null,
      raw: any,
    },
    release_date: string,
    result_from: number,
    score: number,
    timestamp: number,
    title: string,
  }

  export interface MediaAVToolsIdentifySongPlatform {
    album: {
      cover_url: string | null,
      id: string,
      name: string,
    },
    artist: {
      cover_url?: string | null,
      id: string,
      name: string,
    },
    bpm: number,
    disc: number,
    duration: number,
    genres: Array<string>,
    id: string,
    isrc: string,
    metadata: {
      audio_locale?: string,
      audio_traits?: Array<string>,
      has_lyrics?: boolean,
      has_time_synced_lyrics?: boolean,
      is_mastered_for_itunes?: boolean,
    },
    preview_url: string | null,
    release_date: string | null,
    title: string,
    track: number,
    url: string,
  }

  export interface MediaAVToolsIdentifySongPlatformPartial {
    id: string,
    url: string,
  }

  export type MediaAVToolsIdentify = Array<MediaAVToolsIdentifySong>;

  export interface MediaAVToolsFSKDecode {
    duration: number,
    mode: MediaFSKModes,
    text: string,
  }

  export interface MediaAVToolsTranscribe {
    chunks: Array<{
      language: string | null,
      text: string,
      timestamp: [number | null, number | null],
    }>,
    duration: number,
    languages: Array<string>,
    text: string,
    // the transcription as the subtitles or lyrics file asked for (`file`), null when nothing was said
    file?: null | string,
    // with `speakers`: what each voice said in order (voices numbered from 1 across the session) and how many voices the
    // session has heard so far, null when they couldn't be told apart (the service is off or failed)
    speakers?: null | {
      turns: Array<{end: number, start: number, text: string, voice: number}>,
      voices: number,
    },
  }

  export type CreateGuildLogger = Array<GuildLogger>;
  export type CreateGuildPrefix = Array<GuildPrefix>;

  export type CreateReminder = Reminder;

  export type CreateReport = Report;

  export type CreateReportMessage = ReportMessage;

  export interface CreateTagUse {
    // the content it runs (an alias' reference tag) is a verified directory listing, see `TagContext.directoryVerified`
    directory_verified: boolean,
    last_used: string,
  }

  export type CreateTagsDirectoryTagVerification = TagDirectory;

  export interface CreateUserCommand {
    
  }

  export type CreateVoiceClone = VoiceCloneSpeech;

  export type SweepGuild = null;
  export interface CreateCommandResponseExtra {
    // 0 when the trigger's response isn't stored (yet) or it has too many already
    updated: number,
  }
  export interface DeleteCommandsResponses {
    deleted: number,
  }
  export type DeleteGuildLogger = Array<GuildLogger>;
  export type DeleteGuildPrefix = Array<GuildPrefix>;
  export type DeleteGuildRules = Array<GuildRule>;

  export type DeleteReminder = null;

  export type EditReminder = Reminder;
  // `claimed`: this call marked it as being sent, false when an earlier delivery already had (only delete it then)
  export type PostReminderSent = Reminder & {claimed: boolean};

  export type DeleteTagSearch = null;
  export type DeleteTagsDirectoryTagVerification = TagDirectory;
  export type DeleteTagVariable = null;

  export type EditGuildLogger = Array<GuildLogger>;
  export type EditGuildRule = Array<GuildRule>;
  export type EditGuildSettings = CommunitySettings;
  export type EditCommunitySettings = CommunitySettings;
  export type EditTag = Tag;
  export type EditTagsDirectoryTag = TagDirectory;
  export type EditUser = User;
  export type EditUserSettings = UserSettings;

  export interface FetchCommandsResponses {
    count: number,
    results: Array<{
      channel_id: string,
      command_id: string | null,
      discord_id?: null | string,
      // more messages the run sent, deleted along with `message_response_id`
      extra_response_ids: Array<string>,
      last_touched: string,
      llm_response_id: string | null,
      message_response_id: string,
      message_trigger_id: string,
      message_trigger_type: number,
      tag_id: string | null,
      user_id: string,
    }>,
  }

  export interface FetchCommandsUsage {
    results: Array<CommandUsage>,
    total: {count: number, since: number},
  }

  export type FetchCommunitySettings = CommunitySettings;
  export type FetchGuildSettings = CommunitySettings;

  export interface FetchGuildTagsCommands {
    count: number,
    tags: Array<Tag>,
  }

  export interface FetchReminders {
    count: number,
    reminders: Array<Reminder>,
  }

  export interface PutGuildTimedBans {
    timed_bans: Array<TimedBan>,
  }

  export type DeleteGuildTimedBan = null;

  export type PostGuildTimedBanLifted = TimedBan;

  // false when someone (another cluster, the live event or a catch-up) already delivered it
  export interface PostGuildReportMessageDelivered {
    claimed: boolean,
  }

  // replies no cluster delivered in the last 15 minutes, oldest first (100 at most), each like its
  // `GUILD_REPORT_MESSAGE_CREATE` event
  export interface FetchGuildReportMessagesUndelivered {
    messages: Array<{log_messages: Array<GuildReportLogMessage>, message: GuildReportMessage, report: GuildReport}>,
  }

  export interface DeleteGuildTimedBans {
    timed_bans: Array<TimedBan>,
  }

  export interface GuildMusicQueueItem {
    // the album/playlist it was queued with, its tracks share it (each time it's queued). Its name is only shown, two can
    // have the same one
    batch_id: null | string,
    batch_name: null | string,
    // when it was queued (unix milliseconds)
    created: number,
    discord_id?: null | string,
    // an nsb.gg link's real file name (its url only has its vanity), null for any other link and for tracks. Older api
    // versions leave it out
    filename?: null | string,
    guild_id: string,
    id: string,
    // 1 is next, the playing item is 0
    position: number,
    source: 'opus' | 'url',
    // an opus.rip track's id (`MusicTrack.id`), null for a link. Older api versions leave it out
    source_id?: null | string,
    status: 'converting' | 'playing' | 'queued' | 'ready',
    // an opus.rip track's from its search result, a link's once it's converted (when it's next). `url` is the converted
    // file's cdn.nsb.gg link, opus.rip's cdn urls are never given out
    track: null | {
      album: null | string,
      artist: null | string,
      duration: number,
      isrc: null | string,
      thumbnail: null | string,
      title: string,
      url: null | string,
    },
    // the link it came from (an opus.rip track's service page, can be empty)
    url: string,
    user_id: string,
  }

  // a music node (notsobot.voice), owners manage them on the dashboard
  export interface MusicNode {
    created: string,
    enabled: boolean,
    id: string,
    name: string,
    // its `VOICE_PASSWORD`
    password: string,
    // `http://host:2333`
    url: string,
  }

  export interface FetchMusicNodes {
    nodes: Array<MusicNode>,
  }

  // a server the bot is playing music in, kept by the api so a restart (of the bot and its node) can carry on
  export interface MusicSession {
    channel_id: string,
    // the node's stacked live effects, put back on when a restart rejoins
    effects: Array<string>,
    // the playing track would have ended by now
    finished: boolean,
    guild_id: string,
    // paused too long, we left. a restart doesn't rejoin it, the next `music play` carries on from `position`
    held: boolean,
    node_id: null | string,
    paused: boolean,
    // `pause_alone` paused it, nobody else in the channel could hear it
    paused_alone: boolean,
    // milliseconds, where the track is about now
    position: number,
    // how fast it plays with the effects and the tempo, 1 for neither
    speed: number,
    // 24/7, rejoined even with nobody listening
    stay: boolean,
    // the node's tempo (percent, the pitch kept), put back when a restart rejoins
    tempo: number,
    // the node's volume (percent), put back when a restart rejoins
    volume: number,
  }

  export interface FetchMusicSessions {
    sessions: Array<MusicSession>,
  }

  // an opus.rip track from a search, sent back as it is to queue it
  export interface MusicTrack {
    album: null | {id: string, image: null | string, name: string},
    artist: string,
    // milliseconds
    duration: number,
    id: string,
    isrc: Array<string>,
    thumbnail: null | string,
    title: string,
  }

  export interface MusicSearchResult {
    // null for a link (`url`), downloaded and converted when it's next
    track: MusicTrack | null,
    url: null | string,
  }

  export interface SearchMusic {
    // an album/playlist: its name, how many tracks it has (`results` are the ones found, at most 50) and its link
    collection?: {name: null | string, total: number, url: string},
    results: Array<MusicSearchResult>,
    // `search` for text (results to pick from), `resolve` for a spotify/deezer/tidal/apple music/youtube music track
    // link, `collection` for an album/playlist link, `url` for any other link (youtube links error)
    type: 'collection' | 'resolve' | 'search' | 'url',
  }

  export interface FetchGuildMusic {
    // seconds a track fades into the next (0 off), it only fades with `premium`
    crossfade: number,
    current: GuildMusicQueueItem | null,
    // dj mode (on by default): controlling the music needs manage server or the dj role, no votes
    dj_only: boolean,
    // the dj role the server picked, null when it hasn't (roles named "notsomusic" count then)
    dj_role_id: null | string,
    // the queue takes turns between who queued (a server setting)
    fair_queue: boolean,
    // paused too long and we left, `current` carries on from here (milliseconds) once we join again
    held_position: null | number,
    // back to off when the bot leaves or the queue runs out
    loop: MusicLoopModes,
    // queue rules: the longest track that can be queued (seconds, null for no limit), no track queued twice at once
    max_duration: null | number,
    no_duplicates: boolean,
    // paused while nobody else in the channel can hear it, carrying on when someone can again (on for everyone, only
    // `premium` can turn it off)
    pause_alone: boolean,
    // seconds paused before we leave with the track held (0 right away), without 24/7
    pause_timeout: number,
    // music's premium perks (24/7, the bigger `queue_limit`): a premium server, or `MUSIC_ACCESS`
    premium: boolean,
    queue: Array<GuildMusicQueueItem>,
    queue_limit: number,
    // the saved effects, volume and tempo (percents), what our next session starts with (with `premium`) until someone
    // changes them
    sound: {effects: Array<string>, tempo: number, volume: number},
    // 24/7 (on by default), it only stays with `premium`
    stay: boolean,
    // pausing someone else's track is a vote
    vote_pause: boolean,
    // resuming someone else's track is a vote
    vote_resume: boolean,
    // skipping someone else's track is a vote
    vote_skip: boolean,
  }

  // a track the server's music played, a copy of its queue item's (`track.url` is always null, it expired)
  export interface GuildMusicHistoryItem {
    discord_id?: null | string,
    filename?: null | string,
    guild_id: string,
    id: string,
    // when the last of its `plays` started (unix milliseconds), the same as `played` for one play
    last_played: number,
    // when it started playing (unix milliseconds)
    played: number,
    // how many times it played in a row (the track loop), it looped for about this many times its duration
    plays: number,
    queue_item_id: string,
    source: 'opus' | 'url',
    source_id: null | string,
    track: GuildMusicQueueItem['track'],
    url: string,
    user_id: string,
  }

  export interface FetchGuildMusicHistory {
    // newest first
    items: Array<GuildMusicHistoryItem>,
  }

  // a top list's entry, `plays` only counts a queue item once (finished, or 30 seconds before a skip), loops and early
  // skips only add `played_ms`
  export interface GuildMusicStatsCounts {
    played_ms: number,
    plays: number,
    // a loop playing a song again after its counted play, not in `plays`
    repeats: number,
  }

  // a track as it last played (`track.url` is always null)
  export interface GuildMusicStatsTrack extends GuildMusicStatsCounts {
    source: 'opus' | 'url',
    track: GuildMusicQueueItem['track'],
    url: string,
  }

  // `counted` is what the daily cap let through (0 once it's reached), `today` what counted today in this game
  export interface AwardGamePoints {
    counted: number,
    today: number,
    total: number,
  }

  export interface FetchGamePointsLeaderboard {
    game: GamePointsGames | null,
    items: Array<{
      avatar_url: null | string,
      discord_id?: null | string,
      points: number,
      premium_tier?: 'max' | 'plus' | 'premium' | null,
      rank: number,
      user_id: string,
      username: string,
    }>,
    period: GamePointsPeriods,
    scope: 'community' | 'global' | 'guild',
  }

  // ranks are null with 0 points (on that board)
  // one game's record (`games` counts every recorded game, solo ones too) and its own stats, any stat can be missing
  export interface GameStatsEntry {
    best_win_streak: number,
    games: number,
    left: number,
    losses: number,
    // spill, durak, wild eights, dominoes, okey, dots & boxes and poker (the api's `PLACE_GAMES`): wins and losses by the place they finished in (`{"1": wins, "2": ...}`, only the
    // places they had; a shared first is a tie, not a place), `{}` for every other game
    places: Record<string, number>,
    solo: number,
    stats: {
      // the game's own score, not global points
      best_score?: number,
      // spill: the most cells they held at a match's end
      best_cells?: number,
      // durak: their longest run of matches without ending as the fool (`fool_free_streak` is the current one)
      best_fool_free_streak?: number,
      // mancala: the most seeds they won a match by
      best_margin?: number,
      // clear ground: their quickest race clear per size, in milliseconds (hits' penalties in)
      best_time_large?: number,
      best_time_medium?: number,
      best_time_small?: number,
      best_time_tall?: number,
      // flag guesser: the longest run of flags named in a game; cup toss: the most cups they sank in a row in one match
      best_streak?: number,
      // checkers: the most pieces one move of theirs took
      best_jump?: number,
      // dots & boxes: the most boxes they took in one turn
      best_chain?: number,
      // sea battle: their best hit rate in a won match of 20+ own shots (a whole percent, 0-100)
      best_accuracy?: number,
      // dominoes (All Fives only): the most one play of theirs scored
      best_score_play?: number,
      // pool: balls their shots potted that counted for them, racks their side won (from its own break with the other side
      // never shooting: break and runs), the most balls they potted in one visit, their scratches
      balls_potted?: number,
      racks_won?: number,
      break_and_runs?: number,
      best_run?: number,
      scratches?: number,
      // poker: biggest single pot won (table chips), best showdown hand category id (0 high card .. 9 royal flush),
      // showdowns won, opponents knocked out, all-ins won
      biggest_pot?: number,
      best_hand?: number,
      showdowns_won?: number,
      knockouts?: number,
      all_ins_won?: number,
      // blackjack: natural blackjacks, biggest single-hand net chip win (`biggest_win` below), split hands won, doubled hands won, 21/side bonus hits
      blackjacks?: number,
      splits_won?: number,
      doubles_won?: number,
      bonus_hits?: number,
      // spill: the most cells one of their moves took
      biggest_grab?: number,
      // dominoes: blocked hands they won (the fewest pips left)
      blocks_won?: number,
      // clear ground: race boards they cleared
      boards_cleared?: number,
      // dots & boxes: boxes they took
      boxes?: number,
      // durak: bouts they beat off as the defender
      bouts_defended?: number,
      // dominoes: hands they went out of (played their last tile)
      dominoes?: number,
      // dots & boxes: their lines that took two boxes at once
      double_boxes?: number,
      // mancala: seeds they captured; checkers: pieces they took
      captures?: number,
      // wild eights: cards their Draw twos, +4s and Last card catches made others draw
      cards_drawn_on_others?: number,
      // cup toss: cups they sank, the balls back they earned (both throws of a turn in), matches they won in overtime
      cups_hit?: number,
      balls_back?: number,
      overtime_wins?: number,
      // mancala: their extra turns (landing in their own store)
      extra_turns?: number,
      // okey: the fewest of their own turns in a hand they finished
      fastest_finish?: number,
      // flag guesser: the quickest right answer from the flag showing, in milliseconds
      fastest_ms?: number,
      // dominoes (All Fives only): every point their plays scored
      fives_points?: number,
      // drop four, mancala, spill, checkers, dots & boxes: the fewest of their own moves in a match they won (by a line, on
      // the board, on cells, the other side out of pieces or moves, on boxes)
      fastest_win?: number,
      // sea battle: the fewest of their own shots in a match won by sinking the fleet
      fewest_shots_win?: number,
      firsts?: number,
      // durak: their current run of matches without ending as the fool
      fool_free_streak?: number,
      // wild eights: hands they won (went out of first); dominoes: hands they won (out or a block); okey: hands they
      // finished; poker: hands they won
      hands_won?: number,
      // okey: the indicator's twin shown
      indicator_shows?: number,
      // checkers: men they crowned
      kings?: number,
      // wild eights: forgotten Last cards they caught
      last_card_catches?: number,
      // letter trail
      longest_word?: string,
      // drop four: discs they dropped
      moves?: number,
      named?: number,
      // clear ground: race boards they cleared without placing a mark
      no_mark_clears?: number,
      // okey: hands they finished by throwing an okey
      okey_finishes?: number,
      // letter trail: words only they found
      only_you?: number,
      // durak: matches they went out of first
      out_first?: number,
      // okey: hands they finished by seven pairs
      pairs_finishes?: number,
      // wild eights (Team play only): hands their team won with a partner out first
      partner_finishes?: number,
      // sea battle: cells they shot (a timeout's too), their shots that hit, ships they sank; pool: shots they took (not
      // timeouts)
      shots?: number,
      hits?: number,
      sunk?: number,
      // wild eights, dominoes (Team play only): matches their team won
      team_wins?: number,
      // durak: matches they ended as the fool
      times_fool?: number,
      // durak: attacks they passed on (transfer)
      transfers?: number,
      // cup toss: balls they threw (a timeout's too)
      throws?: number,
      // wild eights: wilds (the Crazy 8 and the +4) they played
      wilds_played?: number,
      // archery: arrows shot, 10s, X-rings, best single end, best match total, shoot-off wins
      arrows?: number,
      tens?: number,
      xs?: number,
      best_end?: number,
      best_match?: number,
      shootoff_wins?: number,
      // darts: darts thrown, best x01 3-dart average, checkouts, highest x01 checkout, 180 visits, legs won
      darts?: number,
      three_dart_avg?: number,
      checkouts?: number,
      highest_checkout?: number,
      ton_80s?: number,
      legs_won?: number,
      // chess: checks given, pawn promotions, castling moves, checkmates delivered (captures/fastest_win above)
      checks?: number,
      promotions?: number,
      castles?: number,
      checkmates?: number,
      // hong kong mahjong: self-draws, dealt in, highest faan, limit hands, kongs, robbed kongs, dealer repeats (hands_won above)
      self_draws?: number,
      dealt_in?: number,
      best_faan?: number,
      limit_hands?: number,
      kongs?: number,
      robbed_kongs?: number,
      dealer_repeats?: number,
      // riichi mahjong: ron wins, tsumo wins, deal-ins, riichis declared, biggest winning hand, yakuman
      ron_wins?: number,
      tsumo_wins?: number,
      deal_ins?: number,
      riichis?: number,
      biggest_win?: number,
      yakuman?: number,
      // rummage: objects found, first finds, best clear time (ms), no-hint clears
      objects_found?: number,
      first_finds?: number,
      best_scene_ms?: number,
      no_hint_scenes?: number,
      // word duel: words solved, first solves, fewest guesses, fastest solve (ms), clean rounds
      words_solved?: number,
      first_solves?: number,
      fewest_guesses?: number,
      fastest_solve_ms?: number,
      clean_rounds?: number,
      // letter heap: rounds won (a valid Out), wrong calls, fastest Out (ms from the round's start), rounds won with no
      // wrong call, rounds won with eight in it (longest_word above)
      rounds_won?: number,
      wrong_calls?: number,
      fastest_out_ms?: number,
      clean_outs?: number,
      full_room_outs?: number,
      // crossings: best single play's score, best single word's score, plays of all seven tiles, highest final score of
      // a match ended on the board, wins worth points, those with four people in the four seats (longest_word above)
      best_play?: number,
      best_word?: number,
      seven_tile_plays?: number,
      highest_game?: number,
      scored_wins?: number,
      full_room_wins?: number,
      // hangman: words solved, zero-mistake solves, bold solves (>=2 hidden unique), letters hit, best streak (also used elsewhere), stumped words
      perfect_solves?: number,
      bold_solves?: number,
      letters_hit?: number,
      words_stumped?: number,
      // tic-tac-toe: swallows, mini-boards won (moves/fastest_win above)
      swallows?: number,
      mini_boards_won?: number,
      // reversi: discs flipped, biggest single flip, corners taken, shutouts (best_margin/moves/fastest_win above)
      discs_flipped?: number,
      biggest_flip?: number,
      corners_taken?: number,
      shutouts?: number,
      // martial grid: shrine wins, master captures (captures/moves/fastest_win above)
      shrine_wins?: number,
      master_kos?: number,
      // wall maze: walls placed, jumps, walls left on win (moves/fastest_win above)
      walls_placed?: number,
      jumps?: number,
      walls_left_on_win?: number,
      // star cluster ball: 2x adjacent pots, 3x gap pots, best half (balls_potted/best_streak/best_match above)
      double_pots?: number,
      triple_pots?: number,
      best_half?: number,
      // backwater: stilts, lodges, contracts, trades, levee goods, crew wins
      stilts?: number,
      lodges?: number,
      boardwalks?: number,
      contracts?: number,
      trades_made?: number,
      dock_trades?: number,
      squall_losses?: number,
      levee_given?: number,
      breaches?: number,
      team_games?: number,
      words?: number,
      // wave one & wave two card/board/reflex games (`game_stats.STAT_MERGES`)
      votes?: number,
      round_wins?: number,
      entries?: number,
      write_ins?: number,
      blocked_wins?: number,
      count_out_wins?: number,
      games_won?: number,
      books?: number,
      big_catches?: number,
      best_books?: number,
      best_capture?: number,
      longest_chain?: number,
      holes_burnt?: number,
      hands_first?: number,
      hands_last?: number,
      revolutions?: number,
      five_card_hands?: number,
      chops?: number,
      instant_wins?: number,
      tricks_taken?: number,
      match_wins?: number,
      nils_made?: number,
      bags_taken?: number,
      moons_shot?: number,
      queens_dodged?: number,
      marches?: number,
      loners?: number,
      top_bid_made?: number,
      trix_wins?: number,
      kingdoms_won?: number,
      gins?: number,
      undercuts?: number,
      knocks?: number,
      cards_dug?: number,
      declarations?: number,
      pools_won?: number,
      drops?: number,
      clean_canastas?: number,
      mixed_canastas?: number,
      dirty_canastas?: number,
      went_out?: number,
      red_threes?: number,
      mortos?: number,
      closes?: number,
      minus_tens?: number,
      chinchons?: number,
      sweeps?: number,
      settebelli?: number,
      primiera_won?: number,
      scopa_games?: number,
      escoba_games?: number,
      hops?: number,
      finishes?: number,
      reveals?: number,
      races_won?: number,
      races_finished?: number,
      wpm_total?: number,
      best_wpm?: number,
      perfect_races?: number,
      words_typed?: number,
      pushes?: number,
      copies_lost?: number,
      pairs_made?: number,
      gee_joon?: number,
      five_aces?: number,
      best_stack?: number,
      hands_as_banker?: number,
      marks?: number,
      bandeiras?: number,
      cantes?: number,
      tutes?: number,
      trucos_won?: number,
      envidos_won?: number,
      best_envido?: number,
      bids_made?: number,
      pairs?: number,
      contracts_made?: number,
      capots?: number,
      grands_won?: number,
      swings?: number,
      sparks?: number,
      fumbles?: number,
      clean_wins?: number,
      doubts_right?: number,
      doubts_wrong?: number,
      lies_caught?: number,
      lies_missed?: number,
      biggest_pile?: number,
      landlord_wins?: number,
      farmer_wins?: number,
      bombs?: number,
      rockets?: number,
      springs?: number,
      top_multiplier?: number,
      burns?: number,
      pickups?: number,
      four_of_a_kinds?: number,
      fastest_grab_ms?: number,
      spoons_grabbed?: number,
      pucks_through?: number,
      fastest_round_ms?: number,
      piles_won?: number,
      fastest_slap_ms?: number,
      wrong_slaps?: number,
      comebacks?: number,
      best_peg?: number,
      peg_points?: number,
      skunks?: number,
      shows_won?: number,
      sideshows_won?: number,
      trails?: number,
      blind_wins?: number,
      ties_won?: number,
      naturals_won?: number,
      first_card_wins?: number,
      longest_deal?: number,
      picks_won?: number,
      wars_won?: number,
      best_cards?: number,
      first_safe?: number,
      odd_cards?: number,
    },
    ties: number,
    win_streak: number,
    wins: number,
  }

  // Pip's Pond (notsobot.api `pond_wetland.fetch_pond_card`): numbers past a double come as strings (`1.5e40`)
  export interface FetchGamePondUser {
    pond: null | {
      years: number,
      silt: string,
      life_bloom: string,
      species: number,
      sightings: number,
      // false for a pond that came in from signed-out play: it never scores
      ranked: boolean,
    },
    premium_tier?: 'max' | 'plus' | 'premium' | null,
    // their place on everyone's board this week, in their league
    week: null | {league: string, rank: null | number, silt: string, to_next: null | string},
    wetland: null | {
      theme: string,
      goal: number,
      done: number,
      reached: boolean,
      players: number,
      you: null | {years: number},
    },
  }

  export interface FetchGamePointsUser {
    achievements?: Array<{id: string, tier: number, source?: string, unlocked_at?: null | string}>,
    cosmetics?: Array<string>,
    featured_game?: GamePointsGames | string | null,
    games: Partial<Record<GamePointsGames, number>>,
    loadout?: {
      card_back?: null | string,
      table_theme?: null | string,
      seat_ink?: null | string,
      player_icon?: null | string,
      title?: null | string,
      showcase_pins?: Array<string>,
      game_overrides?: Record<string, Record<string, null | string>>,
    },
    premium_tier?: 'max' | 'plus' | 'premium' | null,
    rank: {global: null | number, guild: null | number},
    // every game is present, zeros without a recorded game
    stats: Record<GamePointsGames, GameStatsEntry>,
    tickets?: {
      balance: number,
      daily_win_claimed: boolean,
      lifetime_earned: number,
      lifetime_spent: number,
      premium_mult: number,
      premium_tier?: 'max' | 'plus' | 'premium' | null,
      solo_cap: number,
      solo_today: number,
      weekly_stipend: number,
    },
    total: number,
    user_id: string,
    vault_cosmetics?: Array<string>,
    week: number,
  }

  export interface SrdDiceRollResult {
    expression: string,
    mode: 'normal' | 'adv' | 'dis',
    crit: boolean,
    total: number,
    is_nat20: boolean,
    is_nat1: boolean,
    breakdown: Array<{
      kind: 'dice' | 'const',
      notation?: string,
      sides?: number,
      kept?: Array<number>,
      dropped?: Array<number>,
      rerolled?: Array<number>,
      subtotal?: number,
      value?: number,
      tag: null | string,
    }>,
    by_damage_type: Record<string, number>,
    summary_text: string,
    label?: string,
  }

  export interface BotCharacterRecord {
    id: string,
    name: string,
    level: number,
    class_id: string,
    ancestry_id: string,
    dice_theme: string,
    is_public: boolean,
    derived: {
      level: number,
      proficiency_bonus: number,
      armor_class: number,
      ac_source: string,
      hp_max: number,
      hp_current: number,
      temp_hp: number,
      speed_label: string,
      initiative_bonus: number,
      passive_perception: number,
      passive_insight: number,
      passive_investigation: number,
      active_weapons: Array<{
        id: string,
        name: string,
        attack_bonus: number,
        damage_expr: string,
        damage_type: string,
        range: string,
      }>,
    },
  }

  export interface FetchBotUserCharacters {
    items: Array<BotCharacterRecord>,
  }

  export interface PostBotCharacterRoll {
    character: BotCharacterRecord,
    result: {
      label: string,
      kind: string,
      roll?: SrdDiceRollResult,
      attack?: SrdDiceRollResult,
      damage?: SrdDiceRollResult,
      heal?: SrdDiceRollResult,
      crit?: boolean,
      ammo_remaining?: null | number,
      save_dc?: null | number,
      save_ability?: null | string,
    },
  }

  export interface FetchGuildMusicStats {
    artists: Array<GuildMusicStatsCounts & {name: string}>,
    period: MusicStatsPeriods,
    sort: MusicStatsSorts,
    totals: GuildMusicStatsCounts & {
      // the oldest play in the period (unix milliseconds), null with none
      first_played: null | number,
      tracks: number,
      users: number,
    },
    tracks: Array<GuildMusicStatsTrack>,
    // who queued them
    users: Array<GuildMusicStatsCounts & {discord_id?: null | string, user_id: string}>,
  }

  export type EditGuildMusic = FetchGuildMusic;

  export type PutGuildMusicQueue = GuildMusicQueueItem;

  export interface PutGuildMusicQueueBatch {
    batch_id: string,
    items: Array<GuildMusicQueueItem>,
    // `server` when the queue being full left some of `skipped` out
    limit: 'server' | null,
    // left out by the server's queue rules (too long, already queued)
    ruled_out: number,
    skipped: number,
  }
  export type EditGuildMusicQueueItem = GuildMusicQueueItem;

  // the item playing now, `ready: false` while a link's still converting (it stays queued)
  export interface PostGuildMusicNext {
    error: null | {code: number, message: string},
    item: GuildMusicQueueItem | null,
    ready: boolean,
  }
  export type DeleteGuildMusicQueueItem = null;
  export type DeleteGuildMusic = null;

  export interface DeleteGuildMusicQueue {
    deleted: number,
  }

  export interface TabletopBoardPad {
    category: string,
    emoji: null | string,
    id: string,
    name: string,
    source: 'starter' | 'community' | 'guild' | 'discord_soundboard',
  }

  export interface TabletopBoardScene {
    emoji: null | string,
    id: string,
    name: string,
    pinned_sfx: Array<{id: string, source: string}>,
    source: 'starter' | 'community' | 'guild',
  }

  export interface FetchGuildTabletopBoard {
    active_scene_id: null | string,
    channel_id: null | string,
    community_id: string,
    discord_soundboard_guild: Array<TabletopBoardPad>,
    guild_sfx: Array<TabletopBoardPad>,
    locked: boolean,
    mode: 'music' | 'tabletop',
    music: null | {
      adaptive?: boolean,
      id: string,
      intensity?: number,
      paused: boolean,
      shuffle: boolean,
      source: string,
      title: string,
      track_count: number,
      track_index: number,
      walzer_track?: string,
    },
    scenes: Array<TabletopBoardScene>,
    sfx_locked: boolean,
    starter_sfx: Array<TabletopBoardPad>,
  }

  export interface PostGuildTabletopSfx {
    asset_id?: string,
    emoji?: null | string,
    name?: string,
    ok: boolean,
    stopped?: boolean,
    trigger_id?: string,
  }

  export interface PostGuildTabletopMusicNext {
    title: string,
    track_count: number,
    track_index: number,
  }

  export interface PostGuildTabletopMusicIntensity {
    intensity: number,
    title: string,
    walzer_track: string,
  }

  export interface FetchGuildTimedBans {
    count: number,
    timed_bans: Array<TimedBan>,
  }

  export interface FetchTimedBans {
    count: number,
    timed_bans: Array<TimedBan>,
  }

  export interface FetchGuildDecoy {
    decoy: GuildDecoy | null,
  }

  export interface PutGuildDecoy {
    decoy: GuildDecoy,
  }

  export type EditGuildDecoy = PutGuildDecoy;

  // `adopted` false: they weren't the one waited on anymore (a second post, or the bot's notice put back meanwhile)
  export interface AdoptGuildDecoyNotice {
    adopted: boolean,
    decoy: GuildDecoy,
    // the notice it replaced, to delete (read under the api's lock, the cached copy can be a step behind)
    previous_message_id: null | string,
  }

  export interface DeleteGuildDecoy {
    removed: boolean,
  }

  export interface FetchDecoys {
    decoys: Array<GuildDecoy>,
  }

  export interface DeleteSelectedMedia {
    removed: boolean,
  }

  export interface FetchSelectedMedia {
    selections: Array<SelectedMedia>,
  }

  export type PutSelectedMedia = SelectedMedia;

  // Select Message: a user's message picked with the message context menu, used by their commands until `expires_at`
  // (unix ms, fixed from selecting). `url` is the message's first url of any kind (a post link, for download/embed),
  // `text` is extracted text, and `message` is a Discord-shaped snapshot for quote/fake-post commands
  export interface SelectedMedia {
    channel_id: string,
    created_at: number,
    expires_at: number,
    guild_id: null | string,
    items: Array<SelectedMediaItem>,
    message?: null | Record<string, any>,
    message_id: string,
    text?: null | string,
    url: null | string,
    user_id: string,
  }

  // `kinds`: what it can be used as, a link whose type isn't known until it's fetched (a post) is all of them
  export interface SelectedMediaItem {
    kinds: Array<SelectedMediaKind>,
    url: string,
  }

  export type SelectedMediaKind = 'audio' | 'image' | 'video';

  // a server's decoy channel, `notice_user_id` null: the notice is the bot's own (`notice_content`, null: the default)
  export interface GuildDecoy {
    added: string,
    bait_enabled: boolean,
    // seconds between bait messages on average
    bait_interval: number,
    channel_id: string,
    // seconds of messages the softban deletes, null: the server's ban clean
    clean_seconds: number | null,
    guild_id: string,
    name_generated: boolean,
    notice_content: string | null,
    notice_message_id: string | null,
    // whose next message in the channel becomes the notice
    notice_pending_user_id: string | null,
    notice_user_id: string | null,
    triggered_count: number,
    triggered_last: string | null,
    user_id: string | null,
    webhook_id: string | null,
    webhook_token?: string | null,
  }

  export interface TimedBan {
    guild_id: string,
    id: string,
    // the scheduler unbanned them (its delete hasn't gone through): only deleted, never unbanned again. Missing on an old api
    lifted_at?: null | string,
    moderator_id: string,
    timestamp_end: string,
    user_id: string,
  }

  export interface GuildWarning {
    created: string,
    guild_id: string,
    id: string,
    moderator_id: string,
    reason: string | null,
    user_id: string,
    // how many warnings it counts as, an auto-warn rule can cost more than one
    weight: number,
  }

  // a member's warnings that haven't expired (`total`), and the ones within the server's window (`active`)
  export interface GuildWarningCounts {
    active: number,
    total: number,
  }

  // a step of a server's warning ladder, once a warning brings a member's active warnings to exactly `threshold`
  export interface GuildWarningAction {
    action: 'ban' | 'kick' | 'mute',
    // seconds of their messages to delete (kick/ban), 0: none
    clean: number,
    // seconds, how long a mute is or until a ban is lifted (null: permanent), always null for kicks
    duration: number | null,
    threshold: number,
  }

  // an auto-warn rule, the bot warns members itself when they set it off in `channel_id` (null: anywhere, a channel
  // covers its threads and a category its channels)
  export interface GuildWarningAuto {
    // automod: the discord AutoMod rule, null for any of them (and for the other triggers)
    automod_rule_id?: string | null,
    channel_id: string | null,
    // blocked_command: delete the blocked command's message, missing or null: yes (null for the other triggers)
    delete_message?: boolean | null,
    // who this rule skips, on top of the server's
    exempt?: GuildWarningAutoExempt | null,
    // mentions: the most users and roles one message can mention, null for the others
    limit: number | null,
    trigger: GuildWarningAutoTriggers,
    // how many warnings it counts as
    warnings: number,
  }

  // who auto-warn skips: a member with any of the roles, or any of the permissions (a bitfield as a string)
  export interface GuildWarningAutoExempt {
    permissions: string,
    role_ids: Array<string>,
  }

  export interface PutGuildWarnings {
    // the ladder steps the new warnings reached, by user id (only the ones that reached one)
    actions: Record<string, GuildWarningAction>,
    // by user id, counting the new ones
    counts: Record<string, GuildWarningCounts>,
    warnings: Array<GuildWarning>,
    window: number,
  }

  // `count`/`active` are for every warning that matched, not only this page
  export interface FetchGuildWarnings {
    active: number,
    count: number,
    warnings: Array<GuildWarning>,
    window: number,
  }

  export type DeleteGuildWarning = GuildWarning;

  export interface DeleteGuildWarnings {
    // how many each user had, by user id
    deleted: Record<string, number>,
  }

  // a member's report to their server's moderators
  export interface GuildReport {
    // message reports only
    channel_id: string | null,
    created: string,
    guild_id: string,
    // who last resolved or dismissed it, cleared when it's reopened
    handled_at: string | null,
    handled_by: string | null,
    id: string,
    message_content: string | null,
    // the text was cleared 30 days after the report (not a message that never had any)
    message_content_deleted: boolean,
    // when the text gets cleared, while there's still text
    message_content_expires_at: string | null,
    message_id: string | null,
    // an image of the reported message is kept (drawn like `quote`), cleared with the text
    message_quote: boolean,
    reason: string,
    status: ReportStatuses,
    // the reported member, a message report's is the message's author
    target_id: string,
    type: GuildReportTypes,
    // the reporter
    user_id: string,
    // the reporter turned off the bot's DMs about it
    reporter_muted?: boolean,
    // replies between the reporter and the moderators (not status changes), and who sent the last one
    last_reply?: {author: 'moderator' | 'reporter', created: string} | null,
    replies?: number,
    // bumped by every write to it (not by reply counts), a snapshot older than one already drawn is dropped. Missing on an
    // old api
    version?: number,
  }

  // false when the image wasn't kept (the report already has one, or it's too old). a message report's quote also comes
  // back as `image` (a base64 png) with the report as it is now, for its logger messages
  export interface PutGuildReportQuote {
    image?: null | string,
    log_messages?: Array<GuildReportLogMessage>,
    report?: GuildReport,
    stored: boolean,
  }

  // `PATCH /guilds/<guild_id>/reports/<report_id>`, `changed` is false when it already had that status
  export interface EditGuildReport extends GuildReport {
    changed: boolean,
  }

  // a reply on a member's report, or a status change (`status` set, no `content`). `author_id` is left out of the
  // reporter's side
  export interface GuildReportMessage {
    author: 'moderator' | 'reporter',
    author_id?: string,
    content: null | string,
    created: string,
    id: string,
    status: null | ReportStatuses,
  }

  // one of the bot's messages for a report in a reports logger
  export interface GuildReportLogMessage {
    channel_id: string,
    message_id: string,
    webhook_id: string,
  }

  // `count` is every report with that status, not only this page
  export interface FetchGuildReports {
    count: number,
    reports: Array<GuildReport>,
  }

  export type FetchReminderPositional = Reminder;

  // every call that changes a memory returns the list the request's server sees afterwards
  export interface FetchUserLLMMemories {
    count: number,
    memories: Array<LLMMemory>,
  }

  export interface CreateUserLLMMemory extends FetchUserLLMMemories {
    // false when the same memory was already there
    created: boolean,
  }

  export type EditUserLLMMemory = FetchUserLLMMemories;
  export type DeleteUserLLMMemory = FetchUserLLMMemories;

  // every call that changes the server's NotSoAI knowledge returns all of it afterwards, in prompt order
  export interface GuildLLMKnowledgeList {
    items: Array<GuildLLMKnowledge>,
    limits: {amount: number, total_length: number},
  }

  export interface CreateGuildLLMKnowledge extends GuildLLMKnowledgeList {
    // false when the same fact was already there
    created: boolean,
  }

  export type EditGuildLLMKnowledge = GuildLLMKnowledgeList;
  export type DeleteGuildLLMKnowledge = GuildLLMKnowledgeList;

  export interface PremiumServer {
    community?: null | {
      discord_guild_id: null | string,
      icon: null | string,
      icon_url: null | string,
      id: string,
      name: string,
    },
    community_id: string,
    created: string,
    discord_guild_id?: null | string,
    guild?: null | {
      icon: null | string,
      id: string,
      name: null | string,
    },
    // when it can be taken off, servers are locked for a while after getting someone's premium
    removable_at: string,
    // how many of the user's slots are on it, max subscribers can stack them to raise its NotSoAI limit
    slots: number,
    user_id: string,
  }

  // every call that changes a premium server returns the user's list afterwards
  export interface FetchUserPremiumServers {
    // the servers only get anything while the user has premium plus
    active: boolean,
    items: Array<PremiumServer>,
    // slots, not servers. null for owners, they can give as many as they want
    limit: null | number,
    // slots in use, stacked ones included
    used: number,
  }

  export interface PutUserPremiumServer extends FetchUserPremiumServers {
    // false when the server already had it and another slot wouldn't give it more (no max to stack)
    created: boolean,
  }

  export type DeleteUserPremiumServer = FetchUserPremiumServers;

  // a warning from NotSoBot staff (`owner warn user`)
  export interface UserWarning {
    acknowledged: null | string,
    block: boolean,
    created: string,
    dm_sent: boolean,
    id: string,
    moderator_id: string,
    reason: null | string,
    user_id: string,
  }

  export interface CreateUserWarning {
    // every warning they have from staff, this one included
    count: number,
    warning: UserWarning,
  }

  export interface AcknowledgeUserWarnings {
    acknowledged: number,
  }

  // what the caller can pick from where they are: their own saved fonts and the server's (null outside a guild)
  export interface FetchSavedFonts {
    guild: null | SavedFonts,
    user: null | SavedFonts,
  }

  // the scope that changed, after the change
  export interface EditSavedFonts extends SavedFonts {
    font: SavedFont,
    old_name?: string,
  }
  export type CreateSavedFont = EditSavedFonts;
  export type DeleteSavedFont = EditSavedFonts;
  export type EditSavedFont = EditSavedFonts;

  // a pool of credits, `weekly` is 0 when it only has bought ones (refills). `rollover_left` is a max user's banked
  // leftover weeks (spent after the week's, before bought ones), up to `rollover_max`, 0 for everyone else. Both missing
  // from an api before rollover
  export interface CreditBalance {
    refill_left: number,
    resets_at: string,
    rollover_left?: number,
    rollover_max?: number,
    weekly: number,
    weekly_left: number,
  }

  export interface FetchPremiumCredits {
    // null in dms. the server's NotSoAI week and the credits members gave it
    server: CreditBalance | null,
    // the server's own cloned voices' week (they spend it before what members gave), null in dms. missing from an api
    // before voices got their own week
    server_voices?: CreditBalance | null,
    // null for owners, they don't use any
    user: CreditBalance | null,
  }

  export interface LimitCount {
    count: number,
    limit: number,
  }

  // what the caller gets where it's used (the api's `limits_summary`), `source` is whose premium applies
  export interface FetchPremiumLimits {
    code_seconds: number,
    download_quality: string,
    file_days: number,
    // null is their Discord upload limit, up to `file_size_discord_max`
    file_size: null | number,
    file_size_discord_max: number,
    // `available` is whether they can save any (premium for their own, a premium slot for a server's)
    fonts: (LimitCount & {available: boolean}) | null,
    frames: number,
    media_seconds: number,
    server_fonts: (LimitCount & {available: boolean}) | null,
    server_tier: null | string,
    server_voices: LimitCount | null,
    source: 'server' | 'user' | null,
    still_size: number,
    tag_seconds: number,
    // `premium`, `premium_plus` or `premium_max`, null without any
    tier: null | string,
    voices: LimitCount | null,
  }

  export interface PostPremiumCreditsGive {
    amount: number,
    // the giver's bought credits left
    refill_left: number,
    // everything given to the server so far that's still left
    server_refill: number,
  }

  export interface FetchDiscordPremium {
    communities: Array<{
      user_ids: Array<string>,
      community_id: string,
      discord_guild_id: string,
      discord_user_ids: Array<string>,
    }>,
    discord_user_ids: Array<string>,
  }

  export interface FetchReports {
    count: number,
    // the api leaves out the staff-only `notes` and `reviewed_by`
    reports: Array<Omit<Report, 'notes' | 'reviewed_by'>>,
  }

  export interface FetchTags {
    count: number,
    tags: Array<Tag>,
  }

  export interface PostTagsImport {
    conflicts: Array<{can_overwrite: boolean, name: string}>,
    imported: number,
    overwritten: number,
    skipped: {invalid: number, limit: number, missing_reference: number, not_yours: number},
    total: number,
  }

  // `export` is the file's contents, signed by the api (`signature`) so imports can tell it wasn't edited
  export interface FetchTagsExport {
    count: number,
    export: Record<string, any>,
    filename: string,
  }

  export interface FetchTagsDirectory {
    count: number,
    items: Array<TagDirectory>,
  }

  export type FetchTagId = Tag;
  export type FetchTagSearch = Tag;
  export type FetchTagSearchRandom = Tag;

  export type FetchTagBlobs = Record<TagBlobStorageTypes, string>;

  export type FetchTagStorage = FileResponse;

  export interface FetchTagVariable {
    name: string,
    storage_id: string,
    storage_type: number,
    value: string,
  }

  export type FetchTagVariables = Record<TagVariableStorageTypes, Record<string, string>>;

  export type FetchUser = User;
  export type FetchUserSettings = UserSettings;

  export interface FetchUserTags {
    count: number,
    tags: Array<Tag>,
  }

  export interface FetchUserTagsCommands {
    count: number,
    tags: Array<Tag>,
  }

  export interface FetchUserVoices {
    count: number,
    // how many they (or a server) can have, missing from an api before it was sent for a user's
    limit?: number,
    voices: Array<Voice>,
  }

  // the voices of the server it's used in, anyone there can use them
  export interface FetchServerVoices extends FetchUserVoices {
    limit: number,
  }

  export type DeleteUserLLMMemories = {
    count: number,
  };

  export type PutGuildRules = Array<GuildRule>;
  export type PutTag = Tag;
  export type PutTagsDirectoryTag = TagDirectory;
  export type PutTagBlobs = FetchTagBlobs;
  export type PutTagVariable = FetchTagVariable;
  export type PutTagVariables = FetchTagVariables;
  export type PutUser = User;

  export interface PutPlatformUserResponse extends User {
    settings: UserSettings,
    warnings_pending: Array<UserWarningPending>,
  }

  export interface CommandUsage {
    channel_id: string,
    command_id: string,
    command_type: number,
    community_id?: null | string,
    discord_id?: null | string,
    timestamp: number,
    user_id: string,
  }

  export interface FunAsciiArtFromImage {
    text: string,
  }

  // a heads up once a credit pool's used most of its week (`weekly_used`) or started on bought credits (`weekly_out`)
  export interface CreditsAlert {
    kind: 'weekly_out' | 'weekly_used',
    refill_left: null | number,
    resets_at: string,
    scope: 'server' | 'user',
    // a Max user's bank (`CreditBalance`), missing from an api before rollover
    rollover_left?: number,
    rollover_max?: number,
    // a server's cloned voices' week rather than its NotSoAI one
    voices?: boolean,
    weekly: number,
    weekly_left: number,
  }

  export interface GenerateTag {
    // problems the static check still found in `text` (after the repair attempt, if there was one)
    check_errors?: Array<string>,
    credits_alert?: CreditsAlert,
    external_id: string,
    id?: string,
    // the ids of the server knowledge entries the prompt listed, in its order (position 1 is the first), in a server
    // only. an older api leaves it out
    knowledge_ids?: Array<string>,
    // the ids of the memories the prompt listed, in its order (position 1 is the first), only when it had them. an
    // older api leaves it out
    memory_ids?: Array<string>,
    model: string,
    // `answer`, `tagscript`, `mixed` or `legacy` (the model ignored the block format)
    output_kind?: string,
    prompt_complexity_level: number,
    // problems the first reply had, which triggered the repair attempt
    repair_errors?: Array<string>,
    repaired?: boolean,
    // the tagscript to run, plain answers are already escaped so they show as is
    text: string,
    // the plain text when the reply is only an answer, for showing it without running it
    text_answer?: null | string,
    text_full: string,
    usage: {
      input_tokens: number,
      input_tokens_cached: number,
      input_tokens_cached_created: number,
      output_tokens: number,
      output_tokens_reasoning: number,
    },
    // what its `<voice>` block said out loud, a voice request's (`generateTagVoice`)
    voice?: null | string,
  }

  // a voice request's spoken sentence (`generateTagVoice`), `audio` its speech in their Default TTS Voice (a base64 48khz
  // ogg opus file), null when it couldn't be made
  export interface GenerateTagVoiceLine {
    audio: null | string,
    text: string,
  }

  export interface GoogleContentVisionLabels {
    label_annotations: Array<{
      description: string,
      mid: string,
      score: number,
      topicality: number,
    }>,
  }

  export interface GoogleContentVisionOCR {
    annotation: null | {description: string, locale: GoogleLocales},
  }

  export interface GoogleContentVisionSafeSearch {
    safe_search_annotation: {
      adult: string,
      spoof: string,
      medical: string,
      violence: string,
      racy: string,
    },
  }

  export interface GoogleContentVisionWebDetection {
    bestGuessLabels: Array<{label: string}>,
    fullMatchingImages?: Array<{url: string}>,
    pagesWithMatchingImages?: Array<{
      pageTitle: string,
      partialMatchingImages: Array<{url: string}>,
      url: string,
    }>,
    partialMatchingImages?: Array<{url: string}>,
    visuallySimilarImages?: Array<{url: string}>,
    webEntities: Array<{
      description: string,
      entityId: string,
      score: number,
    }>,
  }

  export interface GoogleTranslate {
    from_language: GoogleLocales,
    from_text: string,
    translated_language: GoogleLocales,
    translated_text: string,
    untranslated: boolean,
  }

  export interface DiscordGuildSettings {
    community_id: string,
    disabled_logger_events: number,
    guild_id: string,
    icon: string | null,
    icon_url: string | null,
    kind: 'context' | 'guild',
    loggers: Array<GuildLogger>,
    music: {
      crossfade: number,
      dj_only: boolean,
      dj_role_id: string | null,
      effects: Array<string>,
      fair_queue: boolean,
      loop: number,
      max_duration: number | null,
      no_duplicates: boolean,
      pause_alone: boolean,
      pause_timeout: number,
      stay: boolean,
      tempo: number,
      volume: number,
      vote_pause: boolean,
      vote_resume: boolean,
      vote_skip: boolean,
    },
    name: string,
    prefixes: Array<GuildPrefix>,
    rules: Array<GuildRule>,
    settings: {
      ban_clean: number,
      moderation_dm_disabled: number,
      music_dj_role_id: string | null,
      prefix_command_permissions: number,
      rules_admin_bypass: boolean,
      warnings_actions: Array<GuildWarningAction>,
      warnings_auto: Array<GuildWarningAuto>,
      warnings_auto_exempt: GuildWarningAutoExempt | null,
      warnings_expire: number | null,
      warnings_window: number,
    },
  }

  export interface CommunitySettings {
    blocked: boolean,
    blocked_reason: string | null,
    blocked_until: string | null,
    created_at: string,
    custom_name: string | null,
    discord: DiscordGuildSettings | null,
    discord_guild_id: string | null,
    features: Array<string>,
    icon: string | null,
    icon_url: string | null,
    id: string,
    locale: string | null,
    name: string,
    primary_platform: string,
    settings: {
      auto_embed: Array<string>,
      auto_embed_gallery: number | null,
      auto_embed_members: boolean,
      auto_embed_screenshot: boolean,
      auto_embed_text: boolean,
      media_font: string | null,
      ml_diffusion_model: string | null,
      ml_llm_model: string | null,
      ml_llm_personality: string | null,
      post_gallery: number | null,
      response_display: number | null,
      search_provider_images: number | null,
      search_provider_web: number | null,
    },
    telegram?: Record<string, any> | null,
    timezone: string | null,
  }

  export type GuildSettings = CommunitySettings;

  // matches GuildRule.to_dict() on the api
  export interface GuildRule {
    action: string,
    added: string,
    admin_bypass: boolean | null,
    category: string | null,
    command: string | null,
    id: string,
    target_id: string,
    target_type: string,
    user_id: string | null,
    value: {allow: boolean, message: string | null},
  }

  // matches GuildLogger.to_dict() on the api
  export interface GuildLogger {
    added: string,
    channel_id: string,
    disabled_events: number,
    guild_id: string,
    ignored_ids: Array<string>,
    type: number,
    user_id: string | null,
    webhook_id?: string,
    webhook_token?: string,
  }

  export interface GuildPrefix {
    added: string,
    guild_id: string,
    prefix: string,
    user_id: string,
  }

  export interface RemoveGuildFeature {
    community_id: string,
    discord_guild_id: string | null,
    features: Array<string>,
    id: string,
  }

  export interface MediaAIVToolsAnalyze {
    image?: {mimetype: string, value: string},
    interrogation: string,
    labels: Array<{
      name: string,
      score: number,
      topicality: number,
    }>,
    ocr: string,
    songs: Array<{
      album: string,
      artists: Array<string>,
      duration: number,
      match: number,
      timestamp: number,
      title: string,
    }>,
    transcription: Array<{
      l: string,
      t: [number, number],
      txt: string,
    }>,
  }

  export interface MediaAIVToolsExif {
    channels: {
      audio: Array<{
        bit_rate: number,
        channels: number,
        codec: string,
        codec_description: string,
        codec_tag: string,
        duration: number,
        frames: number,
        sample_rate: number,
      }>,
      image: Array<{
        bands: number,
        delay: Array<number>,
        format: string,
        frames: number,
        height: number,
        interpretation: string,
        loop: boolean,
        mimetype: string,
        size: number,
        width: number,
        _data: {
          bands: number,
          coding: string,
          filename: string,
          format: string,
          'gif-comment'?: string,
          interpretation: string,
          height: number,
          'vips-loader': string,
          width: number,
          xoffset: number,
          xres: number,
          yoffset: number,
          yres: number,
          [key: string]: any,
        },
      }>,
      video: Array<{
        bit_rate: number,
        codec: string,
        codec_description: string,
        codec_tag: string,
        duration: number,
        frames: number,
        frames_per_second: number,
        height: number,
        pixel_format: string,
        rotate: number,
        width: number,
      }>,
    },
    exif: Array<{
      bytes: number,
      description: null | string,
      components: number,
      name: string,
      raw: string,
      type: string,
      value: string,
    }>,
    metadata: {
      duration: number,
      frames: number,
      height: number,
      mimetype: string,
      size: number,
      width: number,
    },
    url: null | string,
    _raw?: any,
  }

  // the api's VivaVideo template library, what `xyt`'s template id/name can be
  export interface MediaIVManipulationXytTemplate {
    // `0x060000000000000A`
    id: string,
    kind: string,
    music: boolean,
    title: string,
    // its names in other languages
    titles: Array<string>,
  }

  export interface MediaICreateBsodStopCode {
    hex: string,
    label: string,
    // 9x: the exception number, like `0E` (label `0E Page Fault`)
    name: string,
  }

  export interface MediaICreateBsodStopCodes {
    codes: Array<MediaICreateBsodStopCode>,
    system: string,
  }

  export interface MediaIVManipulationXytTemplates {
    count: number,
    templates: Array<MediaIVManipulationXytTemplate>,
  }


  export interface ModerationSafetyScanResult {
    identification: {
      // nudenet boxes per frame, null where it didn't run
      detections_frames?: Array<null | Array<{box: [number, number, number, number], class: string, score: number}>>,
      flagged: Array<string>,
      child_safety: boolean,
      needs_human_review: boolean,
      flagged_frames: Array<number>,
      frames: number,
      scores: Record<string, number>,
    },
    unsafe: boolean,
    zip?: null | {mimetype: string, value: string},
  }

  export interface ModerationSafetyScan {
    media: null | ModerationSafetyScanResult,
    text: null | ModerationSafetyScanResult,
  }

  export interface ModerationTextScan {
    flagged: Array<string>,
    flagged_for_review: Array<string>,
    needs_human_review: boolean,
    scores: Record<string, number>,
    unsafe: boolean,
  }


  export interface Search4ChanMedia {
    deleted: boolean,
    extension: string,
    height: number,
    md5: string,
    mobile_optimized: boolean,
    name: string,
    size: number,
    spoiler: boolean,
    spoiler_id: null | number,
    tag: null | string,
    thumbnail: string,
    url: string,
    width: number,
  }

  export interface Search4ChanThread {
    closed: boolean,
    comment: string,
    created_at: number,
    created_at_text: string,
    edited_at: null | number,
    id: number,
    images: number,
    limited: {
      bump: boolean,
      images: boolean,
    },
    media: Search4ChanMedia | null,
    omitted: {
      images: number,
      posts: number,
    },
    posts: Array<{
      comment: string,
      created_at: number,
      created_at_text: string,
      id: number,
      media: Search4ChanMedia,
      reply_id: null | number,
      url: string,
      user: Search4ChanUser,
    }>,
    replies: number,
    sticky: boolean,
    sticky_cap: number | null,
    tail_size: number | null,
    title: string,
    unique_ips: number | null,
    url: string,
    url_semantic: string | null,
    user: Search4ChanUser,
  }

  export interface Search4ChanUser {
    badge: null | string,
    country: null | {code: string, name: string},
    id: null | string,
    name: string,
    since4pass: null | number,
    trip: null | string,
  }

  export interface Search4Chan {
    board: string,
    nsfw: boolean,
    threads: Array<Search4ChanThread>,
    url: string,
  }

  export interface SearchDuckDuckGoImages {
    amount: number,
    results: Array<{
      created: null | string,
      header: string,
      footer: string,
      id: string,
      image: {
        extension: null | string,
        height: number,
        token: string,
        trusted: boolean,
        url: string,
        width: number,
      },
      proxy_url: string,
      thumbnail: {
        height: number,
        token: string,
        trusted: boolean,
        url: string,
        width: number,
      },
      url: string,
    }>,
  }

  export interface SearchGoogle {
    cards: Array<SearchGoogleCard>,
    results: Array<SearchGoogleResult>,
    suggestion: null | {text: string, url: string},
    total_result_count: number,
  }

  export interface SearchGoogleReverseImages {
    related_search: {
      results: Array<SearchGoogleResult>,
      text: string,
      url: null | string,
    },
    similar_images: {
      results: Array<{search_url: null | string, url: string}>,
      url: null | string,
    },
    // google lens' visual matches, `thumbnail` is the matched image and `footer` the site's name
    similar_results: Array<SearchGoogleResult>,
    thumbnail: null | string,
    total_result_count: number,
    // a lens search anyone can open, only when the image came in as a link
    url: null | string,
  }

  export interface SearchGoogleImages {
    results: Array<SearchGoogleImage>,
  }

  export interface SearchGoogleCard {
    description: null | string,
    fields: Array<{name: string, value: string}>,
    footer: null | string,
    header: null | string,
    image: null | string,
    sections: Array<{
      description: string,
      fields: Array<{name: string, title?: string, value: null | string, values?: Array<string>}>,
      title: string,
    }>,
    thumbnail: null | string,
    title: string,
    type: GoogleCardTypes,
    url: null | string,
  }

  export interface SearchGoogleImage {
    color: number,
    created: null | string,
    description: string,
    header: string,
    footer: string,
    id: string,
    image: {
      extension: null | string,
      height: number,
      proxy_url: string,
      trusted: boolean,
      url: string,
      width: number,
    },
    metadata: {
      license: null | {
        about: string,
        licensable: boolean,
        text: string,
        url: string,
      },
      product: null | {
        brand: null | string,
        currency: null | string,
        description: string,
        in_stock: null | boolean,
        price: null | number,
        stars: null | number,
        stars_amount: null | number,
        title: string,
      },
      recipe: null | {
        description: string,
        duration: null | string,
        duration_milliseconds: null | number,
        ingredients: null | Array<string>,
        servings: null | string,
        stars: null | number,
        stars_amount: null | number,
        title: string,
      },
      video: null | {
        channel: null | string,
        comments: null | number,
        description: string,
        duration: null | string,
        duration_seconds: null | number,
        likes: null | number,
        title: string,
        type: GoogleImageVideoTypes,
        uploaded_at: null | number,
        views: null | number,
      },
    },
    thumbnail: {
      height: number,
      proxy_url: string,
      trusted: boolean,
      url: string,
      width: number,
    },
    url: string,
  }

  export interface SearchGoogleResult {
    description: string,
    cite: string,
    fields: Array<{name: string, url: string, value: string}>,
    footer: string,
    suggestions: Array<{text: string, url: string}>,
    thumbnail: {
      description: string,
      height: number,
      proxy_url: string | null,
      reference_url: string | null,
      url: string | null,
      width: number,
    } | null,
    title: string,
    url: string,
    urls: Array<{text: string, url: string}>,
  }

  export interface SearchImgurResult {
    dislikes: number,
    id: string,
    likes: number,
    points: number,
    thumbnail: string | null,
    title: string,
    type: string,
    url: string | null,
    views: number,
  }

  export interface SearchImgur {
    amount: number,
    results: Array<SearchImgurResult>,
  }

  export type SearchRule34 = Array<SearchRule34Result>;
  export interface SearchRule34Result {
    created_at: string,
    creator_id: string,
    file_url: string,
    has_comments: boolean,
    has_notes: boolean,
    id: string,
    is_video: boolean,
    rating: string,
    score: number,
    source: string | null,
    status: string,
    tags: Array<string>,
    thumbnail_url: string,
    url: string,
  }

  export type SearchRule34Paheal = Array<SearchRule34PahealResult>;
  export interface SearchRule34PahealResult {
    author: {
      id: string,
      url: string,
    } | null,
    created_at: string,
    file_name: string,
    file_url: string,
    id: string,
    is_video: boolean,
    rating: string,
    score: number,
    source: string | null,
    tags: Array<string>,
    thumbnail_url: string,
    url: string,
  }


  export interface SearchReddit {
    results: Array<SearchRedditResult>,
  }

  // read from reddit's search page since 2026-11 (its json is refused), so only what the page shows: the keys are the
  // json's, the optional ones are there when the page had them. no post text, upvote ratio or downvotes anymore
  export interface SearchRedditResult {
    author?: string,
    created?: number,
    created_utc?: number,
    id: string,
    is_video: boolean,
    name: string,
    num_comments?: number,
    over_18?: boolean,
    permalink: string,
    post_hint?: string,
    preview?: {
      images: Array<{
        source: {
          url: string,
        },
      }>,
    },
    score?: number,
    selftext: string,
    subreddit: string,
    subreddit_name_prefixed: string,
    title: string,
    ups?: number,
    url: string,
  }


  export interface SearchSteam {
    count: number,
    results: Array<SearchSteamResult>,
  }

  export interface SearchSteamResult {
    avatar_url: string,
    country: string | null,
    country_flag_url: string | null,
    custom_url: string | null,
    in_common: Array<string>,
    past_names: Array<string>,
    real_name: string | null,
    steam_id: string | null,
    steam_id_64: string | null,
    url: string,
    username: string,
  }

  export interface SearchSteamEmoji {
    description: string,
    image: {
      data: string,
      details: {
        extension: string,
        filename: string,
        height: number,
        mimetype: string,
        width: number,
      },
      url: string,
    },
    name: string,
  }

  export interface SearchSteamEmojis {
    count: number,
    results: Array<{
      app: {
        id: number,
        icon: string,
        name: string,
      },
      icon: string,
      icon_hash: string,
      id: string,
      name: string,
      metadata: {
        background_color: string,
        class_id: string,
        commodity: boolean,
        instance_id: string,
        name_color: string,
        tradable: boolean,
        type: string,
      },
      sale_price_text: string,
      sell_listings: string,
      sell_price: string,
      sell_price_text: string,
      url: string,
    }>,
  }

  export interface SearchSteamProfile {
    avatar: {
      full: string,
      icon: string,
      medium: string,
    },
    custom_url: string | null,
    groups: Array<{
      avatar: {
        full: string | null,
        icon: string | null,
        medium: string | null,
      },
      headline: string | null,
      id_64: string,
      is_primary: boolean,
      member_count: number,
      members_in_chat: number,
      members_in_game: number,
      members_online: number,
      name: string | null,
      summary: string,
      url: string | null,
    }>,
    id: string,
    id_64: string,
    in_game: {
      join_link: string | null,
      icon: string,
      logo: string,
      name: string,
      url: string,
    } | null,
    in_game_ip: string | null,
    is_limited_account: boolean,
    is_vac_banned: boolean,
    location: string | null,
    member_since: string,
    most_played_games: Array<{
      hours_played_last_2_weeks: number,
      hours_played: number,
      icon: string,
      logo: string,
      name: string,
      url: string,
    }>,
    past_names: Array<{name: string, timestamp: string}>,
    privacy: string,
    real_name: string | null,
    state: string,
    state_message: string,
    steam_rating: null,
    summary: string | null,
    trade_ban_state: string,
    url: string,
    username: string,
    visibility_state: number,
  }


  export type SearchUrbanDictionary = Array<SearchUrbanDictionaryResult>;
  export interface SearchUrbanDictionaryResult {
    author: string,
    current_vote: string,
    defid: number,
    definition: string,
    example: string,
    permalink: string,
    sound_urls: Array<string>,
    thumbs_down: number,
    thumbs_up: number,
    word: string,
    written_on: string,
  }

  export type SearchWikihow = Array<SearchWikihowResult>;
  export interface SearchWikihowResult {
    badge: null | string,
    id: number,
    id_vanity: string,
    thumbnail: null | string,
    title: string,
    updated: string,
    url: string,
    views: number,
  }

  export interface SearchWikihowRandom {
    author: null | {
      avatar: {
        height: number,
        url: string,
        width: number,
      },
      name: string,
      type: string,
    },
    contributor: null | {
      name: string,
      type: string,
    },
    created: string,
    description: string,
    image: null | {
      height: number,
      url: string,
      width: number,
    },
    methods: Array<{
      steps: Array<{
        image: string,
        text: string,
        url: string,
      }>,
      title: string,
    }>,
    rating: {
      best: number,
      count: number,
      value: number,
    },
    title: string,
    updated: null | string,
    url: string,
    video: null | {
      description: string,
      thumbnail: string,
      uploaded: string,
      url: string,
    },
  }

  export interface SearchBing {
    _error?: string,
    amount: number,
    results: Array<{
      cite: string,
      description: string,
      site: string,
      title: string,
      url: string,
    }>,
  }

  export interface SearchBingImages {
    _error?: string,
    amount: number,
    results: Array<{
      footer: string,
      header: string,
      image: {
        extension: null | string,
        height: number,
        trusted: boolean,
        url: string,
        width: number,
      },
      proxy_url: string,
      thumbnail: {
        height: number,
        trusted: boolean,
        url: null | string,
        width: number,
      },
      url: string,
    }>,
  }

  export interface SearchOpenverse {
    _error?: string,
    amount: number,
    results: Array<{
      footer: string,
      header: string,
      image: {
        extension: null | string,
        height: number,
        trusted: boolean,
        url: string,
        width: number,
      },
      proxy_url: string,
      thumbnail: {
        height: number,
        trusted: boolean,
        url: null | string,
        width: number,
      },
      url: string,
    }>,
  }

  export interface SearchYandex {
    _error?: string,
    amount: number,
    results: Array<{
      cite: string,
      description: string,
      site: string,
      title: string,
      url: string,
    }>,
  }

  export interface SearchYandexImages {
    _error?: string,
    amount: number,
    results: Array<{
      footer: string,
      header: string,
      image: {
        extension: null | string,
        height: number,
        trusted: boolean,
        url: string,
        width: number,
      },
      proxy_url: string,
      thumbnail: {
        height: number,
        trusted: boolean,
        url: null | string,
        width: number,
      },
      url: string,
    }>,
  }

  export interface SearchYoutube {
    _body: any,
    results: Array<SearchYoutubeResult>,
    suggestions: Array<string>,
    total_result_count: number,
  }

  export type SearchYoutubeResult =
    SearchYoutubeResultChannel |
    SearchYoutubeResultMovie |
    SearchYoutubeResultPlaylist |
    SearchYoutubeResultVideo;

  export interface SearchYoutubeResultBase {
    description: string,
    thumbnail: {
      height: number,
      url: string,
      width: number,
    },
    title: string,
    url: string,
  }

  export interface SearchYoutubeResultChannel extends SearchYoutubeResultBase {
    metadata: {
      badges: Array<string>,
      id: string,
      is_show: boolean,
      subscriber_count: number,
      url: string,
      vanity: null | string,
      video_count: number,
    },
    type: YoutubeResultTypes.CHANNEL,
  }

  export interface SearchYoutubeResultMovie extends SearchYoutubeResultBase {
    metadata: {
      channel: {
        badges: Array<string>,
        id: string,
        name: string,
        url: string,
        vanity: null | string,
      },
      duration: number,
      fields: Array<{name: string, value: string}>,
      genre: string,
      id: string,
      price: string,
    },
    type: YoutubeResultTypes.MOVIE,
  }

  export interface SearchYoutubeResultPlaylist extends SearchYoutubeResultBase {
    metadata: {
      channel: {
        badges: Array<string>,
        id: string,
        name: string,
        url: string,
        vanity: null | string,
      },
      id: string,
      updated: null | string,
      video_count: number,
      videos: Array<{
        duration: number,
        id: string,
        title: string,
        url: string,
      }>,
    },
    type: YoutubeResultTypes.PLAYLIST;
  }

  export interface SearchYoutubeResultVideo extends SearchYoutubeResultBase {
    metadata: {
      badges: Array<string>,
      channel: {
        badges: Array<string>,
        id: string,
        name: string,
        thumbnail: {
          height: number,
          url: string,
          width: number,
        } | null,
        url: string,
        vanity: null | string,
      },
      duration: number,
      id: string,
      published: string,
      streamed: boolean,
      view_count: number,
    },
    type: YoutubeResultTypes.VIDEO,
  }

  export interface ServerSettings {
    blocked: boolean,
    blocked_reason: string | null,
    id: string,
    settings: {
      media_font: string | null,
      ml_diffusion_model: string | null,
      ml_llm_model: string | null,
      ml_llm_personality: string | null,
    },
    timezone: string | null,
  }

  export interface UtilitiesCodeRun {
    language: {
      extension: string,
      default_version: string,
      id: string,
      language: string,
      versions: Array<string>,
    },
    result: {
      error: string,
      // the run's exit status (the compile step's when that failed), 128 + the signal when the kernel killed it. missing
      // from an older api/notsocode, null when docker didn't give one
      exit_code?: number | null,
      // its output files, `file.filename` is the output's own name
      items: Array<FileResponseItem>,
      output: string,
    },
    took: number,
    version: string,
  }

  export interface MediaICreatePostAccounts {
    // `name` is null when only the handle is known
    accounts: Array<{handle: string, name: null | string}>,
  }

  export interface MediaICreatePostGames {
    // `id` is the game's steam app id
    games: Array<{id: string, name: string}>,
  }

  export interface UtilitiesLocations {
    count: number,
    results: Array<{
      address: {
        city: string | null,
        continent: string | null,
        country: string | null,
        country_code: string | null,
        county: string | null,
        full: string,
        state: string | null,
        state_district: string | null,
        suburb: string | null,
        zipcode: string | null,
        'ISO3166-2-lvl4': string | null,
      },
      latitude: number,
      longitude: number,
      name: string,
      name_official: string,
      urls: {place: string, search: string},
    }>
  }

  export interface UtilitiesMLInterrogate {
    model: string,
    prompt: string,
  }

  export interface UtilitiesMLTone {
    // 0-1 per attribute (toxicity, severe_toxicity, obscene, identity_attack, insult, threat, sexual_explicit)
    scores: Record<string, number>,
    tokens: number,
    // only the first 512 tokens were scored
    truncated: boolean,
  }

  export interface UtilitiesProxyRequest {
    cookies: Record<string, string>,
    data: any,
    data_is_bytes: boolean,
    headers: Record<string, string>,
    status: number,
    url: string,
  }

  export interface UtilitiesQrScan {
    results: Array<{
      data: string,
      type: string,
    }>,
    url?: string,
  }

  export interface UtilitiesUnicode {
    characters: Array<{
      category: string,
      character: string,
      code_point: number,
      // characters without a name get a label like `<control-000A>`
      name: string,
    }>,
    count: number,
    version: string,
  }

  export interface UtilitiesWeather {
    location: {
      address: {
        city: string | null,
        continent: string | null,
        country: string | null,
        country_code: string | null,
        county: string | null,
        full: string,
        state: string | null,
        state_district: string | null,
        suburb: string | null,
        zipcode: string | null,
        'ISO3166-2-lvl4': string | null,
      },
      latitude: number,
      longitude: number,
      name: string,
      name_official: string,
      urls: {place: string, search: string},
    },
    timezone: string,
    thumbnail: null | {url: string},
    weather: {
      current: {
        clouds: number,
        conditions: Array<{
          description: string,
          title: string,
        }>,
        dew_point: number,
        feels_like: number,
        humidity: number,
        pressure: number,
        sunrise: number,
        sunset: number,
        temperature: number,
        uv_index: number,
        visibility: number,
        wind: {
          direction: number,
          gust: number,
          speed: number,
        },
      },
      daily: Array<{
        clouds: number,
        conditions: Array<{
          description: string,
          title: string,
        }>,
        dew_point: number,
        feels_like: {
          day: number,
          evening: number,
          morning: number,
          night: number,
        },
        humidity: number,
        moonphase: number,
        moonrise: number,
        moonset: number,
        pressure: number,
        sunrise: number,
        sunset: number,
        temperature: {
          day: number,
          evening: number,
          max: number,
          min: number,
          morning: number,
          night: number,
        },
        timestamp: number,
        uv_index: number,
        visibility: number,
        wind: {
          direction: number,
          gust: number,
          speed: number,
        },
      }>,
      units: MeasurementUnits,
    },
  }

  export type VoiceCloneAdd = VoiceCloneSpeech;
  export type VoiceCloneEdit = Voice;
  export type VoiceCloneTransfer = Voice;



  export interface GuildLLMKnowledge {
    community_id: string,
    content: string,
    created: string,
    id: string,
    // who added or last edited it
    user_id: string,
  }

  export interface LLMMemory {
    // null for a global one
    community_id: null | string,
    content: string,
    created: string,
    id: string,
    position: number,
  }

  export interface Reminder {
    channel_id: string | null,
    channel_id_backup: string | null,
    community_id: string | null,
    content: string,
    discord_guild_id: string | null,
    id: string,
    is_all_day: boolean,
    message_id: string | null,
    platform: string,
    position: number,
    // the scheduler started delivering it (`postReminderSent`), it only waits to be deleted. an older api leaves it out
    sent_at?: string | null,
    timestamp_end: string | null,
    timestamp_start: string,
    user: User,
  }

  // a reply or a status change on a report, the reporter's shape (staff are NotSoAdmin)
  export interface ReportMessage {
    author: 'reporter' | 'staff',
    content: null | string,
    created: string,
    id: string,
    status: null | number,
  }

  export interface Report {
    channel_id: string | null,
    community_id: string | null,
    content: string,
    created: string,
    id: string,
    message_id: string | null,
    notes: string | null,
    platform: string,
    platform_community_id: string | null,
    platform_user_id: string | null,
    reviewed_at: string | null,
    reviewed_by: string | null,
    status: ReportStatuses,
    tag_id: string | null,
    target_id: string | null,
    type: ReportTypes,
    user: User | null,
  }

  export interface Tag {
    assets?: Array<any>,
    community_id: string | null,
    content: string,
    created: string,
    discord_guild_id?: string | null,
    edited: string | null,
    id: string,
    is_command: boolean,
    is_on_directory: boolean,
    last_used: string | null,
    locked: boolean,
    name: string,
    nsfw: boolean,
    reference_tag: Tag | null,
    scanned?: boolean,
    user: User,
    uses: number,
  }

  export interface TagDirectory {
    assets: Array<{
      // todo: fill this in
    }>,
    category: TagDirectoryCategories,
    // the owner shows `tag.content` on the public directory, it's '' otherwise
    content_public: boolean,
    created: string,
    description: string,
    edited: string | null,
    id: string,
    server_count: number,
    tag: Tag,
    title: string,
    verified: TagDirectoryVerificationStates,
  }

  export interface User {
    avatar: null | string,
    avatar_url?: null | string,
    blocked: boolean,
    blocked_on?: null | string,
    blocked_reason: null | string,
    blocked_until?: null | string,
    bot: boolean,
    created_at?: string,
    discord_id: null | string,
    discriminator: string,
    display_name?: null | string,
    dm_channel_id?: null | string,
    flags: number,
    global_name?: null | string,
    id: string,
    premium_badge_hidden?: boolean,
    premium_tier?: 'max' | 'plus' | 'premium' | null,
    premium_type?: number,
    primary_platform?: string,
    username: string,
  }

  export interface UserSettings {
    application_command_response_type: number,
    // the `GuildAutoEmbedSites` their own links get auto-embedded for (a premium perk), empty: off
    auto_embed: Array<string>,
    // their auto-embeds draw a post that's only text as a screenshot of it (missing from an api older than the setting)
    auto_embed_screenshot?: boolean,
    auto_embed_text: boolean,
    download_quality: string | null,
    fallbacks_media_image: number,
    file_upload_name: string | null,
    file_upload_threshold: number,
    file_upload_type: number,
    file_upload_vanity: string | null,
    locale: string | null,
    media_font: string | null,
    ml_audio_elevenlabs?: boolean | null,
    ml_diffusion_model: string | null,
    ml_llm_memory_disabled: boolean,
    ml_llm_model: string | null,
    ml_llm_personality: string | null,
    post_gallery: number | null,
    premium_badge_hidden?: boolean,
    response_display: number | null,
    search_provider_images: number | null,
    search_provider_web: number | null,
    timezone: string | null,
    tts_voice: string | null,
    units: string | null,
  }

  export interface SavedFont {
    community_id: null | string,
    created: string,
    filename: string,
    id: string,
    name: string,
    size: number,
    uploader_id: string,
    user_id: null | string,
  }

  // a user's or a server's saved fonts, without premium they're kept but can't be used or added to
  export interface SavedFonts {
    items: Array<SavedFont>,
    limit: number,
    max_file_size: number,
    premium: boolean,
  }

  export interface Voice {
    community_id: null | string,
    id: string,
    name: string,
    platform_id: string,
    platform_type: number,
    user: null | User,
  }

  // a clone's or added clip's response: how much speech all the voice's clips kept after the api's trim, and how much its
  // platform wants before it sounds close (both ms)
  export interface VoiceCloneSpeech extends Voice {
    speech_duration: number,
    speech_recommended: number,
  }
}
