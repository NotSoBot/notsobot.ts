import { RestResponsesRaw } from './api/types';


export namespace RedisPayloads {
  // the server's decoy channel now, null: it has none
  export interface GuildDecoyUpdate {
    decoy: RestResponsesRaw.GuildDecoy | null,
    guild_id: string,
  }

  // a user's Select Media now, null: cleared
  export interface SelectedMediaUpdate {
    selection: RestResponsesRaw.SelectedMedia | null,
    user_id: string,
  }

  export interface CommunityFeaturesUpdate {
    community_id: string,
    discord_guild_id: string | null,
    features: Array<string>,
    id: string,
  }

  export type CommunitySettingsUpdate = RestResponsesRaw.CommunitySettings;

  export type DiscordGuildSettingsUpdate = RestResponsesRaw.DiscordGuildSettings;

  export interface GuildLoggerUpdate {
    community_id?: string,
    id: string,
    loggers: Array<RestResponsesRaw.GuildLogger>,
  }

  export interface GuildPrefixUpdate {
    community_id?: string,
    id: string,
    prefixes: Array<RestResponsesRaw.GuildPrefix>,
  }

  // a report resolved, dismissed or reopened from the dashboard, its messages in the reports loggers get redrawn. `created`
  // is unix ms, `moderator_id` is the dashboard user
  export interface GuildReportMessageCreate {
    log_messages: Array<RestResponsesRaw.GuildReportLogMessage>,
    message: RestResponsesRaw.GuildReportMessage,
    report: RestResponsesRaw.GuildReport,
  }

  export interface GuildReportUpdate {
    created: number,
    log_messages: Array<RestResponsesRaw.GuildReportLogMessage>,
    moderator_id: string,
    report: RestResponsesRaw.GuildReport,
  }

  export interface GuildRulesUpdate {
    community_id?: string,
    id: string,
    rules: Array<RestResponsesRaw.GuildRule>,
  }

  // warnings removed from the dashboard, for the server's moderation loggers. `created` is unix ms, `moderator_id` is
  // the dashboard user
  export interface GuildWarningDelete {
    created: number,
    moderator_id: string,
    warning: RestResponsesRaw.GuildWarning,
  }

  export interface GuildWarningDeleteBulk {
    created: number,
    // how many each user had, only the ones that had any
    deleted: Record<string, number>,
    guild_id: string,
    moderator_id: string,
  }

  export interface InfoDiscordRequest {
    
  }

  // the dashboard's music controls, for whichever cluster is playing in `guild_id`. `created` is unix ms, events are
  // replayed after reconnecting so old ones are ignored
  // `stay` is 24/7 or the pause timeout changed (anywhere, our own `music 247` too)
  export interface MusicControl {
    action:
      | 'effect_add'
      | 'effect_clear'
      | 'effect_remove'
      | 'join'
      | 'leave'
      | 'mode'
      | 'pause'
      | 'queue_start'
      | 'resume'
      | 'skip'
      | 'speed'
      | 'stay'
      | 'tabletop_ambience'
      | 'tabletop_music'
      | 'tabletop_scene'
      | 'tabletop_sfx'
      | 'volume',
    channel_id?: string,
    created: number,
    // `effect_add` and `effect_remove`, a `MusicEffects` value (the api only checks it looks like one)
    effect?: string,
    guild_id: string,
    // `effect_remove`, where in the stack the dashboard saw it
    index?: number,
    // `skip`, the track the dashboard saw playing: a second skip (a double click, two people) for one that already ended is
    // dropped instead of skipping the next one too. Not sent by the api yet, a skip without it skips whatever's playing
    item_id?: string,
    mode?: 'music' | 'tabletop',
    // `stay`, the server's seconds paused before leaving (without 24/7)
    pause_timeout?: number,
    // `stay`, whether 24/7 keeps us in voice (on and premium)
    stays?: boolean,
    tabletop?: Record<string, unknown>,
    // not on `stay`
    user_id?: string,
    // `speed` (the tempo) and `volume`, percent. The api saved it for the server already (and checked premium)
    value?: number,
  }

  export type ReminderCreate = RestResponsesRaw.Reminder;
  export type ReminderDelete = RestResponsesRaw.Reminder;
  export type ReminderUpdate = RestResponsesRaw.Reminder;

  // also sent when banning someone again replaces their timed ban (a delete for the old one comes first)
  export type TimedBanCreate = RestResponsesRaw.TimedBan;
  export type TimedBanDelete = RestResponsesRaw.TimedBan;

  // a staff reply on a report, to DM the reporter (the dashboard's shape, staff are NotSoAdmin)
  export interface ReportMessageCreate {
    // the reporter's saved DM channel with us, null if we never saw it
    channel_id: null | string,
    discord_user_id: null | string,
    message: RestResponsesRaw.ReportMessage,
    report: Omit<RestResponsesRaw.Report, 'notes' | 'reviewed_by' | 'user'>,
    user_id: string,
  }

  export interface PremiumCommunitiesUpdate {
    community_id: string,
    discord_guild_id: string | null,
    discord_user_ids: Array<string>,
    // everyone that gave the community a slot, premium plus or not
    user_ids: Array<string>,
  }

  export type TagDelete = RestResponsesRaw.Tag;

  export interface TagDeleteBulk {
    community_id: string | null,
    discord_guild_id?: string | null,
    dm_user_id: string | null,
    guild_id?: string | null,
    server_id?: string | null,
    tag_ids: Array<string>,
  }

  export type TagUpdate = RestResponsesRaw.Tag;

  export interface UserSettingsUpdate {
    id: string,
    settings: RestResponsesRaw.UserSettings,
  }

  export type UserUpdate = RestResponsesRaw.User & {
    merged_from_user_id?: string,
    previous_discord_id?: string,
  };
}
