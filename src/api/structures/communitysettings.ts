import { Collections, ShardClient, Structures } from 'detritus-client';

import { deleteGuildLogger, sweepGuild } from '../../api';
import {
  BAN_CLEAN_DEFAULT,
  GuildLoggerTypes,
  GuildPrefixCommandPermissions,
  GuildRuleActions,
  GuildRuleTargetTypes,
  GuildSettingsResponseDisplayTypes,
  PostGalleryTypes,
  NotSoApiKeys,
  UserSettingsSearchProviders,
  WARNINGS_WINDOW_DEFAULT,
} from '../../constants';

import { RestResponsesRaw } from '../types';

import { BaseStructure } from './basestructure';
import { isBlockExpired } from './user';


const keysCommunitySettings = new Collections.BaseSet<string>([
  NotSoApiKeys.BLOCKED,
  NotSoApiKeys.BLOCKED_REASON,
  NotSoApiKeys.BLOCKED_UNTIL,
  NotSoApiKeys.CREATED_AT,
  NotSoApiKeys.CUSTOM_NAME,
  NotSoApiKeys.DISCORD,
  NotSoApiKeys.DISCORD_GUILD_ID,
  NotSoApiKeys.FEATURES,
  NotSoApiKeys.ICON,
  NotSoApiKeys.ICON_URL,
  NotSoApiKeys.ID,
  NotSoApiKeys.LOCALE,
  NotSoApiKeys.NAME,
  NotSoApiKeys.PRIMARY_PLATFORM,
  NotSoApiKeys.SETTINGS,
  NotSoApiKeys.TIMEZONE,
]);

export class CommunitySettings extends BaseStructure {
  readonly _keys = keysCommunitySettings;

  blocked: boolean = false;
  blockedReason: string | null = null;
  blockedUntil: string | null = null;
  createdAt: string | null = null;
  customName: string | null = null;
  discord: DiscordGuildSettings | null = null;
  discordGuildId: string | null = null;
  features = new Collections.BaseSet<string>();
  icon: string | null = null;
  iconUrl: string | null = null;
  id: string = '';
  locale: string | null = null;
  name: string = '';
  primaryPlatform: string = 'discord';
  settings!: CommunitySettingsChild;
  timezone: string | null = null;

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }

  get isBlocked(): boolean {
    return this.blocked && !isBlockExpired(this.blockedUntil);
  }

  get kind(): 'guild' | 'context' {
    return (this.discord && this.discord.kind === 'context') ? 'context' : 'guild';
  }

  get disabledLoggerEvents(): number {
    return (this.discord) ? this.discord.disabledLoggerEvents : 0;
  }

  get loggers(): Collections.BaseCollection<string, CommunitySettingsLogger> {
    return (this.discord) ? this.discord.loggers : Collections.emptyBaseCollection;
  }

  get prefixes(): Collections.BaseCollection<string, CommunitySettingsPrefix> {
    return (this.discord) ? this.discord.prefixes : Collections.emptyBaseCollection;
  }

  get rules(): Collections.BaseCollection<string, CommunitySettingsRule> {
    return (this.discord) ? this.discord.rules : Collections.emptyBaseCollection;
  }

  get musicDjRoleId(): null | string {
    return (this.discord && this.discord.settings) ? this.discord.settings.musicDjRoleId : null;
  }

  get banClean(): number {
    return (this.discord && this.discord.settings) ? this.discord.settings.banClean : BAN_CLEAN_DEFAULT;
  }

  get moderationDmDisabled(): number {
    return (this.discord && this.discord.settings) ? this.discord.settings.moderationDmDisabled : 0;
  }

  get rulesAdminBypass(): boolean {
    return (this.discord && this.discord.settings) ? this.discord.settings.rulesAdminBypass : true;
  }

  get warningsActions(): Array<RestResponsesRaw.GuildWarningAction> {
    return (this.discord && this.discord.settings) ? this.discord.settings.warningsActions : [];
  }

  get warningsAuto(): Array<RestResponsesRaw.GuildWarningAuto> {
    return (this.discord && this.discord.settings) ? this.discord.settings.warningsAuto : [];
  }

  get warningsAutoExempt(): RestResponsesRaw.GuildWarningAutoExempt | null {
    return (this.discord && this.discord.settings) ? this.discord.settings.warningsAutoExempt : null;
  }

  get warningsExpire(): null | number {
    return (this.discord && this.discord.settings) ? this.discord.settings.warningsExpire : null;
  }

  get warningsWindow(): number {
    return (this.discord && this.discord.settings) ? this.discord.settings.warningsWindow : WARNINGS_WINDOW_DEFAULT;
  }

  // if the server owner and admins skip this rule, rules without their own setting follow the server's
  canAdminBypass(rule: CommunitySettingsRule): boolean {
    if (typeof(rule.adminBypass) === 'boolean') {
      return rule.adminBypass;
    }
    return this.rulesAdminBypass;
  }

  // which of the server's discord command permissions (Integrations) prefix commands follow
  get prefixCommandPermissions(): GuildPrefixCommandPermissions {
    return (this.discord && this.discord.settings) ? this.discord.settings.prefixCommandPermissions : GuildPrefixCommandPermissions.COMMANDS;
  }

  // if the owner and admins skip every rule (the default)
  get adminBypassesEverything(): boolean {
    return this.rules.every((rule) => this.canAdminBypass(rule));
  }

  hasFeature(feature: string): boolean {
    if (this.features) {
      return this.features.has(feature);
    }
    return false;
  }

  hasDisabledLoggerEventFlag(flag: number): boolean {
    return (this.disabledLoggerEvents & flag) === flag;
  }

  mergeDiscordGuild(data: RestResponsesRaw.DiscordGuildSettings): void {
    this.discordGuildId = data.guild_id || this.discordGuildId;
    if (this.discord) {
      this.discord.merge(data);
    } else {
      this.discord = new DiscordGuildSettings(data);
    }
  }

  // drops rules, loggers and auto-warn exemptions referencing channels/roles Discord no longer has
  async prune(shard: ShardClient): Promise<void> {
    const guildId = this.discordGuildId;
    if (!guildId || !this.discord) {
      return;
    }
    const guild = shard.guilds.get(guildId);
    if (!guild) {
      return;
    }
    const channelIds = new Set<string>();
    const roleIds = new Set<string>();
    for (let [, rule] of this.rules) {
      if (rule.targetType === GuildRuleTargetTypes.CHANNEL) {
        if (!guild.channels.has(rule.targetId)) {
          channelIds.add(rule.targetId);
        }
      } else if (rule.targetType === GuildRuleTargetTypes.ROLE) {
        if (!guild.roles.has(rule.targetId)) {
          roleIds.add(rule.targetId);
        }
      }
    }
    for (let [, logger] of this.loggers) {
      if (logger.channelId && !guild.channels.has(logger.channelId)) {
        channelIds.add(logger.channelId);
      }
      for (let ignoredId of logger.ignoredIds) {
        if (!guild.channels.has(ignoredId) && !guild.roles.has(ignoredId)) {
          // ignored_ids can be either channels or roles; api sweeps both sets against loggers
          channelIds.add(ignoredId);
          roleIds.add(ignoredId);
        }
      }
    }
    for (let auto of this.warningsAuto) {
      if (auto.channel_id && !guild.channels.has(auto.channel_id)) {
        channelIds.add(auto.channel_id);
      }
      if (auto.exempt && auto.exempt.role_ids) {
        for (let roleId of auto.exempt.role_ids) {
          if (!guild.roles.has(roleId)) {
            roleIds.add(roleId);
          }
        }
      }
    }
    if (this.warningsAutoExempt && this.warningsAutoExempt.role_ids) {
      for (let roleId of this.warningsAutoExempt.role_ids) {
        if (!guild.roles.has(roleId)) {
          roleIds.add(roleId);
        }
      }
    }
    if (channelIds.size || roleIds.size) {
      await sweepGuild({client: shard}, guildId, {
        channelIds: Array.from(channelIds),
        roleIds: Array.from(roleIds),
      }).catch(() => {});
    }
  }

  mergeValue(key: string, value: any): void {
    if (value !== undefined) {
      switch (key) {
        case NotSoApiKeys.FEATURES: {
          if (this.features) {
            this.features.clear();
            for (let raw of value) {
              this.features.add(raw);
            }
          } else {
            this.features = new Collections.BaseSet<string>(value);
          }
        }; return;
        case NotSoApiKeys.DISCORD: {
          if (value === null) {
            this.discord = null;
            return;
          }
          if (this.discord) {
            this.discord.merge(value);
            return;
          }
          value = new DiscordGuildSettings(value);
        }; break;
        case NotSoApiKeys.SETTINGS: {
          value = new CommunitySettingsChild(value);
        }; break;
      }
    }
    return super.mergeValue(key, value);
  }
}


const keysDiscordGuildSettings = new Collections.BaseSet<string>([
  NotSoApiKeys.COMMUNITY_ID,
  NotSoApiKeys.DISABLED_LOGGER_EVENTS,
  NotSoApiKeys.GUILD_ID,
  NotSoApiKeys.ICON,
  NotSoApiKeys.ICON_URL,
  NotSoApiKeys.KIND,
  NotSoApiKeys.LOGGERS,
  NotSoApiKeys.MUSIC,
  NotSoApiKeys.NAME,
  NotSoApiKeys.PREFIXES,
  NotSoApiKeys.RULES,
  NotSoApiKeys.SETTINGS,
]);

export class DiscordGuildSettings extends BaseStructure {
  readonly _keys = keysDiscordGuildSettings;
  _loggers?: Collections.BaseCollection<string, CommunitySettingsLogger>;
  _prefixes?: Collections.BaseCollection<string, CommunitySettingsPrefix>;
  _rules?: Collections.BaseCollection<string, CommunitySettingsRule>;

  communityId: string = '';
  disabledLoggerEvents: number = 0;
  guildId: string = '';
  icon: string | null = null;
  iconUrl: string | null = null;
  kind: 'guild' | 'context' = 'guild';
  music: RestResponsesRaw.DiscordGuildSettings['music'] | null = null;
  name: string = '';
  settings!: DiscordGuildSettingsChild;

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }

  get loggers(): Collections.BaseCollection<string, CommunitySettingsLogger> {
    if (this._loggers) {
      return this._loggers;
    }
    return Collections.emptyBaseCollection;
  }

  get prefixes(): Collections.BaseCollection<string, CommunitySettingsPrefix> {
    if (this._prefixes) {
      return this._prefixes;
    }
    return Collections.emptyBaseCollection;
  }

  get rules(): Collections.BaseCollection<string, CommunitySettingsRule> {
    if (this._rules) {
      return this._rules;
    }
    return Collections.emptyBaseCollection;
  }

  mergeValue(key: string, value: any): void {
    if (value !== undefined) {
      switch (key) {
        case NotSoApiKeys.LOGGERS: {
          if (value.length) {
            if (!this._loggers) {
              this._loggers = new Collections.BaseCollection<string, CommunitySettingsLogger>();
            }
            this._loggers.clear();
            for (let raw of value) {
              const item = new CommunitySettingsLogger(raw);
              if (!item.communityId && this.communityId) {
                item.communityId = this.communityId;
              }
              this._loggers.set(item.key, item);
            }
          } else {
            if (this._loggers) {
              this._loggers.clear();
              this._loggers = undefined;
            }
          }
        }; return;
        case NotSoApiKeys.PREFIXES: {
          if (value.length) {
            if (!this._prefixes) {
              this._prefixes = new Collections.BaseCollection<string, CommunitySettingsPrefix>();
            }
            this._prefixes.clear();
            for (let raw of value) {
              const item = new CommunitySettingsPrefix(raw);
              this._prefixes.set(item.prefix, item);
            }
          } else {
            if (this._prefixes) {
              this._prefixes.clear();
              this._prefixes = undefined;
            }
          }
        }; return;
        case NotSoApiKeys.RULES: {
          if (value.length) {
            if (!this._rules) {
              this._rules = new Collections.BaseCollection<string, CommunitySettingsRule>();
            }
            this._rules.clear();
            for (let raw of value) {
              const rule = new CommunitySettingsRule(raw);
              this._rules.set(rule.id, rule);
            }
          } else {
            if (this._rules) {
              this._rules.clear();
              this._rules = undefined;
            }
          }
        }; return;
        case NotSoApiKeys.SETTINGS: {
          value = new DiscordGuildSettingsChild(value);
        }; break;
      }
    }
    return super.mergeValue(key, value);
  }
}


const keysCommunitySettingsRule = new Collections.BaseSet<string>([
  NotSoApiKeys.ACTION,
  NotSoApiKeys.ADDED,
  NotSoApiKeys.ADMIN_BYPASS,
  NotSoApiKeys.CATEGORY,
  NotSoApiKeys.COMMAND,
  NotSoApiKeys.ID,
  NotSoApiKeys.TARGET_ID,
  NotSoApiKeys.TARGET_TYPE,
  NotSoApiKeys.USER_ID,
  NotSoApiKeys.VALUE,
]);

export interface CommunitySettingsRuleAccessValue {
  allow: boolean,
  // shown to whoever a block rule stops
  message: string | null,
}

// who can use what, see `resolveGuildRule` for how they're matched
export class CommunitySettingsRule extends BaseStructure {
  readonly _keys = keysCommunitySettingsRule;

  action!: GuildRuleActions;
  added: string = '';
  // null follows the server's setting
  adminBypass: boolean | null = null;
  // what it covers, a command, a command category or (both null) everything
  category: string | null = null;
  command: string | null = null;
  id: string = '';
  targetId: string = '';
  targetType!: GuildRuleTargetTypes;
  userId: string | null = null;
  value: CommunitySettingsRuleAccessValue = {allow: true, message: null};

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }

  get allows(): boolean {
    return !!this.value.allow;
  }

  get coversEverything(): boolean {
    return !this.command && !this.category;
  }

  // the rule's what/who, the api keeps one rule per action for each
  get key(): string {
    return `${this.action}.${this.targetType}.${this.targetId}.${this.command || ''}.${this.category || ''}`;
  }

  mergeValue(key: string, value: any): void {
    if (key === NotSoApiKeys.VALUE && value) {
      value = {allow: !!value.allow, message: value.message || null};
    }
    return super.mergeValue(key, value);
  }
}


const keysCommunitySettingsLogger = new Collections.BaseSet<string>([
  NotSoApiKeys.ADDED,
  NotSoApiKeys.CHANNEL_ID,
  NotSoApiKeys.COMMUNITY_ID,
  NotSoApiKeys.DISABLED_EVENTS,
  NotSoApiKeys.GUILD_ID,
  NotSoApiKeys.IGNORED_IDS,
  NotSoApiKeys.TYPE,
  NotSoApiKeys.USER_ID,
  NotSoApiKeys.WEBHOOK_ID,
  NotSoApiKeys.WEBHOOK_TOKEN,
]);

export class CommunitySettingsLogger extends BaseStructure {
  readonly _keys = keysCommunitySettingsLogger;

  added: string = '';
  channelId: string = '';
  communityId: string = '';
  disabledEvents: number = 0;
  guildId: string = '';
  // channel ids (a category covers its channels, a channel its threads) or role ids, see `GUILD_LOGGER_IGNORE_TYPES`
  ignoredIds: Array<string> = [];
  type!: GuildLoggerTypes;
  userId: string = '';
  webhookId?: string;
  webhookToken?: string;

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }

  get key(): string {
    return `${this.type}.${this.channelId}`;
  }

  hasDisabledEventFlag(flag: number): boolean {
    return (this.disabledEvents & flag) === flag;
  }

  // sending through the webhook is `GuildLoggingListener.execute`, so `.refresh` reloads it
  async delete(shard: ShardClient) {
    return deleteGuildLogger({client: shard}, this.guildId, {
      channelId: this.channelId,
      type: this.type,
    });
  }
}


const keysCommunitySettingsPrefix = new Collections.BaseSet<string>([
  NotSoApiKeys.ADDED,
  NotSoApiKeys.GUILD_ID,
  NotSoApiKeys.PREFIX,
  NotSoApiKeys.USER_ID,
]);

export class CommunitySettingsPrefix extends BaseStructure {
  readonly _keys = keysCommunitySettingsPrefix;

  added: string = '';
  guildId: string = '';
  prefix: string = '';
  userId: string = '';

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }
}


const keysCommunitySettingsChild = new Collections.BaseSet<string>([
  NotSoApiKeys.AUTO_EMBED,
  NotSoApiKeys.AUTO_EMBED_GALLERY,
  NotSoApiKeys.AUTO_EMBED_MEMBERS,
  NotSoApiKeys.AUTO_EMBED_SCREENSHOT,
  NotSoApiKeys.AUTO_EMBED_TEXT,
  NotSoApiKeys.MEDIA_FONT,
  NotSoApiKeys.ML_DIFFUSION_MODEL,
  NotSoApiKeys.ML_LLM_MODEL,
  NotSoApiKeys.ML_LLM_PERSONALITY,
  NotSoApiKeys.POST_GALLERY,
  NotSoApiKeys.RESPONSE_DISPLAY,
  NotSoApiKeys.SEARCH_PROVIDER_IMAGES,
  NotSoApiKeys.SEARCH_PROVIDER_WEB,
]);

export class CommunitySettingsChild extends BaseStructure {
  readonly _keys = keysCommunitySettingsChild;

  // the `GuildAutoEmbedSites` whose links get auto-embedded (premium servers only), empty: off
  autoEmbed: Array<string> = [];
  // `PostGalleryTypes` for auto-embeds, null: like a command would (the poster's, then `postGallery`)
  autoEmbedGallery: PostGalleryTypes | null = null;
  // members with premium can auto-embed their own links (`UserSettings.auto_embed`) for the sites the server doesn't
  autoEmbedMembers: boolean = true;
  // auto-embeds draw a post that's only text as a screenshot of it, not as its text (only with `autoEmbedText` on)
  autoEmbedScreenshot: boolean = false;
  // auto-embeds post the post's text (author, caption) with the media too
  autoEmbedText: boolean = true;
  // a `MediaMemeFonts` name, caption/meme/recaption use it after the user's own (the api picks)
  mediaFont: null | string = null;
  mlDiffusionModel: null | string = null;
  mlLLMModel: null | string = null;
  mlLLMPersonality: null | string = null;
  // `PostGalleryTypes` for members without their own, null: gallery
  postGallery: PostGalleryTypes | null = null;
  // null uses each user's preference, then our latest format
  responseDisplay: GuildSettingsResponseDisplayTypes | null = null;
  // null uses each user's preference, then our defaults
  searchProviderImages: UserSettingsSearchProviders | null = null;
  searchProviderWeb: UserSettingsSearchProviders | null = null;

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }
}


const keysDiscordGuildSettingsChild = new Collections.BaseSet<string>([
  NotSoApiKeys.BAN_CLEAN,
  NotSoApiKeys.MODERATION_DM_DISABLED,
  NotSoApiKeys.MUSIC_DJ_ROLE_ID,
  NotSoApiKeys.PREFIX_COMMAND_PERMISSIONS,
  NotSoApiKeys.RULES_ADMIN_BYPASS,
  NotSoApiKeys.WARNINGS_ACTIONS,
  NotSoApiKeys.WARNINGS_AUTO,
  NotSoApiKeys.WARNINGS_AUTO_EXEMPT,
  NotSoApiKeys.WARNINGS_EXPIRE,
  NotSoApiKeys.WARNINGS_WINDOW,
]);

export class DiscordGuildSettingsChild extends BaseStructure {
  readonly _keys = keysDiscordGuildSettingsChild;

  banClean: number = BAN_CLEAN_DEFAULT;
  moderationDmDisabled: number = 0;
  musicDjRoleId: null | string = null;
  prefixCommandPermissions: GuildPrefixCommandPermissions = GuildPrefixCommandPermissions.COMMANDS;
  rulesAdminBypass: boolean = true;
  warningsActions: Array<RestResponsesRaw.GuildWarningAction> = [];
  warningsAuto: Array<RestResponsesRaw.GuildWarningAuto> = [];
  warningsAutoExempt: RestResponsesRaw.GuildWarningAutoExempt | null = null;
  warningsExpire: null | number = null;
  warningsWindow: number = WARNINGS_WINDOW_DEFAULT;

  constructor(data: Structures.BaseStructureData) {
    super();
    this.merge(data);
  }
}
