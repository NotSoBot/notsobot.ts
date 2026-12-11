import { Collections, Command } from 'detritus-client';
import { Response } from 'detritus-rest';
import { HTTPMethods } from 'detritus-rest/lib/constants';

import CommunitySettingsStore from '../stores/communitysettings';
import UserStore from '../stores/users';
import UserSettingsStore from '../stores/usersettings';

import * as Endpoints from './endpoints';
import * as raw from './raw';
import { RequestContext } from './raw';
import {
  CommunitySettings,
  CommunitySettingsLogger,
  CommunitySettingsPrefix,
  DiscordGuildSettings,
} from './structures/communitysettings';
import { GoogleSearchImageResult } from './structures/googlesearchimageresult';
import { UserFull } from './structures/user';
import { RestOptions, RestResponses, RestResponsesRaw } from './types';

export * from './errors';
export { request } from './raw';
export { Endpoints, RequestContext, RestOptions, RestResponses, RestResponsesRaw, raw };


async function resolveDiscordGuildCommunityId(
  context: RequestContext,
  guildId: string,
): Promise<string> {
  const settings = await CommunitySettingsStore.getOrFetch(context, guildId);
  if (!settings) {
    throw new Error(`Unable to resolve community for guild ${guildId}`);
  }
  return settings.id;
}


function bumpCommunityFetches(communityId: string, discordGuildId?: null | string): void {
  CommunitySettingsStore.fetches.bump(communityId);
  if (discordGuildId) {
    CommunitySettingsStore.fetches.bump(`discord:${discordGuildId}`);
  }
}


export async function fetchPlatformDiscordUser(
  context: RequestContext,
  platformUserId: string,
) {
  return raw.fetchPlatformDiscordUser(context, platformUserId);
}


export async function putPlatformDiscordUser(
  context: RequestContext,
  platformUserId: string,
  options: RestOptions.PutPlatformDiscordUser,
) {
  return raw.putPlatformDiscordUser(context, platformUserId, options);
}


export async function fetchPlatformDiscordCommunity(
  context: RequestContext,
  platformServerId: string,
) {
  return raw.fetchPlatformDiscordCommunity(context, platformServerId);
}


export async function putPlatformDiscordCommunity(
  context: RequestContext,
  platformServerId: string,
  options: RestOptions.PutPlatformDiscordCommunity,
) {
  return raw.putPlatformDiscordCommunity(context, platformServerId, options);
}


export async function fetchCommunity(
  context: RequestContext,
  communityId: string,
): Promise<CommunitySettings> {
  const data = await raw.fetchCommunity(context, communityId);
  let settings = CommunitySettingsStore.getById(communityId) || CommunitySettingsStore.getForUpdateById(communityId);
  if (settings) {
    settings.merge(data);
  } else {
    settings = new CommunitySettings(data);
  }
  CommunitySettingsStore.insert(settings);
  return settings;
}


export async function patchCommunity(
  context: RequestContext,
  communityId: string,
  options: Record<string, unknown> = {},
): Promise<CommunitySettings> {
  const data = await raw.patchCommunity(context, communityId, options);
  let settings = CommunitySettingsStore.getForUpdateById(communityId);
  if (settings) {
    settings.merge(data);
  } else {
    settings = new CommunitySettings(data);
  }
  CommunitySettingsStore.insert(settings);
  return settings;
}


export async function patchCommunityDiscord(
  context: RequestContext,
  communityId: string,
  options: Record<string, unknown> = {},
): Promise<DiscordGuildSettings> {
  const data = await raw.patchCommunityDiscord(context, communityId, options);
  const existing = CommunitySettingsStore.getForUpdateById(communityId);
  if (existing) {
    existing.mergeDiscordGuild(data);
    CommunitySettingsStore.insert(existing);
    return existing.discord!;
  }
  return new DiscordGuildSettings(data);
}


export async function addCommunityFeature(
  context: RequestContext,
  communityId: string,
  feature: string,
) {
  return raw.addCommunityFeature(context, communityId, feature);
}


export async function addGuildFeature(
  context: RequestContext,
  guildId: string,
  feature: string,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.addCommunityFeature(context, communityId, feature);
}


export async function createGuildLogger(
  context: RequestContext,
  guildId: string,
  options: RestOptions.CreateGuildLogger,
): Promise<RestResponses.CreateGuildLogger> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.createCommunityLogger(context, communityId, options);
  const collection = new Collections.BaseCollection<string, CommunitySettingsLogger>();
  for (let itemRaw of data) {
    const item = new CommunitySettingsLogger(itemRaw);
    if (!item.communityId) {
      item.communityId = communityId;
    }
    collection.set(item.key, item);
  }
  const settings = CommunitySettingsStore.getForUpdateById(communityId);
  if (settings) {
    settings.merge({discord: {loggers: data}});
    bumpCommunityFetches(communityId, guildId);
  }
  return collection;
}


export async function createGuildPrefix(
  context: RequestContext,
  guildId: string,
  prefix: string,
): Promise<RestResponses.CreateGuildPrefix> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.createCommunityPrefix(context, communityId, prefix);
  const collection = new Collections.BaseCollection<string, CommunitySettingsPrefix>();
  for (let itemRaw of data) {
    const item = new CommunitySettingsPrefix(itemRaw);
    collection.set(item.prefix, item);
  }
  const settings = CommunitySettingsStore.getForUpdateById(communityId);
  if (settings) {
    settings.merge({discord: {prefixes: data}});
    bumpCommunityFetches(communityId, guildId);
  }
  return collection;
}


export async function createReminder(
  context: RequestContext,
  options: RestOptions.CreateReminder,
) {
  return raw.createReminder(context, options);
}


export async function createReport(
  context: RequestContext,
  options: RestOptions.CreateReport,
) {
  return raw.createReport(context, options);
}


export async function createReportMessage(
  context: RequestContext,
  reportId: string,
  options: RestOptions.CreateReportMessage,
) {
  return raw.createReportMessage(context, reportId, options);
}


export async function createTagUse(
  context: RequestContext,
  tagId: string,
  options: RestOptions.CreateTagUse,
) {
  return raw.createTagUse(context, tagId, options);
}


export async function createTagsDirectoryTagVerification(
  context: RequestContext,
  tagId: string,
) {
  return raw.createTagsDirectoryTagVerification(context, tagId);
}


export async function createUserCommand(
  context: RequestContext,
  userId: string,
  command: string,
  options: RestOptions.CreateUserCommand,
) {
  return raw.createUserCommand(context, userId, command, options);
}


export async function createVoiceClone(
  context: RequestContext,
  options: RestOptions.CreateVoiceClone,
) {
  return raw.createVoiceClone(context, options);
}


export async function createSavedFont(
  context: RequestContext,
  options: RestOptions.CreateSavedFont,
) {
  return raw.createSavedFont(context, options);
}


export async function deleteSavedFont(
  context: RequestContext,
  fontName: string,
  options: RestOptions.DeleteSavedFont = {},
) {
  return raw.deleteSavedFont(context, fontName, options);
}


export async function editSavedFont(
  context: RequestContext,
  fontName: string,
  options: RestOptions.EditSavedFont,
) {
  return raw.editSavedFont(context, fontName, options);
}


export async function fetchSavedFonts(
  context: RequestContext,
  options: RestOptions.FetchSavedFonts = {},
) {
  return raw.fetchSavedFonts(context, options);
}


// channels and roles the server doesn't have anymore, everything it kept for them goes (the channel delete listener and
// the settings sweep)
export async function sweepGuild(
  context: RequestContext,
  guildId: string,
  options: RestOptions.SweepGuild,
) {
  return raw.sweepGuild(context, guildId, options);
}


export async function createCommandResponseExtra(
  context: RequestContext,
  triggerId: string,
  options: RestOptions.CreateCommandResponseExtra,
): Promise<RestResponses.CreateCommandResponseExtra> {
  return raw.createCommandResponseExtra(context, triggerId, options);
}

export async function deleteCommandsResponses(
  context: RequestContext,
  options: RestOptions.DeleteCommandsResponses,
): Promise<RestResponses.DeleteCommandsResponses> {
  return raw.deleteCommandsResponses(context, options);
}

export async function deleteFile(
  context: RequestContext,
  fileId: string,
) {
  return raw.deleteFile(context, fileId);
}


export async function deleteGuildLogger(
  context: RequestContext,
  guildId: string,
  options: RestOptions.DeleteGuildLogger,
): Promise<RestResponses.DeleteGuildLogger> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.deleteCommunityLogger(context, communityId, options);
  const collection = new Collections.BaseCollection<string, CommunitySettingsLogger>();
  const settings = CommunitySettingsStore.getForUpdateById(communityId);
  // older api versions answered with the number 204 instead of the remaining loggers
  if (!Array.isArray(data)) {
    if (settings) {
      for (let [key, logger] of settings.loggers) {
        if (logger.channelId === options.channelId && logger.type === options.type) {
          settings.loggers.delete(key);
        }
      }
      bumpCommunityFetches(communityId, guildId);
    }
    return collection;
  }
  for (let itemRaw of data) {
    const item = new CommunitySettingsLogger(itemRaw);
    if (!item.communityId) {
      item.communityId = communityId;
    }
    collection.set(item.key, item);
  }
  if (settings) {
    settings.merge({discord: {loggers: data}});
    bumpCommunityFetches(communityId, guildId);
  }
  return collection;
}


export async function deleteGuildPrefix(
  context: RequestContext,
  guildId: string,
  prefix: string,
): Promise<RestResponses.DeleteGuildPrefix> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.deleteCommunityPrefix(context, communityId, prefix);
  const collection = new Collections.BaseCollection<string, CommunitySettingsPrefix>();
  for (let itemRaw of data) {
    const item = new CommunitySettingsPrefix(itemRaw);
    collection.set(item.prefix, item);
  }
  const settings = CommunitySettingsStore.getForUpdateById(communityId);
  if (settings) {
    settings.merge({discord: {prefixes: data}});
    bumpCommunityFetches(communityId, guildId);
  }
  return collection;
}


export async function deleteReminder(
  context: RequestContext,
  reminderId: string,
  platform?: string,
) {
  return raw.deleteReminder(context, reminderId, platform);
}


export async function editReminder(
  context: RequestContext,
  reminderId: string,
  options: RestOptions.EditReminder,
) {
  return raw.editReminder(context, reminderId, options);
}


export async function moveReminderToDms(
  context: RequestContext,
  reminderId: string,
) {
  return raw.moveReminderToDms(context, reminderId);
}


export async function postReminderSent(
  context: RequestContext,
  reminderId: string,
) {
  return raw.postReminderSent(context, reminderId);
}


export async function deleteReminderPositional(
  context: RequestContext,
  userId: string,
  position: number | string,
) {
  return raw.deleteReminderPositional(context, userId, position);
}


export async function deleteCommunityReminderPositional(
  context: RequestContext,
  communityId: string,
  userId: string,
  position: number | string,
) {
  return raw.deleteCommunityReminderPositional(context, communityId, userId, position);
}


export async function createGuildLLMKnowledge(
  context: RequestContext,
  guildId: string,
  options: RestOptions.CreateGuildLLMKnowledge,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.createCommunityLLMKnowledge(context, communityId, options);
}


export async function createUserLLMMemory(
  context: RequestContext,
  userId: string,
  options: RestOptions.CreateUserLLMMemory,
) {
  return raw.createUserLLMMemory(context, userId, options);
}


export async function deleteUserLLMMemories(
  context: RequestContext,
  userId: string,
) {
  return raw.deleteUserLLMMemories(context, userId);
}


export async function deleteGuildLLMKnowledge(
  context: RequestContext,
  guildId: string,
  position: number | string,
  options: RestOptions.DeleteGuildLLMKnowledge = {},
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.deleteCommunityLLMKnowledge(context, communityId, position, options);
}


export async function deleteUserLLMMemory(
  context: RequestContext,
  userId: string,
  position: number | string,
  options: RestOptions.DeleteUserLLMMemory = {},
) {
  return raw.deleteUserLLMMemory(context, userId, position, options);
}


export async function editGuildLLMKnowledge(
  context: RequestContext,
  guildId: string,
  position: number | string,
  options: RestOptions.EditGuildLLMKnowledge,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.editCommunityLLMKnowledge(context, communityId, position, options);
}


export async function editUserLLMMemory(
  context: RequestContext,
  userId: string,
  position: number | string,
  options: RestOptions.EditUserLLMMemory,
) {
  return raw.editUserLLMMemory(context, userId, position, options);
}


export async function fetchUserLLMMemories(
  context: RequestContext,
  userId: string,
) {
  return raw.fetchUserLLMMemories(context, userId);
}


export async function fetchUserPremiumCommunities(
  context: RequestContext,
  userId: string,
) {
  return raw.fetchUserPremiumCommunities(context, userId);
}


export async function putUserPremiumCommunity(
  context: RequestContext,
  userId: string,
  communityId: string,
) {
  return raw.putUserPremiumCommunity(context, userId, communityId);
}


export async function deleteUserPremiumCommunity(
  context: RequestContext,
  userId: string,
  communityId: string,
) {
  return raw.deleteUserPremiumCommunity(context, userId, communityId);
}


// the caller's credits and the server's they're in, the server's is null in dms
export async function fetchPremiumCredits(
  context: RequestContext,
) {
  return raw.fetchPremiumCredits(context);
}


// what the caller gets where it's used (their premium or the server's slot), with their voices and fonts and the server's
export async function fetchPremiumLimits(
  context: RequestContext,
) {
  return raw.fetchPremiumLimits(context);
}


// gives the server the command was used in some of the caller's bought credits
export async function postPremiumCreditsGive(
  context: RequestContext,
  amount: number,
) {
  return raw.postPremiumCreditsGive(context, amount);
}


export async function fetchDiscordPremium(
  context: RequestContext,
) {
  return raw.fetchDiscordPremium(context);
}


export async function deleteTag(
  context: RequestContext,
  options: RestOptions.DeleteTagSearch,
) {
  return raw.deleteTag(context, options);
}


export async function deleteTagsDirectoryTagVerification(
  context: RequestContext,
  tagId: string,
) {
  return raw.deleteTagsDirectoryTagVerification(context, tagId);
}


export async function deleteTags(
  context: RequestContext,
  options: RestOptions.DeleteTags & {communityId?: null | string} = {},
) {
  return raw.deleteTags(context, options);
}


export async function deleteTagVariable(
  context: RequestContext,
  tagId: string,
  storageType: number,
  storageId: string,
  options: RestOptions.DeleteTagVariable,
) {
  return raw.deleteTagVariable(context, tagId, storageType, storageId, options);
}


export async function deleteVoice(
  context: RequestContext,
  voiceId: string,
) {
  return raw.deleteVoice(context, voiceId);
}


// the rule routes return the server's rules, put them on its cached settings (the redis event does the same)
async function mergeCommunityRules(
  context: RequestContext,
  communityId: string,
  rules: Array<RestResponsesRaw.GuildRule>,
  discordGuildId?: string,
): Promise<CommunitySettings> {
  let settings = CommunitySettingsStore.getForUpdateById(communityId);
  if (settings) {
    settings.merge({discord: {rules}});
    bumpCommunityFetches(communityId, settings.discordGuildId || discordGuildId);
  } else {
    settings = (await CommunitySettingsStore.getOrFetchById(context, communityId)) || new CommunitySettings({
      discord: {community_id: communityId, guild_id: discordGuildId || '', rules},
      id: communityId,
    });
  }
  return settings;
}


export async function clearGuildRules(
  context: RequestContext,
  guildId: string,
): Promise<RestResponses.DeleteGuildRules> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.clearCommunityRules(context, communityId);
  return mergeCommunityRules(context, communityId, data, guildId);
}


export async function deleteGuildRules(
  context: RequestContext,
  guildId: string,
  ruleIds: Array<string>,
): Promise<RestResponses.DeleteGuildRules> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.deleteCommunityRules(context, communityId, ruleIds);
  return mergeCommunityRules(context, communityId, data, guildId);
}


export async function editGuildLogger(
  context: RequestContext,
  guildId: string,
  options: RestOptions.EditGuildLogger,
): Promise<RestResponses.EditGuildLogger> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.editCommunityLogger(context, communityId, options);
  const collection = new Collections.BaseCollection<string, CommunitySettingsLogger>();
  for (let itemRaw of data) {
    const item = new CommunitySettingsLogger(itemRaw);
    if (!item.communityId) {
      item.communityId = communityId;
    }
    collection.set(item.key, item);
  }
  const settings = CommunitySettingsStore.getForUpdateById(communityId);
  if (settings) {
    settings.merge({discord: {loggers: data}});
    bumpCommunityFetches(communityId, guildId);
  }
  return collection;
}


export async function editGuildRule(
  context: RequestContext,
  guildId: string,
  ruleId: string,
  options: RestOptions.EditGuildRule,
): Promise<RestResponses.EditGuildRule> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.editCommunityRule(context, communityId, ruleId, options);
  return mergeCommunityRules(context, communityId, data, guildId);
}


export async function putGuildRules(
  context: RequestContext,
  guildId: string,
  rules: Array<RestOptions.PutGuildRule>,
): Promise<RestResponses.PutGuildRules> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  const data = await raw.putCommunityRules(context, communityId, rules);
  return mergeCommunityRules(context, communityId, data, guildId);
}


export async function editGuildSettings(
  context: RequestContext,
  guildId: string,
  options: RestOptions.EditGuildSettings = {},
): Promise<RestResponses.EditGuildSettings> {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);

  const communityBody: Record<string, unknown> = {};
  const communityFields: Array<[keyof RestOptions.EditGuildSettings, string]> = [
    ['autoEmbed', 'auto_embed'],
    ['autoEmbedGallery', 'auto_embed_gallery'],
    ['autoEmbedMembers', 'auto_embed_members'],
    ['autoEmbedScreenshot', 'auto_embed_screenshot'],
    ['autoEmbedText', 'auto_embed_text'],
    ['blocked', 'blocked'],
    ['blockedReason', 'blocked_reason'],
    ['blockedUntil', 'blocked_until'],
    ['locale', 'locale'],
    ['mediaFont', 'media_font'],
    ['mlDiffusionModel', 'ml_diffusion_model'],
    ['mlLLMModel', 'ml_llm_model'],
    ['mlLLMPersonality', 'ml_llm_personality'],
    ['name', 'name'],
    ['postGallery', 'post_gallery'],
    ['responseDisplay', 'response_display'],
    ['searchProviderImages', 'search_provider_images'],
    ['searchProviderWeb', 'search_provider_web'],
    ['timezone', 'timezone'],
  ];
  for (let [optionKey, apiKey] of communityFields) {
    if (options[optionKey] !== undefined) {
      communityBody[apiKey] = options[optionKey];
    }
  }

  const discordBody: Record<string, unknown> = {};
  const discordFields: Array<[keyof RestOptions.EditGuildSettings, string]> = [
    ['banClean', 'ban_clean'],
    ['disabledLoggerEvents', 'disabled_logger_events'],
    ['moderationDmDisabled', 'moderation_dm_disabled'],
    ['prefixCommandPermissions', 'prefix_command_permissions'],
    ['prefixes', 'prefixes'],
    ['rulesAdminBypass', 'rules_admin_bypass'],
    ['warningsActions', 'warnings_actions'],
    ['warningsAuto', 'warnings_auto'],
    ['warningsAutoExempt', 'warnings_auto_exempt'],
    ['warningsExpire', 'warnings_expire'],
    ['warningsWindow', 'warnings_window'],
  ];
  for (let [optionKey, apiKey] of discordFields) {
    if (options[optionKey] !== undefined) {
      discordBody[apiKey] = options[optionKey];
    }
  }

  const hasCommunityUpdates = Object.keys(communityBody).length > 0;
  const hasDiscordUpdates = Object.keys(discordBody).length > 0;

  let settings = CommunitySettingsStore.getForUpdateById(communityId);
  if (hasCommunityUpdates || !hasDiscordUpdates) {
    const communityData = await raw.patchCommunity(context, communityId, communityBody);
    if (settings) {
      settings.merge(communityData);
    } else {
      settings = new CommunitySettings(communityData);
    }
  }
  if (hasDiscordUpdates) {
    const discordData = await raw.patchCommunityDiscord(context, communityId, discordBody);
    if (settings) {
      settings.mergeDiscordGuild(discordData);
    } else {
      settings = (await CommunitySettingsStore.getOrFetchById(context, communityId)) || new CommunitySettings({
        discord: discordData,
        discord_guild_id: discordData.guild_id || guildId,
        id: communityId,
      });
    }
  }

  if (settings) {
    CommunitySettingsStore.insert(settings);
  }
  return settings!;
}


export async function editTag(
  context: RequestContext,
  tagId: string,
  options: RestOptions.EditTag,
) {
  return raw.editTag(context, tagId, options);
}


export async function editTagsDirectoryTag(
  context: RequestContext,
  tagId: string,
  options: RestOptions.EditTagsDirectoryTag,
) {
  return raw.editTagsDirectoryTag(context, tagId, options);
}


export async function editUser(
  context: RequestContext,
  userId: string,
  options: RestOptions.EditUser,
): Promise<RestResponses.EditUser> {
  const data = await raw.editUser(context, userId, options);
  let user: UserFull;
  const cached = UserStore.getById(userId);
  if (cached) {
    cached.merge(data);
    user = cached;
  } else {
    user = new UserFull(data);
  }
  // a fetch going for it has an older copy now, it mustn't put that back
  UserStore.insert(user);
  return user;
}


export async function createUserWarning(
  context: RequestContext,
  userId: string,
  options: RestOptions.CreateUserWarning,
) {
  return raw.createUserWarning(context, userId, options);
}


// the api publishes the user's update (their `warningsPending` without these), this drops them from the cache right away
export async function acknowledgeUserWarnings(
  context: RequestContext,
  userId: string,
  options: RestOptions.AcknowledgeUserWarnings = {},
) {
  const data = await raw.acknowledgeUserWarnings(context, userId, options);
  const user = UserStore.getById(userId);
  if (user) {
    const ids = options.warningIds && new Set(options.warningIds);
    user.warningsPending = (ids) ? user.warningsPending.filter((x) => !ids.has(x.id)) : [];
  }
  return data;
}


export async function deleteEditorBannedUserRooms(
  context: RequestContext,
  guildId: string,
  userId: string,
) {
  return raw.deleteEditorBannedUserRooms(context, guildId, userId);
}


export async function storeEditorActivityLaunch(
  context: RequestContext,
  instanceId: string,
  options: RestOptions.StoreEditorActivityLaunch,
) {
  return raw.storeEditorActivityLaunch(context, instanceId, options);
}


export async function editUserSettings(
  context: RequestContext,
  discordUserId: string,
  options: RestOptions.EditUserSettings,
) {
  const user = await UserStore.getOrFetch(context as any, discordUserId);
  if (!user) {
    throw new Error(`Unable to resolve user for discord user ${discordUserId}`);
  }
  const data = await raw.editUserSettings(context, user.id, options);
  UserSettingsStore.insert(user.id, data, user.discordId);
  return data;
}


export async function fetchCommandsResponses(
  context: RequestContext,
  options: RestOptions.FetchCommandsResponses = {},
) {
  return raw.fetchCommandsResponses(context, options);
}


export async function fetchCommandsUsage(
  context: RequestContext,
  options: RestOptions.FetchCommandsUsage,
) {
  return raw.fetchCommandsUsage(context, options);
}


export async function fetchFile(
  context: RequestContext,
  fileId: string,
) {
  return raw.fetchFile(context, fileId);
}


export async function fetchFileVanity(
  context: RequestContext,
  vanity: string,
) {
  return raw.fetchFileVanity(context, vanity);
}


export async function fetchCommunityTagsCommands(
  context: RequestContext,
  communityId: string,
) {
  return raw.fetchCommunityTagsCommands(context, communityId);
}


export async function fetchGuildTagsCommands(
  context: RequestContext,
  guildId: string,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityTagsCommands(context, communityId);
}


// stops it if it's queued or running, then deletes it (and its temp file)
export async function deleteJob(
  context: RequestContext,
  jobId: string,
) {
  return raw.deleteJob(context, jobId);
}


export async function fetchJob(
  context: RequestContext,
  jobId: string,
  signal?: AbortSignal,
) {
  return raw.fetchJob(context, jobId, signal);
}


export async function fetchReminders(
  context: RequestContext,
  options: RestOptions.FetchReminders,
) {
  return raw.fetchReminders(context, options);
}


export async function fetchMusicNodes(context: RequestContext) {
  return raw.fetchMusicNodes(context);
}


export async function searchMusic(context: RequestContext, query: string) {
  return raw.searchMusic(context, query);
}


export async function fetchGuildMusic(context: RequestContext, guildId: string) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityMusic(context, communityId);
}


export async function editGuildMusic(context: RequestContext, guildId: string, options: RestOptions.EditGuildMusic) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.editCommunityMusic(context, communityId, options);
}


export async function fetchGuildMusicHistory(
  context: RequestContext,
  guildId: string,
  options: RestOptions.FetchGuildMusicHistory = {},
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityMusicHistory(context, communityId, options);
}


export async function fetchGuildMusicStats(
  context: RequestContext,
  guildId: string,
  options: RestOptions.FetchGuildMusicStats = {},
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityMusicStats(context, communityId, options);
}


export async function deleteGuildMusic(context: RequestContext, guildId: string) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.deleteCommunityMusic(context, communityId);
}


export async function fetchGuildTabletopBoard(context: RequestContext, guildId: string) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityTabletopBoard(context, communityId);
}


export async function postGuildTabletopSfx(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PostGuildTabletopSfx,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.postCommunityTabletopSfx(context, communityId, options);
}


export async function postGuildTabletopMusicNext(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PostGuildTabletopMusicNext,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.postCommunityTabletopMusicNext(context, communityId, options);
}


export async function postGuildTabletopMusicIntensity(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PostGuildTabletopMusicIntensity,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.postCommunityTabletopMusicIntensity(context, communityId, options);
}


export async function postGuildTabletopScene(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PostGuildTabletopScene,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.postCommunityTabletopScene(context, communityId, options);
}


export async function patchGuildTabletopTrack(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PatchGuildTabletopTrack,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.patchCommunityTabletopTrack(context, communityId, options);
}


export async function fetchMusicSessions(context: RequestContext, options: RestOptions.FetchMusicSessions) {
  return raw.fetchMusicSessions(context, options);
}


export async function putGuildMusicSession(context: RequestContext, guildId: string, options: RestOptions.PutGuildMusicSession) {
  return raw.putGuildMusicSession(context, guildId, options);
}


export async function editGuildMusicSession(context: RequestContext, guildId: string, options: RestOptions.EditGuildMusicSession) {
  return raw.editGuildMusicSession(context, guildId, options);
}


export async function editGuildMusicSound(context: RequestContext, guildId: string, options: RestOptions.EditGuildMusicSound) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.editCommunityMusicSound(context, communityId, options);
}


export async function postGuildMusicNext(context: RequestContext, guildId: string, options: RestOptions.PostGuildMusicNext) {
  return raw.postGuildMusicNext(context, guildId, options);
}


export async function deleteGuildMusicSession(context: RequestContext, guildId: string) {
  return raw.deleteGuildMusicSession(context, guildId);
}


export async function putGuildMusicQueue(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PutGuildMusicQueue,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.putCommunityMusicQueue(context, communityId, options);
}


export async function putGuildMusicQueueBatch(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PutGuildMusicQueueBatch,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.putCommunityMusicQueueBatch(context, communityId, options);
}


export async function editGuildMusicQueueItem(
  context: RequestContext,
  guildId: string,
  itemId: string,
  options: RestOptions.EditGuildMusicQueueItem,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.editCommunityMusicQueueItem(context, communityId, itemId, options);
}


export async function deleteGuildMusicQueueItem(context: RequestContext, guildId: string, itemId: string) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.deleteCommunityMusicQueueItem(context, communityId, itemId);
}


export async function deleteGuildMusicQueue(
  context: RequestContext,
  guildId: string,
  options: RestOptions.DeleteGuildMusicQueue = {},
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.deleteCommunityMusicQueue(context, communityId, options);
}


export async function fetchGuildDecoy(context: RequestContext, guildId: string) {
  return raw.fetchGuildDecoy(context, guildId);
}


export async function putGuildDecoy(context: RequestContext, guildId: string, options: RestOptions.PutGuildDecoy) {
  return raw.putGuildDecoy(context, guildId, options);
}


export async function editGuildDecoy(context: RequestContext, guildId: string, options: RestOptions.GuildDecoyFields) {
  return raw.editGuildDecoy(context, guildId, options);
}


export async function deleteGuildDecoy(context: RequestContext, guildId: string, options: RestOptions.DeleteGuildDecoy = {}) {
  return raw.deleteGuildDecoy(context, guildId, options);
}


export async function adoptGuildDecoyNotice(context: RequestContext, guildId: string, userId: string, messageId: string) {
  return raw.adoptGuildDecoyNotice(context, guildId, userId, messageId);
}


export async function putGuildDecoyTrigger(context: RequestContext, guildId: string, channelId: string) {
  return raw.putGuildDecoyTrigger(context, guildId, channelId);
}


export async function fetchDecoys(context: RequestContext, options: RestOptions.FetchDecoys = {}) {
  return raw.fetchDecoys(context, options);
}


export async function fetchSelectedMedia(context: RequestContext) {
  return raw.fetchSelectedMedia(context);
}


export async function putSelectedMedia(context: RequestContext, userId: string, options: RestOptions.PutSelectedMedia) {
  return raw.putSelectedMedia(context, userId, options);
}


export async function deleteSelectedMedia(
  context: RequestContext,
  userId: string,
  options: RestOptions.DeleteSelectedMedia = {},
) {
  return raw.deleteSelectedMedia(context, userId, options);
}


export async function putGuildTimedBans(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PutGuildTimedBans,
) {
  return raw.putGuildTimedBans(context, guildId, options);
}


export async function deleteGuildTimedBan(
  context: RequestContext,
  guildId: string,
  userId: string,
  options: RestOptions.DeleteGuildTimedBan = {},
) {
  return raw.deleteGuildTimedBan(context, guildId, userId, options);
}


export async function postGuildTimedBanLifted(
  context: RequestContext,
  guildId: string,
  userId: string,
  options: RestOptions.PostGuildTimedBanLifted,
) {
  return raw.postGuildTimedBanLifted(context, guildId, userId, options);
}


export async function deleteGuildTimedBans(
  context: RequestContext,
  guildId: string,
  options: RestOptions.DeleteGuildTimedBans,
) {
  return raw.deleteGuildTimedBans(context, guildId, options);
}


export async function fetchGuildTimedBans(
  context: RequestContext,
  guildId: string,
) {
  return raw.fetchGuildTimedBans(context, guildId);
}


export async function putGuildWarnings(
  context: RequestContext,
  guildId: string,
  options: RestOptions.PutGuildWarnings,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.putCommunityWarnings(context, communityId, options);
}


export async function fetchGuildWarnings(
  context: RequestContext,
  guildId: string,
  options: RestOptions.FetchGuildWarnings = {},
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityWarnings(context, communityId, options);
}


export async function deleteGuildWarning(
  context: RequestContext,
  guildId: string,
  warningId: string,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.deleteCommunityWarning(context, communityId, warningId);
}


export async function deleteGuildWarnings(
  context: RequestContext,
  guildId: string,
  options: RestOptions.DeleteGuildWarnings,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.deleteCommunityWarnings(context, communityId, options);
}


export async function createGuildReport(
  context: RequestContext,
  guildId: string,
  options: RestOptions.CreateGuildReport,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.createCommunityReport(context, communityId, options);
}


export async function fetchGuildReports(
  context: RequestContext,
  guildId: string,
  options: RestOptions.FetchGuildReports = {},
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityReports(context, communityId, options);
}


export async function putGuildReportQuote(
  context: RequestContext,
  guildId: string,
  reportId: string,
  options: RestOptions.MediaICreateQuote,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.putCommunityReportQuote(context, communityId, reportId, options);
}


export async function putGuildReportReporterMuted(
  context: RequestContext,
  guildId: string,
  reportId: string,
  options: {muted: boolean, userId: string},
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.putCommunityReportReporterMuted(context, communityId, reportId, options);
}


export async function fetchGameFlag(
  context: RequestContext,
  code: string,
  options: {width?: number} = {},
) {
  return raw.fetchGameFlag(context, code, options);
}


export async function awardGamePoints(
  context: RequestContext,
  options: RestOptions.AwardGamePoints,
) {
  return raw.awardGamePoints(context, options);
}


export async function fetchGamePointsLeaderboard(
  context: RequestContext,
  options: RestOptions.FetchGamePointsLeaderboard,
) {
  return raw.fetchGamePointsLeaderboard(context, options);
}


export async function fetchGamePointsUser(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchGamePointsUser = {},
) {
  return raw.fetchGamePointsUser(context, userId, options);
}


export async function fetchGamePondUser(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchGamePondUser = {},
) {
  return raw.fetchGamePondUser(context, userId, options);
}


export async function postSrdRoll(
  context: RequestContext,
  options: RestOptions.PostSrdRoll,
) {
  return raw.postSrdRoll(context, options);
}


export async function fetchBotUserCharacters(
  context: RequestContext,
  userId: string,
) {
  return raw.fetchBotUserCharacters(context, userId);
}


export async function postBotUserCharacterRoll(
  context: RequestContext,
  userId: string,
  characterId: string,
  options: RestOptions.PostBotCharacterRoll,
) {
  return raw.postBotUserCharacterRoll(context, userId, characterId, options);
}


export async function fetchGuildReportQuote(
  context: RequestContext,
  guildId: string,
  reportId: string,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.fetchCommunityReportQuote(context, communityId, reportId);
}


export async function putGuildReportMember(
  context: RequestContext,
  guildId: string,
  reportId: string,
  options: RestOptions.MediaICreateQuoteMember,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.putCommunityReportMember(context, communityId, reportId, options);
}


export async function createGuildReportMessage(
  context: RequestContext,
  guildId: string,
  reportId: string,
  options: RestOptions.CreateGuildReportMessage,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.createCommunityReportMessage(context, communityId, reportId, options);
}


export async function postGuildReportMessageDelivered(
  context: RequestContext,
  guildId: string,
  reportId: string,
  messageId: string,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.postCommunityReportMessageDelivered(context, communityId, reportId, messageId);
}


export async function fetchGuildReportMessagesUndelivered(context: RequestContext) {
  return raw.fetchGuildReportMessagesUndelivered(context);
}


export async function editGuildReport(
  context: RequestContext,
  guildId: string,
  reportId: string,
  options: RestOptions.EditGuildReport,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.editCommunityReport(context, communityId, reportId, options);
}


export async function editGuildReportLogMessages(
  context: RequestContext,
  guildId: string,
  reportId: string,
  options: RestOptions.EditGuildReportLogMessages,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.editCommunityReportLogMessages(context, communityId, reportId, options);
}


export async function fetchTimedBans(
  context: RequestContext,
  options: RestOptions.FetchTimedBans,
) {
  return raw.fetchTimedBans(context, options);
}


export async function fetchReminderPositional(
  context: RequestContext,
  userId: string,
  position: number | string,
) {
  return raw.fetchReminderPositional(context, userId, position);
}


export async function fetchReports(
  context: RequestContext,
  options: RestOptions.FetchReports = {},
) {
  return raw.fetchReports(context, options);
}


export async function fetchTag(
  context: RequestContext,
  options: RestOptions.FetchTagSearch,
) {
  return raw.fetchTag(context, options);
}


export { fetchTagSpaceContext } from './raw';


export async function fetchTagId(
  context: RequestContext,
  tagId: string,
) {
  return raw.fetchTagId(context, tagId);
}


export async function fetchTagBlobs(
  context: RequestContext,
  tagId: string,
  options: RestOptions.FetchTagBlobs,
) {
  return raw.fetchTagBlobs(context, tagId, options);
}


export async function fetchTagRandom(
  context: RequestContext,
  options: RestOptions.FetchTagSearchRandom = {},
) {
  return raw.fetchTagRandom(context, options);
}


export async function fetchTagStorage(
  context: RequestContext,
  tagId: string,
  options: RestOptions.FetchTagStorage = {},
) {
  return raw.fetchTagStorage(context, tagId, options);
}


export async function fetchTagsDirectory(
  context: RequestContext,
  options: RestOptions.FetchTagsDirectory = {},
) {
  return raw.fetchTagsDirectory(context, options);
}


export async function fetchTags(
  context: RequestContext,
  options: RestOptions.FetchTags = {},
) {
  return raw.fetchTags(context, options);
}


export async function postTagsImport(
  context: RequestContext,
  options: RestOptions.PostTagsImport,
) {
  return raw.postTagsImport(context, options);
}


export async function fetchTagsExport(
  context: RequestContext,
  options: RestOptions.FetchTagsExport & {communityId?: null | string} = {},
) {
  return raw.fetchTagsExport(context, options);
}


export async function fetchTagVariable(
  context: RequestContext,
  tagId: string,
  storageType: number,
  storageId: string,
  options: RestOptions.FetchTagVariable,
) {
  return raw.fetchTagVariable(context, tagId, storageType, storageId, options);
}


export async function fetchTagVariables(
  context: RequestContext,
  tagId: string,
  options: RestOptions.FetchTagVariables,
) {
  return raw.fetchTagVariables(context, tagId, options);
}


export async function fetchUser(
  context: RequestContext,
  userId: string,
): Promise<RestResponses.FetchUser> {
  const data = await raw.fetchUser(context, userId);
  let user: UserFull;
  const cached = UserStore.getById(userId);
  if (cached) {
    cached.merge(data);
    user = cached;
  } else {
    user = new UserFull(data);
  }
  UserStore.insert(user);
  return user;
}


export async function fetchUserReminders(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchUserReminders = {},
) {
  return raw.fetchUserReminders(context, userId, options);
}


export async function fetchUserSettings(
  context: RequestContext,
  userId: string,
) {
  return raw.fetchUserSettings(context, userId);
}


export async function fetchUserTags(
  context: RequestContext,
  userId: string,
  options: RestOptions.FetchUserTags = {},
) {
  return raw.fetchUserTags(context, userId, options);
}


export async function fetchUserTagsCommands(
  context: RequestContext,
  userId: string,
) {
  return raw.fetchUserTagsCommands(context, userId);
}


// the voices of the server it's used in (guild or group dm)
export async function fetchServerVoices(
  context: RequestContext,
) {
  return raw.fetchServerVoices(context);
}


export async function fetchUserVoices(
  context: RequestContext,
  userId: string,
) {
  return raw.fetchUserVoices(context, userId);
}


export async function funAsciiArtFromImage(
  context: RequestContext,
  options: RestOptions.FunAsciiArtFromImage,
) {
  return raw.funAsciiArtFromImage(context, options);
}


export async function funAsciiArtFromText(
  context: RequestContext,
  options: RestOptions.FunAsciiArtFromText,
) {
  return raw.funAsciiArtFromText(context, options);
}


export async function funTextToSpeech(
  context: RequestContext,
  options: RestOptions.FunTextToSpeech,
) {
  return raw.funTextToSpeech(context, options);
}


export async function generateTag(
  context: RequestContext,
  options: RestOptions.GenerateTag,
) {
  return raw.generateTag(context, options);
}


export async function generateTagVoice(
  context: RequestContext,
  options: RestOptions.GenerateTag,
  onVoice: (line: RestResponsesRaw.GenerateTagVoiceLine) => void,
) {
  return raw.generateTagVoice(context, options, onVoice);
}


export async function googleContentVisionLabels(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
) {
  return raw.googleContentVisionLabels(context, options);
}


export async function googleContentVisionOCR(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
) {
  return raw.googleContentVisionOCR(context, options);
}


export async function googleContentVisionSafeSearch(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
) {
  return raw.googleContentVisionSafeSearch(context, options);
}


export async function googleContentVisionWebDetection(
  context: RequestContext,
  options: RestOptions.GoogleContentVisionBase,
) {
  return raw.googleContentVisionWebDetection(context, options);
}


export async function googleTranslate(
  context: RequestContext,
  options: RestOptions.GoogleTranslate,
) {
  return raw.googleTranslate(context, options);
}


export async function mediaACreateFSK(
  context: RequestContext,
  options: RestOptions.MediaACreateFSK,
) {
  return raw.mediaACreateFSK(context, options);
}


export async function mediaACreateSong(
  context: RequestContext,
  options: RestOptions.MediaACreateSong,
) {
  return raw.mediaACreateSong(context, options);
}


export async function mediaACreateSFX(
  context: RequestContext,
  options: RestOptions.MediaACreateSFX,
) {
  return raw.mediaACreateSFX(context, options);
}


export async function mediaACreateMusic(
  context: RequestContext,
  options: RestOptions.MediaACreateMusic,
) {
  return raw.mediaACreateMusic(context, options);
}


export async function mediaAIVManipulationADHD(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationADHD,
) {
  return raw.mediaAIVManipulationADHD(context, options);
}


export async function mediaAIVManipulationAndroid(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAndroid,
) {
  return raw.mediaAIVManipulationAndroid(context, options);
}


export async function mediaAIVManipulationAudioPutConcat(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioPutBase,
) {
  return raw.mediaAIVManipulationAudioPutConcat(context, options);
}


export async function mediaAIVManipulationAudioPutMix(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioPutBase,
) {
  return raw.mediaAIVManipulationAudioPutMix(context, options);
}


export async function mediaAIVManipulationAudioPutReplace(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioPutBase,
) {
  return raw.mediaAIVManipulationAudioPutReplace(context, options);
}


export async function mediaAIVManipulationConcat(
  context: RequestContext,
  options: RestOptions.MediaBaseOptionsMultiple,
) {
  return raw.mediaAIVManipulationConcat(context, options);
}


export async function mediaAIVManipulationConvert(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationConvert,
) {
  return raw.mediaAIVManipulationConvert(context, options);
}


export async function mediaAIVManipulationFadeIn(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationFadeIn,
) {
  return raw.mediaAIVManipulationFadeIn(context, options);
}


export async function mediaAIVManipulationFadeOut(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationFadeOut,
) {
  return raw.mediaAIVManipulationFadeOut(context, options);
}


export async function mediaAIVManipulationExtractMedia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAIVManipulationExtractMedia(context, options);
}


export async function mediaAIVManipulationInterpolate(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationInterpolate,
) {
  return raw.mediaAIVManipulationInterpolate(context, options);
}


export async function mediaAIVManipulationJoin(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationJoin,
) {
  return raw.mediaAIVManipulationJoin(context, options);
}


export async function mediaAIVManipulationKine(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationKine,
) {
  return raw.mediaAIVManipulationKine(context, options);
}


export async function mediaAIVManipulationOverlay(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationOverlay,
) {
  return raw.mediaAIVManipulationOverlay(context, options);
}


export async function mediaAIVManipulationReverse(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationReverse,
) {
  return raw.mediaAIVManipulationReverse(context, options);
}


export async function mediaAIVManipulationSeeSaw(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAIVManipulationSeeSaw(context, options);
}


export async function mediaAIVManipulationShuffle(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationShuffle,
) {
  return raw.mediaAIVManipulationShuffle(context, options);
}


export async function mediaAIVManipulationSnip(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationSnip,
) {
  return raw.mediaAIVManipulationSnip(context, options);
}


export async function mediaAIVManipulationSpeed(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationSpeed,
) {
  return raw.mediaAIVManipulationSpeed(context, options);
}


export async function mediaAIVManipulationVeg(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationVeg,
) {
  return raw.mediaAIVManipulationVeg(context, options);
}


export async function mediaAIVManipulationVep(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationVep,
) {
  return raw.mediaAIVManipulationVep(context, options);
}


export async function mediaAIVManipulationWlmp(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationWlmp,
) {
  return raw.mediaAIVManipulationWlmp(context, options);
}


export async function mediaAIVToolsAnalyze(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAIVToolsAnalyze(context, options);
}


export async function mediaAIVToolsExif(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAIVToolsExif(context, options);
}


export async function mediaAVManipulationAudioAutotune(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioAutotune,
) {
  return raw.mediaAVManipulationAudioAutotune(context, options);
}


export async function mediaAVManipulationAudioBitcrush(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioBitcrush,
) {
  return raw.mediaAVManipulationAudioBitcrush(context, options);
}


export async function mediaAVManipulationAudioBoostBass(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAVManipulationAudioBoostBass(context, options);
}


export async function mediaAVManipulationAudioChannelsCombine(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAVManipulationAudioChannelsCombine(context, options);
}


export async function mediaAVManipulationAudioChannelsInvert(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAVManipulationAudioChannelsInvert(context, options);
}


export async function mediaAVManipulationAudioChorus(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioChorus,
) {
  return raw.mediaAVManipulationAudioChorus(context, options);
}


export async function mediaAVManipulationAudioCompress(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioCompress,
) {
  return raw.mediaAVManipulationAudioCompress(context, options);
}


export async function mediaAVManipulationAudioDestroy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAVManipulationAudioDestroy(context, options);
}


export async function mediaAVManipulationAudioDistortion(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioDistortion,
) {
  return raw.mediaAVManipulationAudioDistortion(context, options);
}


export async function mediaAVManipulationAudioEqualizer(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioEqualizer,
) {
  return raw.mediaAVManipulationAudioEqualizer(context, options);
}


export async function mediaAVManipulationAudioFlanger(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioFlanger,
) {
  return raw.mediaAVManipulationAudioFlanger(context, options);
}


export async function mediaAVManipulationAudioGapper(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioGapper,
) {
  return raw.mediaAVManipulationAudioGapper(context, options);
}


export async function mediaAVManipulationAudioVocoder(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVocoder,
) {
  return raw.mediaAVManipulationAudioVocoder(context, options);
}


export async function mediaAVManipulationAudioVocoderMelody(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVocoderMelody,
) {
  return raw.mediaAVManipulationAudioVocoderMelody(context, options);
}


export async function mediaAVManipulationAudioMultiPitch(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioMultiPitch,
) {
  return raw.mediaAVManipulationAudioMultiPitch(context, options);
}


export async function mediaAVManipulationAudioNormalize(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioNormalize,
) {
  return raw.mediaAVManipulationAudioNormalize(context, options);
}


export async function mediaAVManipulationAudioPaulstretch(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioPaulstretch,
) {
  return raw.mediaAVManipulationAudioPaulstretch(context, options);
}


export async function mediaAVManipulationAudioPingPong(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioPingPong,
) {
  return raw.mediaAVManipulationAudioPingPong(context, options);
}


export async function mediaAVManipulationAudioPitch(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioPitch,
) {
  return raw.mediaAVManipulationAudioPitch(context, options);
}


export async function mediaAVManipulationAudioDelay(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioDelay,
) {
  return raw.mediaAVManipulationAudioDelay(context, options);
}


export async function mediaAVManipulationAudioReverb(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioReverb,
) {
  return raw.mediaAVManipulationAudioReverb(context, options);
}


export async function mediaAVManipulationAudioReverse(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaAVManipulationAudioReverse(context, options);
}


export async function mediaAVManipulationAudioSentenceMix(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioSentenceMix,
) {
  return raw.mediaAVManipulationAudioSentenceMix(context, options);
}


export async function mediaAVManipulationAudioTremolo(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioTremolo,
) {
  return raw.mediaAVManipulationAudioTremolo(context, options);
}


export async function mediaAVManipulationAudioVibrato(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVibrato,
) {
  return raw.mediaAVManipulationAudioVibrato(context, options);
}


export async function mediaAVManipulationAudioVolume(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioVolume,
) {
  return raw.mediaAVManipulationAudioVolume(context, options);
}


export async function mediaAVManipulationAudioWahWah(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationAudioWahWah,
) {
  return raw.mediaAVManipulationAudioWahWah(context, options);
}


export async function mediaAVManipulationSetBitRate(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationSetBitRate,
) {
  return raw.mediaAVManipulationSetBitRate(context, options);
}


export async function mediaAVManipulationStammer(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationStammer,
) {
  return raw.mediaAVManipulationStammer(context, options);
}


export async function mediaAVManipulationWaveform(
  context: RequestContext,
  options: RestOptions.MediaAVManipulationWaveform,
) {
  return raw.mediaAVManipulationWaveform(context, options);
}


export async function mediaAVToolsAudioToImage(
  context: RequestContext,
  options: RestOptions.MediaAVToolsAudioToImage,
) {
  return raw.mediaAVToolsAudioToImage(context, options);
}


export async function mediaAVToolsAutoSubtitle(
  context: RequestContext,
  options: RestOptions.MediaAVToolsAutoSubtitle,
) {
  return raw.mediaAVToolsAutoSubtitle(context, options);
}


export async function mediaAVToolsExtractAudio(
  context: RequestContext,
  options: RestOptions.MediaAVToolsExtractAudio,
) {
  return raw.mediaAVToolsExtractAudio(context, options);
}


export async function mediaAVToolsFSKDecode(
  context: RequestContext,
  options: RestOptions.MediaAVToolsFSKDecode,
) {
  return raw.mediaAVToolsFSKDecode(context, options);
}


export async function mediaAVToolsIdentify(
  context: RequestContext,
  options: RestOptions.MediaAVToolsIdentify,
) {
  return raw.mediaAVToolsIdentify(context, options);
}


export async function mediaAVToolsTranscribe(
  context: RequestContext,
  options: RestOptions.MediaAVToolsTranscribe,
) {
  return raw.mediaAVToolsTranscribe(context, options);
}


export async function mediaICreateBsod(
  context: RequestContext,
  options: RestOptions.MediaICreateBsod,
) {
  return raw.mediaICreateBsod(context, options);
}


export async function mediaICreateBsodStopCodes(
  context: RequestContext,
  options: RestOptions.MediaICreateBsodStopCodes,
) {
  return raw.mediaICreateBsodStopCodes(context, options);
}


export async function mediaICreateHacker(
  context: RequestContext,
  options: RestOptions.MediaICreateHacker,
) {
  return raw.mediaICreateHacker(context, options);
}


export async function mediaICreateWinError(
  context: RequestContext,
  options: RestOptions.MediaICreateWinError,
) {
  return raw.mediaICreateWinError(context, options);
}


export async function mediaICreateWinErrorIcons(
  context: RequestContext,
  options: RestOptions.MediaICreateWinErrorIcons,
) {
  return raw.mediaICreateWinErrorIcons(context, options);
}


export async function mediaICreatePresidential(
  context: RequestContext,
  options: RestOptions.MediaICreatePresidential,
) {
  return raw.mediaICreatePresidential(context, options);
}


export async function mediaICreateRealfact(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
) {
  return raw.mediaICreateRealfact(context, options);
}


export async function mediaICreateRetrowave(
  context: RequestContext,
  options: RestOptions.MediaICreateRetrowave,
) {
  return raw.mediaICreateRetrowave(context, options);
}


export async function mediaICreateEinstein(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
) {
  return raw.mediaICreateEinstein(context, options);
}


export async function mediaICreateYacht(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
) {
  return raw.mediaICreateYacht(context, options);
}


export async function mediaICreateFoggyWindow(
  context: RequestContext,
  options: RestOptions.MediaICreateFoggyWindow,
) {
  return raw.mediaICreateFoggyWindow(context, options);
}


export async function mediaICreateNeon(
  context: RequestContext,
  options: RestOptions.MediaICreateTextLines,
) {
  return raw.mediaICreateNeon(context, options);
}


export async function mediaICreateSnowWriting(
  context: RequestContext,
  options: RestOptions.MediaICreateTextLines,
) {
  return raw.mediaICreateSnowWriting(context, options);
}


export async function mediaICreateSoup(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
) {
  return raw.mediaICreateSoup(context, options);
}


export async function mediaICreateTreeCarving(
  context: RequestContext,
  options: RestOptions.MediaICreateTextLines,
) {
  return raw.mediaICreateTreeCarving(context, options);
}


export async function mediaICreateWoodenSign(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
) {
  return raw.mediaICreateWoodenSign(context, options);
}


export async function mediaICreateLucia(
  context: RequestContext,
  options: RestOptions.MediaICreateLucia,
) {
  return raw.mediaICreateLucia(context, options);
}


export async function mediaICreateLuciaPortrait(
  context: RequestContext,
  options: RestOptions.MediaICreateLuciaPortrait,
) {
  return raw.mediaICreateLuciaPortrait(context, options);
}


export async function mediaICreateSonic(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
) {
  return raw.mediaICreateSonic(context, options);
}


export async function mediaICreateThonkify(
  context: RequestContext,
  options: RestOptions.MediaICreateText,
) {
  return raw.mediaICreateThonkify(context, options);
}


export async function mediaICreateQuote(
  context: RequestContext,
  options: RestOptions.MediaICreateQuote,
) {
  return raw.mediaICreateQuote(context, options);
}


export async function mediaICreatePostUrl(
  context: RequestContext,
  options: RestOptions.MediaICreatePostUrl,
) {
  return raw.mediaICreatePostUrl(context, options);
}


export async function mediaICreateBluesky(
  context: RequestContext,
  options: RestOptions.MediaICreateBluesky,
) {
  return raw.mediaICreateBluesky(context, options);
}


export async function mediaICreateInstagram(
  context: RequestContext,
  options: RestOptions.MediaICreateInstagram,
) {
  return raw.mediaICreateInstagram(context, options);
}


export async function mediaICreateLinkedin(
  context: RequestContext,
  options: RestOptions.MediaICreateLinkedin,
) {
  return raw.mediaICreateLinkedin(context, options);
}


export async function mediaICreateGreentext(
  context: RequestContext,
  options: RestOptions.MediaICreateGreentext,
) {
  return raw.mediaICreateGreentext(context, options);
}


export async function mediaICreateTwitch(
  context: RequestContext,
  options: RestOptions.MediaICreateTwitch,
) {
  return raw.mediaICreateTwitch(context, options);
}


export async function mediaICreatePostAccounts(
  context: RequestContext,
  options: RestOptions.MediaICreatePostAccounts,
) {
  return raw.mediaICreatePostAccounts(context, options);
}


export async function mediaICreatePostGames(
  context: RequestContext,
  options: RestOptions.MediaICreatePostGames,
) {
  return raw.mediaICreatePostGames(context, options);
}


export async function mediaICreateSteamReview(
  context: RequestContext,
  options: RestOptions.MediaICreateSteamReview,
) {
  return raw.mediaICreateSteamReview(context, options);
}


export async function mediaICreateTruth(
  context: RequestContext,
  options: RestOptions.MediaICreateTruth,
) {
  return raw.mediaICreateTruth(context, options);
}


export async function mediaICreateThreads(
  context: RequestContext,
  options: RestOptions.MediaICreateThreads,
) {
  return raw.mediaICreateThreads(context, options);
}


export async function mediaICreateMastodon(
  context: RequestContext,
  options: RestOptions.MediaICreateMastodon,
) {
  return raw.mediaICreateMastodon(context, options);
}


export async function mediaICreateTweet(
  context: RequestContext,
  options: RestOptions.MediaICreateTweet,
) {
  return raw.mediaICreateTweet(context, options);
}


export async function mediaICreateYoutubeComment(
  context: RequestContext,
  options: RestOptions.MediaICreateYoutubeComment,
) {
  return raw.mediaICreateYoutubeComment(context, options);
}


export async function mediaICreateTikTok(
  context: RequestContext,
  options: RestOptions.MediaICreateTikTok,
) {
  return raw.mediaICreateTikTok(context, options);
}


export async function mediaICreateFacebook(
  context: RequestContext,
  options: RestOptions.MediaICreateFacebook,
) {
  return raw.mediaICreateFacebook(context, options);
}


export async function mediaICreateReddit(
  context: RequestContext,
  options: RestOptions.MediaICreateReddit,
) {
  return raw.mediaICreateReddit(context, options);
}


export async function mediaICreateTombstone(
  context: RequestContext,
  options: RestOptions.MediaICreateTombstone,
) {
  return raw.mediaICreateTombstone(context, options);
}


export async function mediaICreateWordcloud(
  context: RequestContext,
  options: RestOptions.MediaICreateWordcloud,
) {
  return raw.mediaICreateWordcloud(context, options);
}


export async function mediaICreateWordcloudBackground(
  context: RequestContext,
  options: RestOptions.MediaICreateWordcloudBackground,
) {
  return raw.mediaICreateWordcloudBackground(context, options);
}


export async function mediaIVManipulationAcid(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAcid,
) {
  return raw.mediaIVManipulationAcid(context, options);
}


export async function mediaIVManipulationArtistic(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationArtistic(context, options);
}


export async function mediaIVManipulationAscii(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAscii,
) {
  return raw.mediaIVManipulationAscii(context, options);
}


export async function mediaIVManipulationBackgroundRemove(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBackgroundRemoveOptions,
) {
  return raw.mediaIVManipulationBackgroundRemove(context, options);
}


export async function mediaIVManipulationColorRemove(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationColorRemove,
) {
  return raw.mediaIVManipulationColorRemove(context, options);
}


export async function mediaIVManipulationBill(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationBill(context, options);
}


export async function mediaIVManipulationBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBlur,
) {
  return raw.mediaIVManipulationBlur(context, options);
}


export async function mediaIVManipulationBlurple(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationBlurple(context, options);
}


export async function mediaIVManipulationBounce(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBounce,
) {
  return raw.mediaIVManipulationBounce(context, options);
}


export async function mediaIVManipulationBurn(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationBurn(context, options);
}


export async function mediaIVManipulationCaption(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCaption,
) {
  return raw.mediaIVManipulationCaption(context, options);
}


export async function mediaIVManipulationCartoon(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCartoon,
) {
  return raw.mediaIVManipulationCartoon(context, options);
}


export async function mediaIVManipulationCharcoal(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCharcoal,
) {
  return raw.mediaIVManipulationCharcoal(context, options);
}


export async function mediaIVManipulationCharcoalAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCharcoal,
) {
  return raw.mediaIVManipulationCharcoalAnimated(context, options);
}


export async function mediaIVManipulationCircle(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCircle,
) {
  return raw.mediaIVManipulationCircle(context, options);
}


export async function mediaIVManipulationCrop(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCrop,
) {
  return raw.mediaIVManipulationCrop(context, options);
}


export async function mediaIVManipulationCropAuto(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCropAuto,
) {
  return raw.mediaIVManipulationCropAuto(context, options);
}


export async function mediaIVManipulationCropCircle(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationCropCircle(context, options);
}


export async function mediaIVManipulationCropFace(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCropFace,
) {
  return raw.mediaIVManipulationCropFace(context, options);
}


export async function mediaIVManipulationCropTriangle(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationCropTriangle(context, options);
}


export async function mediaIVManipulationCropTwitterHex(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationCropTwitterHex(context, options);
}


export async function mediaIVManipulationDance(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDance,
) {
  return raw.mediaIVManipulationDance(context, options);
}


export async function mediaIVManipulationDatamosh(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDatamosh,
) {
  return raw.mediaIVManipulationDatamosh(context, options);
}


export async function mediaIVManipulationDeepfry(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDeepfry,
) {
  return raw.mediaIVManipulationDeepfry(context, options);
}


export async function mediaIVManipulationDemotivate(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDemotivate,
) {
  return raw.mediaIVManipulationDemotivate(context, options);
}


export async function mediaIVManipulationDerain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationDerain(context, options);
}


export async function mediaIVManipulationDetunnel(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTunnel,
) {
  return raw.mediaIVManipulationDetunnel(context, options);
}


export async function mediaIVManipulationDice(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDice,
) {
  return raw.mediaIVManipulationDice(context, options);
}


export async function mediaIVManipulationDistort(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDistort,
) {
  return raw.mediaIVManipulationDistort(context, options);
}


export async function mediaIVManipulationDrawFaces(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationDrawFaces(context, options);
}


export async function mediaIVManipulationDrawObjects(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationDrawObjects(context, options);
}


export async function mediaIVManipulationEdgeDetect(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEdgeDetect,
) {
  return raw.mediaIVManipulationEdgeDetect(context, options);
}


export async function mediaIVManipulationEmboss(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEmboss,
) {
  return raw.mediaIVManipulationEmboss(context, options);
}


export async function mediaIVManipulationEmojiMosaic(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEmojiMosaic,
) {
  return raw.mediaIVManipulationEmojiMosaic(context, options);
}


export async function mediaIVManipulationExo(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationExo,
) {
  return raw.mediaIVManipulationExo(context, options);
}


export async function mediaIVManipulationExplode(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationExplode,
) {
  return raw.mediaIVManipulationExplode(context, options);
}


export async function mediaIVManipulationExplodeAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationExplode,
) {
  return raw.mediaIVManipulationExplodeAnimated(context, options);
}


export async function mediaIVManipulationEyes(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationEyes,
) {
  return raw.mediaIVManipulationEyes(context, options);
}


export async function mediaIVManipulationFaceAbove(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceAbove,
) {
  return raw.mediaIVManipulationFaceAbove(context, options);
}


export async function mediaIVManipulationFaceAlien(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
) {
  return raw.mediaIVManipulationFaceAlien(context, options);
}


export async function mediaIVManipulationFaceAnime(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceAnime,
) {
  return raw.mediaIVManipulationFaceAnime(context, options);
}


export async function mediaIVManipulationFaceClown(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
) {
  return raw.mediaIVManipulationFaceClown(context, options);
}


export async function mediaIVManipulationDepth(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepth,
) {
  return raw.mediaIVManipulationDepth(context, options);
}


export async function mediaIVManipulationDepthBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepthBlur,
) {
  return raw.mediaIVManipulationDepthBlur(context, options);
}


export async function mediaIVManipulationDepthParallax(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepthParallax,
) {
  return raw.mediaIVManipulationDepthParallax(context, options);
}


export async function mediaIVManipulationDepthStereo(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationDepthStereo,
) {
  return raw.mediaIVManipulationDepthStereo(context, options);
}


export async function mediaIVManipulationFaceCutout(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceCutout,
) {
  return raw.mediaIVManipulationFaceCutout(context, options);
}


export async function mediaIVManipulationFaceFat(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFat,
) {
  return raw.mediaIVManipulationFaceFat(context, options);
}


export async function mediaIVManipulationFaceForehead(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceForehead,
) {
  return raw.mediaIVManipulationFaceForehead(context, options);
}


export async function mediaIVManipulationFaceFeaturesExpressionMood(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFeaturesExpressionMood,
) {
  return raw.mediaIVManipulationFaceFeaturesExpressionMood(context, options);
}


export async function mediaIVManipulationFaceFeaturesSwap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFeaturesSwap,
) {
  return raw.mediaIVManipulationFaceFeaturesSwap(context, options);
}


export async function mediaIVManipulationFaceBigHead(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceBigHead,
) {
  return raw.mediaIVManipulationFaceBigHead(context, options);
}


export async function mediaIVManipulationFaceFilter(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceFilter,
) {
  return raw.mediaIVManipulationFaceFilter(context, options);
}


export async function mediaIVManipulationFaceHalloweenHat(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceHalloweenHat,
) {
  return raw.mediaIVManipulationFaceHalloweenHat(context, options);
}


export async function mediaIVManipulationFaceJoy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationFaceJoy(context, options);
}


export async function mediaIVManipulationFaceKnight(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
) {
  return raw.mediaIVManipulationFaceKnight(context, options);
}


export async function mediaIVManipulationFaceLenin(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationFaceLenin(context, options);
}


export async function mediaIVManipulationFaceMonaLisa(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
) {
  return raw.mediaIVManipulationFaceMonaLisa(context, options);
}


export async function mediaIVManipulationFaceMountRushmore(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFace,
) {
  return raw.mediaIVManipulationFaceMountRushmore(context, options);
}


export async function mediaIVManipulationFaceSwap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwap,
) {
  return raw.mediaIVManipulationFaceSwap(context, options);
}


export async function mediaIVManipulationFaceSwapBuscemi(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwapPreset,
) {
  return raw.mediaIVManipulationFaceSwapBuscemi(context, options);
}


export async function mediaIVManipulationFaceSwapChad(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwapPreset,
) {
  return raw.mediaIVManipulationFaceSwapChad(context, options);
}


export async function mediaIVManipulationFaceSwapKirk(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceSwapPreset,
) {
  return raw.mediaIVManipulationFaceSwapKirk(context, options);
}


export async function mediaIVManipulationFaceXmasCap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationFaceXmasCap,
) {
  return raw.mediaIVManipulationFaceXmasCap(context, options);
}


export async function mediaIVManipulationFisheye(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationFisheye(context, options);
}


export async function mediaIVManipulationFlash(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
) {
  return raw.mediaIVManipulationFlash(context, options);
}


export async function mediaIVManipulationFlip(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationFlip(context, options);
}


export async function mediaIVManipulationFlop(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationFlop(context, options);
}


export async function mediaIVManipulationGiggles(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationGiggles(context, options);
}


export async function mediaIVManipulationGlass(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationGlass(context, options);
}


export async function mediaIVManipulationGlitch(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlitch,
) {
  return raw.mediaIVManipulationGlitch(context, options);
}


export async function mediaIVManipulationGlitchAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlitch,
) {
  return raw.mediaIVManipulationGlitchAnimated(context, options);
}


export async function mediaIVManipulationGlobe(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlobe,
) {
  return raw.mediaIVManipulationGlobe(context, options);
}


export async function mediaIVManipulationGlow(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGlow,
) {
  return raw.mediaIVManipulationGlow(context, options);
}


export async function mediaIVManipulationGold(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationGold(context, options);
}


export async function mediaIVManipulationGradientMap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGradientMap,
) {
  return raw.mediaIVManipulationGradientMap(context, options);
}


export async function mediaIVManipulationGrain(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationGrain,
) {
  return raw.mediaIVManipulationGrain(context, options);
}


export async function mediaIVManipulationGrayscale(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationGrayscale(context, options);
}


export async function mediaIVManipulationHidden(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHidden,
) {
  return raw.mediaIVManipulationHidden(context, options);
}


export async function mediaIVManipulationHueCurveRGBA(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueCurveRGBA,
) {
  return raw.mediaIVManipulationHueCurveRGBA(context, options);
}


export async function mediaIVManipulationHueShiftCCS(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftCCS,
) {
  return raw.mediaIVManipulationHueShiftCCS(context, options);
}


export async function mediaIVManipulationHueShiftYIQ(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftYIQ,
) {
  return raw.mediaIVManipulationHueShiftYIQ(context, options);
}


export async function mediaIVManipulationHueShiftHSL(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftHSL,
) {
  return raw.mediaIVManipulationHueShiftHSL(context, options);
}


export async function mediaIVManipulationHueShiftHSV(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftHSV,
) {
  return raw.mediaIVManipulationHueShiftHSV(context, options);
}


export async function mediaIVManipulationHueShiftHSVFFMPEG(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftHSV,
) {
  return raw.mediaIVManipulationHueShiftHSVFFMPEG(context, options);
}


export async function mediaIVManipulationHueShiftRGB(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationHueShiftRGB,
) {
  return raw.mediaIVManipulationHueShiftRGB(context, options);
}


export async function mediaIVManipulationImplode(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationImplode,
) {
  return raw.mediaIVManipulationImplode(context, options);
}


export async function mediaIVManipulationImplodeAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationImplode,
) {
  return raw.mediaIVManipulationImplodeAnimated(context, options);
}


export async function mediaIVManipulationInOut(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
) {
  return raw.mediaIVManipulationInOut(context, options);
}


export async function mediaIVManipulationInstantCamera(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationInstantCamera,
) {
  return raw.mediaIVManipulationInstantCamera(context, options);
}


export async function mediaIVManipulationInvert(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationInvert(context, options);
}


export async function mediaIVManipulationInvertLAB(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationInvertLAB,
) {
  return raw.mediaIVManipulationInvertLAB(context, options);
}


export async function mediaIVManipulationInvertRGBA(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationInvertRGBA,
) {
  return raw.mediaIVManipulationInvertRGBA(context, options);
}


export async function mediaIVManipulationJPEG(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationJPEG,
) {
  return raw.mediaIVManipulationJPEG(context, options);
}


export async function mediaIVManipulationLabelsAnalysis(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLabelsAnalysis(context, options);
}


export async function mediaIVManipulationLabelsExcuse(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLabelsExcuse(context, options);
}


export async function mediaIVManipulationLabelsIFunny(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLabelsIFunny(context, options);
}


export async function mediaIVManipulationLabelsKirby(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLabelsKirby(context, options);
}


export async function mediaIVManipulationLabelsPerfection(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLabelsPerfection(context, options);
}


export async function mediaIVManipulationLabelsTriggered2(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLabelsTriggered2(context, options);
}


export async function mediaIVManipulationLabelsTriggered3(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLabelsTriggered3(context, options);
}


export async function mediaIVManipulationLatte(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLatte(context, options);
}


export async function mediaIVManipulationLayer(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationLayer(context, options);
}


export async function mediaIVManipulationLegofy(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationLegofy,
) {
  return raw.mediaIVManipulationLegofy(context, options);
}


export async function mediaIVManipulationLightRays(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationLightRays,
) {
  return raw.mediaIVManipulationLightRays(context, options);
}


export async function mediaIVManipulationLUT(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationLUT,
) {
  return raw.mediaIVManipulationLUT(context, options);
}


export async function mediaIVManipulationMagik(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMagik,
) {
  return raw.mediaIVManipulationMagik(context, options);
}


export async function mediaIVManipulationMagikAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMagikAnimated,
) {
  return raw.mediaIVManipulationMagikAnimated(context, options);
}


export async function mediaIVManipulationMandalaScope(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMandalaScope,
) {
  return raw.mediaIVManipulationMandalaScope(context, options);
}


export async function mediaIVManipulationMeme(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMeme,
) {
  return raw.mediaIVManipulationMeme(context, options);
}


export async function mediaIVManipulationMirrorBottom(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
) {
  return raw.mediaIVManipulationMirrorBottom(context, options);
}


export async function mediaIVManipulationMirrorLeft(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
) {
  return raw.mediaIVManipulationMirrorLeft(context, options);
}


export async function mediaIVManipulationMirrorRight(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
) {
  return raw.mediaIVManipulationMirrorRight(context, options);
}


export async function mediaIVManipulationMirrorTop(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMirror,
) {
  return raw.mediaIVManipulationMirrorTop(context, options);
}


export async function mediaIVManipulationMitosis(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMitosis,
) {
  return raw.mediaIVManipulationMitosis(context, options);
}


export async function mediaIVManipulationMotionBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMotionBlur,
) {
  return raw.mediaIVManipulationMotionBlur(context, options);
}


export async function mediaIVManipulationMultiply(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationMultiply,
) {
  return raw.mediaIVManipulationMultiply(context, options);
}


export async function mediaIVManipulationMuseum(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationMuseum(context, options);
}


export async function mediaIVManipulationOffset(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOffset,
) {
  return raw.mediaIVManipulationOffset(context, options);
}


export async function mediaIVManipulationOldTV(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOldTV,
) {
  return raw.mediaIVManipulationOldTV(context, options);
}


export async function mediaIVManipulationOrb(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOrb,
) {
  return raw.mediaIVManipulationOrb(context, options);
}


export async function mediaIVManipulationOutIn(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
) {
  return raw.mediaIVManipulationOutIn(context, options);
}


export async function mediaIVManipulationOverlay9Gag(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlay9Gag(context, options);
}


export async function mediaIVManipulationOverlayAchievement(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayAchievement,
) {
  return raw.mediaIVManipulationOverlayAchievement(context, options);
}


export async function mediaIVManipulationOverlayAdidas(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayAdidas(context, options);
}


export async function mediaIVManipulationOverlayBandicam(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayBandicam(context, options);
}


export async function mediaIVManipulationOverlayBinoculars(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayBinoculars(context, options);
}


export async function mediaIVManipulationOverlayBlackPanther(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayBlackPanther(context, options);
}


export async function mediaIVManipulationOverlayBrazzers(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayBrazzers(context, options);
}


export async function mediaIVManipulationOverlayCoolGuy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayCoolGuy(context, options);
}


export async function mediaIVManipulationOverlayDork(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayDork(context, options);
}


export async function mediaIVManipulationOverlayFace(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayFace,
) {
  return raw.mediaIVManipulationOverlayFace(context, options);
}


export async function mediaIVManipulationOverlayFlagAfghanistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAfghanistan(context, options);
}


export async function mediaIVManipulationOverlayFlagAlbania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAlbania(context, options);
}


export async function mediaIVManipulationOverlayFlagAlgeria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAlgeria(context, options);
}


export async function mediaIVManipulationOverlayFlagAndorra(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAndorra(context, options);
}


export async function mediaIVManipulationOverlayFlagAngola(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAngola(context, options);
}


export async function mediaIVManipulationOverlayFlagAntigua(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAntigua(context, options);
}


export async function mediaIVManipulationOverlayFlagArgentina(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagArgentina(context, options);
}


export async function mediaIVManipulationOverlayFlagArmenia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagArmenia(context, options);
}


export async function mediaIVManipulationOverlayFlagAsexual(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAsexual(context, options);
}


export async function mediaIVManipulationOverlayFlagAustralia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAustralia(context, options);
}


export async function mediaIVManipulationOverlayFlagAustria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAustria(context, options);
}


export async function mediaIVManipulationOverlayFlagAzerbaijan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagAzerbaijan(context, options);
}


export async function mediaIVManipulationOverlayFlagBahamas(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBahamas(context, options);
}


export async function mediaIVManipulationOverlayFlagBahrain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBahrain(context, options);
}


export async function mediaIVManipulationOverlayFlagBangladesh(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBangladesh(context, options);
}


export async function mediaIVManipulationOverlayFlagBarbados(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBarbados(context, options);
}


export async function mediaIVManipulationOverlayFlagBelarus(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBelarus(context, options);
}


export async function mediaIVManipulationOverlayFlagBelgium(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBelgium(context, options);
}


export async function mediaIVManipulationOverlayFlagBelize(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBelize(context, options);
}


export async function mediaIVManipulationOverlayFlagBenin(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBenin(context, options);
}


export async function mediaIVManipulationOverlayFlagBhutan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBhutan(context, options);
}


export async function mediaIVManipulationOverlayFlagBisexual(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBisexual(context, options);
}


export async function mediaIVManipulationOverlayFlagBolivia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBolivia(context, options);
}


export async function mediaIVManipulationOverlayFlagBosnia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBosnia(context, options);
}


export async function mediaIVManipulationOverlayFlagBotswana(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBotswana(context, options);
}


export async function mediaIVManipulationOverlayFlagBrazil(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBrazil(context, options);
}


export async function mediaIVManipulationOverlayFlagBrunei(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBrunei(context, options);
}


export async function mediaIVManipulationOverlayFlagBulgaria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBulgaria(context, options);
}


export async function mediaIVManipulationOverlayFlagBurkinaFaso(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBurkinaFaso(context, options);
}


export async function mediaIVManipulationOverlayFlagBurundi(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagBurundi(context, options);
}


export async function mediaIVManipulationOverlayFlagCambodia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCambodia(context, options);
}


export async function mediaIVManipulationOverlayFlagCameroon(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCameroon(context, options);
}


export async function mediaIVManipulationOverlayFlagCanada(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCanada(context, options);
}


export async function mediaIVManipulationOverlayFlagCapeVerde(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCapeVerde(context, options);
}


export async function mediaIVManipulationOverlayFlagCentralAfricanRepublic(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCentralAfricanRepublic(context, options);
}


export async function mediaIVManipulationOverlayFlagChad(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagChad(context, options);
}


export async function mediaIVManipulationOverlayFlagChile(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagChile(context, options);
}


export async function mediaIVManipulationOverlayFlagChina(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagChina(context, options);
}


export async function mediaIVManipulationOverlayFlagColombia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagColombia(context, options);
}


export async function mediaIVManipulationOverlayFlagComoros(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagComoros(context, options);
}


export async function mediaIVManipulationOverlayFlagCongo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCongo(context, options);
}


export async function mediaIVManipulationOverlayFlagCostaRica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCostaRica(context, options);
}


export async function mediaIVManipulationOverlayFlagCroatia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCroatia(context, options);
}


export async function mediaIVManipulationOverlayFlagCuba(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCuba(context, options);
}


export async function mediaIVManipulationOverlayFlagCyprus(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCyprus(context, options);
}


export async function mediaIVManipulationOverlayFlagCzechia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagCzechia(context, options);
}


export async function mediaIVManipulationOverlayFlagDenmark(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagDenmark(context, options);
}


export async function mediaIVManipulationOverlayFlagDjibouti(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagDjibouti(context, options);
}


export async function mediaIVManipulationOverlayFlagDominica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagDominica(context, options);
}


export async function mediaIVManipulationOverlayFlagDominicanRepublic(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagDominicanRepublic(context, options);
}


export async function mediaIVManipulationOverlayFlagDRCongo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagDRCongo(context, options);
}


export async function mediaIVManipulationOverlayFlagEastTimor(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEastTimor(context, options);
}


export async function mediaIVManipulationOverlayFlagEcuador(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEcuador(context, options);
}


export async function mediaIVManipulationOverlayFlagEgypt(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEgypt(context, options);
}


export async function mediaIVManipulationOverlayFlagElSalvador(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagElSalvador(context, options);
}


export async function mediaIVManipulationOverlayFlagEngland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEngland(context, options);
}


export async function mediaIVManipulationOverlayFlagEquatorialGuinea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEquatorialGuinea(context, options);
}


export async function mediaIVManipulationOverlayFlagEritrea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEritrea(context, options);
}


export async function mediaIVManipulationOverlayFlagEstonia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEstonia(context, options);
}


export async function mediaIVManipulationOverlayFlagEswatini(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEswatini(context, options);
}


export async function mediaIVManipulationOverlayFlagEthiopia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEthiopia(context, options);
}


export async function mediaIVManipulationOverlayFlagEU(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagEU(context, options);
}


export async function mediaIVManipulationOverlayFlagFiji(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagFiji(context, options);
}


export async function mediaIVManipulationOverlayFlagFinland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagFinland(context, options);
}


export async function mediaIVManipulationOverlayFlagFrance(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagFrance(context, options);
}


export async function mediaIVManipulationOverlayFlagGabon(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGabon(context, options);
}


export async function mediaIVManipulationOverlayFlagGambia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGambia(context, options);
}


export async function mediaIVManipulationOverlayFlagGeorgia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGeorgia(context, options);
}


export async function mediaIVManipulationOverlayFlagGermany(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGermany(context, options);
}


export async function mediaIVManipulationOverlayFlagGhana(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGhana(context, options);
}


export async function mediaIVManipulationOverlayFlagGreece(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGreece(context, options);
}


export async function mediaIVManipulationOverlayFlagGrenada(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGrenada(context, options);
}


export async function mediaIVManipulationOverlayFlagGuatemala(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGuatemala(context, options);
}


export async function mediaIVManipulationOverlayFlagGuinea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGuinea(context, options);
}


export async function mediaIVManipulationOverlayFlagGuineaBissau(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGuineaBissau(context, options);
}


export async function mediaIVManipulationOverlayFlagGuyana(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagGuyana(context, options);
}


export async function mediaIVManipulationOverlayFlagHaiti(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagHaiti(context, options);
}


export async function mediaIVManipulationOverlayFlagHonduras(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagHonduras(context, options);
}


export async function mediaIVManipulationOverlayFlagHongKong(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagHongKong(context, options);
}


export async function mediaIVManipulationOverlayFlagHungary(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagHungary(context, options);
}


export async function mediaIVManipulationOverlayFlagIceland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIceland(context, options);
}


export async function mediaIVManipulationOverlayFlagIndia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIndia(context, options);
}


export async function mediaIVManipulationOverlayFlagIndonesia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIndonesia(context, options);
}


export async function mediaIVManipulationOverlayFlagIran(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIran(context, options);
}


export async function mediaIVManipulationOverlayFlagIraq(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIraq(context, options);
}


export async function mediaIVManipulationOverlayFlagIreland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIreland(context, options);
}


export async function mediaIVManipulationOverlayFlagIsrael(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIsrael(context, options);
}


export async function mediaIVManipulationOverlayFlagItaly(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagItaly(context, options);
}


export async function mediaIVManipulationOverlayFlagIvoryCoast(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagIvoryCoast(context, options);
}


export async function mediaIVManipulationOverlayFlagJamaica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagJamaica(context, options);
}


export async function mediaIVManipulationOverlayFlagJapan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagJapan(context, options);
}


export async function mediaIVManipulationOverlayFlagJordan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagJordan(context, options);
}


export async function mediaIVManipulationOverlayFlagKazakhstan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagKazakhstan(context, options);
}


export async function mediaIVManipulationOverlayFlagKenya(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagKenya(context, options);
}


export async function mediaIVManipulationOverlayFlagKiribati(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagKiribati(context, options);
}


export async function mediaIVManipulationOverlayFlagKosovo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagKosovo(context, options);
}


export async function mediaIVManipulationOverlayFlagKuwait(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagKuwait(context, options);
}


export async function mediaIVManipulationOverlayFlagKyrgyzstan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagKyrgyzstan(context, options);
}


export async function mediaIVManipulationOverlayFlagLaos(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLaos(context, options);
}


export async function mediaIVManipulationOverlayFlagLatvia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLatvia(context, options);
}


export async function mediaIVManipulationOverlayFlagLebanon(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLebanon(context, options);
}


export async function mediaIVManipulationOverlayFlagLesbian(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLesbian(context, options);
}


export async function mediaIVManipulationOverlayFlagLesotho(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLesotho(context, options);
}


export async function mediaIVManipulationOverlayFlagLGBT(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLGBT(context, options);
}


export async function mediaIVManipulationOverlayFlagLiberia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLiberia(context, options);
}


export async function mediaIVManipulationOverlayFlagLibya(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLibya(context, options);
}


export async function mediaIVManipulationOverlayFlagLiechtenstein(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLiechtenstein(context, options);
}


export async function mediaIVManipulationOverlayFlagLithuania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLithuania(context, options);
}


export async function mediaIVManipulationOverlayFlagLuxembourg(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagLuxembourg(context, options);
}


export async function mediaIVManipulationOverlayFlagMacau(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMacau(context, options);
}


export async function mediaIVManipulationOverlayFlagMadagascar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMadagascar(context, options);
}


export async function mediaIVManipulationOverlayFlagMalawi(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMalawi(context, options);
}


export async function mediaIVManipulationOverlayFlagMalaysia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMalaysia(context, options);
}


export async function mediaIVManipulationOverlayFlagMaldives(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMaldives(context, options);
}


export async function mediaIVManipulationOverlayFlagMali(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMali(context, options);
}


export async function mediaIVManipulationOverlayFlagMalta(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMalta(context, options);
}


export async function mediaIVManipulationOverlayFlagMarshallIslands(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMarshallIslands(context, options);
}


export async function mediaIVManipulationOverlayFlagMauritania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMauritania(context, options);
}


export async function mediaIVManipulationOverlayFlagMauritius(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMauritius(context, options);
}


export async function mediaIVManipulationOverlayFlagMexico(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMexico(context, options);
}


export async function mediaIVManipulationOverlayFlagMicronesia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMicronesia(context, options);
}


export async function mediaIVManipulationOverlayFlagMLM(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMLM(context, options);
}


export async function mediaIVManipulationOverlayFlagMoldova(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMoldova(context, options);
}


export async function mediaIVManipulationOverlayFlagMonaco(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMonaco(context, options);
}


export async function mediaIVManipulationOverlayFlagMongolia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMongolia(context, options);
}


export async function mediaIVManipulationOverlayFlagMontenegro(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMontenegro(context, options);
}


export async function mediaIVManipulationOverlayFlagMorocco(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMorocco(context, options);
}


export async function mediaIVManipulationOverlayFlagMozambique(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMozambique(context, options);
}


export async function mediaIVManipulationOverlayFlagMyanmar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagMyanmar(context, options);
}


export async function mediaIVManipulationOverlayFlagNamibia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNamibia(context, options);
}


export async function mediaIVManipulationOverlayFlagNauru(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNauru(context, options);
}


export async function mediaIVManipulationOverlayFlagNepal(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNepal(context, options);
}


export async function mediaIVManipulationOverlayFlagNetherlands(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNetherlands(context, options);
}


export async function mediaIVManipulationOverlayFlagNewZealand(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNewZealand(context, options);
}


export async function mediaIVManipulationOverlayFlagNicaragua(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNicaragua(context, options);
}


export async function mediaIVManipulationOverlayFlagNiger(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNiger(context, options);
}


export async function mediaIVManipulationOverlayFlagNigeria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNigeria(context, options);
}


export async function mediaIVManipulationOverlayFlagNonBinary(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNonBinary(context, options);
}


export async function mediaIVManipulationOverlayFlagNorthKorea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNorthKorea(context, options);
}


export async function mediaIVManipulationOverlayFlagNorthMacedonia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNorthMacedonia(context, options);
}


export async function mediaIVManipulationOverlayFlagNorway(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagNorway(context, options);
}


export async function mediaIVManipulationOverlayFlagOman(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagOman(context, options);
}


export async function mediaIVManipulationOverlayFlagPakistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPakistan(context, options);
}


export async function mediaIVManipulationOverlayFlagPalau(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPalau(context, options);
}


export async function mediaIVManipulationOverlayFlagPalestine(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPalestine(context, options);
}


export async function mediaIVManipulationOverlayFlagPanama(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPanama(context, options);
}


export async function mediaIVManipulationOverlayFlagPansexual(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPansexual(context, options);
}


export async function mediaIVManipulationOverlayFlagPapuaNewGuinea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPapuaNewGuinea(context, options);
}


export async function mediaIVManipulationOverlayFlagParaguay(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagParaguay(context, options);
}


export async function mediaIVManipulationOverlayFlagPeru(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPeru(context, options);
}


export async function mediaIVManipulationOverlayFlagPhilippines(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPhilippines(context, options);
}


export async function mediaIVManipulationOverlayFlagPoland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPoland(context, options);
}


export async function mediaIVManipulationOverlayFlagPortugal(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagPortugal(context, options);
}


export async function mediaIVManipulationOverlayFlagQatar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagQatar(context, options);
}


export async function mediaIVManipulationOverlayFlagRomania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagRomania(context, options);
}


export async function mediaIVManipulationOverlayFlagRussia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagRussia(context, options);
}


export async function mediaIVManipulationOverlayFlagRwanda(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagRwanda(context, options);
}


export async function mediaIVManipulationOverlayFlagSaintKitts(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSaintKitts(context, options);
}


export async function mediaIVManipulationOverlayFlagSaintLucia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSaintLucia(context, options);
}


export async function mediaIVManipulationOverlayFlagSaintVincent(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSaintVincent(context, options);
}


export async function mediaIVManipulationOverlayFlagSamoa(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSamoa(context, options);
}


export async function mediaIVManipulationOverlayFlagSanMarino(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSanMarino(context, options);
}


export async function mediaIVManipulationOverlayFlagSaoTome(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSaoTome(context, options);
}


export async function mediaIVManipulationOverlayFlagSaudiArabia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSaudiArabia(context, options);
}


export async function mediaIVManipulationOverlayFlagScotland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagScotland(context, options);
}


export async function mediaIVManipulationOverlayFlagSenegal(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSenegal(context, options);
}


export async function mediaIVManipulationOverlayFlagSerbia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSerbia(context, options);
}


export async function mediaIVManipulationOverlayFlagSeychelles(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSeychelles(context, options);
}


export async function mediaIVManipulationOverlayFlagSierraLeone(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSierraLeone(context, options);
}


export async function mediaIVManipulationOverlayFlagSingapore(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSingapore(context, options);
}


export async function mediaIVManipulationOverlayFlagSlovakia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSlovakia(context, options);
}


export async function mediaIVManipulationOverlayFlagSlovenia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSlovenia(context, options);
}


export async function mediaIVManipulationOverlayFlagSolomonIslands(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSolomonIslands(context, options);
}


export async function mediaIVManipulationOverlayFlagSomalia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSomalia(context, options);
}


export async function mediaIVManipulationOverlayFlagSouthAfrica(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSouthAfrica(context, options);
}


export async function mediaIVManipulationOverlayFlagSouthKorea(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSouthKorea(context, options);
}


export async function mediaIVManipulationOverlayFlagSouthSudan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSouthSudan(context, options);
}


export async function mediaIVManipulationOverlayFlagSpain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSpain(context, options);
}


export async function mediaIVManipulationOverlayFlagSriLanka(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSriLanka(context, options);
}


export async function mediaIVManipulationOverlayFlagSudan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSudan(context, options);
}


export async function mediaIVManipulationOverlayFlagSuriname(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSuriname(context, options);
}


export async function mediaIVManipulationOverlayFlagSweden(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSweden(context, options);
}


export async function mediaIVManipulationOverlayFlagSwitzerland(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSwitzerland(context, options);
}


export async function mediaIVManipulationOverlayFlagSyria(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagSyria(context, options);
}


export async function mediaIVManipulationOverlayFlagTaiwan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTaiwan(context, options);
}


export async function mediaIVManipulationOverlayFlagTajikistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTajikistan(context, options);
}


export async function mediaIVManipulationOverlayFlagTaliban(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTaliban(context, options);
}


export async function mediaIVManipulationOverlayFlagTanzania(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTanzania(context, options);
}


export async function mediaIVManipulationOverlayFlagThailand(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagThailand(context, options);
}


export async function mediaIVManipulationOverlayFlagTogo(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTogo(context, options);
}


export async function mediaIVManipulationOverlayFlagTonga(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTonga(context, options);
}


export async function mediaIVManipulationOverlayFlagTrans(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTrans(context, options);
}


export async function mediaIVManipulationOverlayFlagTrinidad(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTrinidad(context, options);
}


export async function mediaIVManipulationOverlayFlagTunisia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTunisia(context, options);
}


export async function mediaIVManipulationOverlayFlagTurkey(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTurkey(context, options);
}


export async function mediaIVManipulationOverlayFlagTurkmenistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTurkmenistan(context, options);
}


export async function mediaIVManipulationOverlayFlagTuvalu(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagTuvalu(context, options);
}


export async function mediaIVManipulationOverlayFlagUAE(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUAE(context, options);
}


export async function mediaIVManipulationOverlayFlagUganda(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUganda(context, options);
}


export async function mediaIVManipulationOverlayFlagUK(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUK(context, options);
}


export async function mediaIVManipulationOverlayFlagUkraine(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUkraine(context, options);
}


export async function mediaIVManipulationOverlayFlagUruguay(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUruguay(context, options);
}


export async function mediaIVManipulationOverlayFlagUSA(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUSA(context, options);
}


export async function mediaIVManipulationOverlayFlagUSSR(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUSSR(context, options);
}


export async function mediaIVManipulationOverlayFlagUzbekistan(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagUzbekistan(context, options);
}


export async function mediaIVManipulationOverlayFlagVanuatu(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagVanuatu(context, options);
}


export async function mediaIVManipulationOverlayFlagVatican(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagVatican(context, options);
}


export async function mediaIVManipulationOverlayFlagVenezuela(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagVenezuela(context, options);
}


export async function mediaIVManipulationOverlayFlagVietnam(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagVietnam(context, options);
}


export async function mediaIVManipulationOverlayFlagWales(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagWales(context, options);
}


export async function mediaIVManipulationOverlayFlagYemen(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagYemen(context, options);
}


export async function mediaIVManipulationOverlayFlagZambia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagZambia(context, options);
}


export async function mediaIVManipulationOverlayFlagZimbabwe(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayFlagZimbabwe(context, options);
}


export async function mediaIVManipulationOverlayFlies(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayFlies,
) {
  return raw.mediaIVManipulationOverlayFlies(context, options);
}


export async function mediaIVManipulationOverlayGod(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayGod(context, options);
}


export async function mediaIVManipulationOverlayGoldStar(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayGoldStar(context, options);
}


export async function mediaIVManipulationOverlayHalfLifePistol(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayHalfLifePistol(context, options);
}


export async function mediaIVManipulationOverlayHalfLifeShotgun(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayHalfLifeShotgun(context, options);
}


export async function mediaIVManipulationOverlayHalfLifeSMG(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayHalfLifeSMG(context, options);
}


export async function mediaIVManipulationOverlayHyperCam(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayHyperCam(context, options);
}


export async function mediaIVManipulationOverlayKeepItem(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayKeepItem(context, options);
}


export async function mediaIVManipulationOverlayPat(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPat(context, options);
}


export async function mediaIVManipulationOverlaySpeechBubble(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlaySpeechBubble,
) {
  return raw.mediaIVManipulationOverlaySpeechBubble(context, options);
}


export async function mediaIVManipulationOverlayMistake(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayMistake(context, options);
}


export async function mediaIVManipulationOverlayNews(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayNews,
) {
  return raw.mediaIVManipulationOverlayNews(context, options);
}


export async function mediaIVManipulationOverlayNotResponding(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayNotResponding(context, options);
}


export async function mediaIVManipulationOverlayNotification(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayNotification,
) {
  return raw.mediaIVManipulationOverlayNotification(context, options);
}


export async function mediaIVManipulationOverlayOldGuy(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayOldGuy(context, options);
}


export async function mediaIVManipulationOverlayOwO(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayOwO(context, options);
}


export async function mediaIVManipulationOverlayPersonsAjitPai1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsAjitPai1(context, options);
}


export async function mediaIVManipulationOverlayPersonsAustinEvans1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsAustinEvans1(context, options);
}


export async function mediaIVManipulationOverlayPersonsBernie1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsBernie1(context, options);
}


export async function mediaIVManipulationOverlayPersonsBobRoss(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsBobRoss(context, options);
}


export async function mediaIVManipulationOverlayPersonsGaben1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsGaben1(context, options);
}


export async function mediaIVManipulationOverlayPersonsIDubbbz1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsIDubbbz1(context, options);
}


export async function mediaIVManipulationOverlayPersonsJacksfilms1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsJacksfilms1(context, options);
}


export async function mediaIVManipulationOverlayPersonsJesus1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsJesus1(context, options);
}


export async function mediaIVManipulationOverlayPersonsKeemstar1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsKeemstar1(context, options);
}


export async function mediaIVManipulationOverlayPersonsKeemstar2(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsKeemstar2(context, options);
}


export async function mediaIVManipulationOverlayPersonsLTTLinus1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsLTTLinus1(context, options);
}


export async function mediaIVManipulationOverlayPersonsMirandaCosgrove1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsMirandaCosgrove1(context, options);
}


export async function mediaIVManipulationOverlayPersonsStephenHawking1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsStephenHawking1(context, options);
}


export async function mediaIVManipulationOverlayPersonsTrump1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsTrump1(context, options);
}


export async function mediaIVManipulationOverlayPersonsZuckerberg1(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayPersonsZuckerberg1(context, options);
}


export async function mediaIVManipulationOverlayRespects(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayRespects(context, options);
}


export async function mediaIVManipulationOverlayRTX(
  context: RequestContext,
  options: RestOptions.MediaBaseOptionsMultiple,
) {
  return raw.mediaIVManipulationOverlayRTX(context, options);
}


export async function mediaIVManipulationOverlayShutterstock(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayShutterstock(context, options);
}


export async function mediaIVManipulationOverlaySnapchat(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlaySnapchat,
) {
  return raw.mediaIVManipulationOverlaySnapchat(context, options);
}


export async function mediaIVManipulationOverlayStarman(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayStarman(context, options);
}


export async function mediaIVManipulationOverlaySubtitle(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlaySubtitle,
) {
  return raw.mediaIVManipulationOverlaySubtitle(context, options);
}


export async function mediaIVManipulationOverlaySupreme(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlaySupreme(context, options);
}


export async function mediaIVManipulationOverlayThinking(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayThinking(context, options);
}


export async function mediaIVManipulationOverlayTikTok(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayTikTok,
) {
  return raw.mediaIVManipulationOverlayTikTok(context, options);
}


export async function mediaIVManipulationOverlayVHS(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayVHS(context, options);
}


export async function mediaIVManipulationOverlayWasted(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayWasted(context, options);
}


export async function mediaIVManipulationOverlayWatchMojo(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayWatchMojo,
) {
  return raw.mediaIVManipulationOverlayWatchMojo(context, options);
}


export async function mediaIVManipulationOverlayWatermark(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayWatermark,
) {
  return raw.mediaIVManipulationOverlayWatermark(context, options);
}


export async function mediaIVManipulationOverlayWheeze(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayWheeze(context, options);
}


export async function mediaIVManipulationOverlayWhoDidThis(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayWhoDidThis(context, options);
}


export async function mediaIVManipulationOverlayYouTube(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOverlayYouTube,
) {
  return raw.mediaIVManipulationOverlayYouTube(context, options);
}


export async function mediaIVManipulationOverlayYusuke(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationOverlayYusuke(context, options);
}


export async function mediaIVManipulationPaint(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPaint,
) {
  return raw.mediaIVManipulationPaint(context, options);
}


export async function mediaIVManipulationPaintAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPaint,
) {
  return raw.mediaIVManipulationPaintAnimated(context, options);
}


export async function mediaIVManipulationPaper(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationPaper(context, options);
}


export async function mediaIVManipulationPhoSimp(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPhoSimp,
) {
  return raw.mediaIVManipulationPhoSimp(context, options);
}


export async function mediaIVManipulationPinchPunch(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPinchPunch,
) {
  return raw.mediaIVManipulationPinchPunch(context, options);
}


export async function mediaIVManipulationPix2Pix(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPix2Pix,
) {
  return raw.mediaIVManipulationPix2Pix(context, options);
}


export async function mediaIVManipulationPixelate(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPixelate,
) {
  return raw.mediaIVManipulationPixelate(context, options);
}


export async function mediaIVManipulationPixelSort(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPixelSort,
) {
  return raw.mediaIVManipulationPixelSort(context, options);
}


export async function mediaIVManipulationPopArt(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPopArt,
) {
  return raw.mediaIVManipulationPopArt(context, options);
}


export async function mediaIVManipulationPrism(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationPrism,
) {
  return raw.mediaIVManipulationPrism(context, options);
}


export async function mediaIVManipulationQuadart(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationQuadart,
) {
  return raw.mediaIVManipulationQuadart(context, options);
}


export async function mediaIVManipulationRain(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationRain(context, options);
}


export async function mediaIVManipulationRainbow(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationRainbow(context, options);
}


export async function mediaIVManipulationRainGold(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationRainGold(context, options);
}


export async function mediaIVManipulationRecaption(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRecaption,
) {
  return raw.mediaIVManipulationRecaption(context, options);
}


export async function mediaIVManipulationRecolor(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationRecolor(context, options);
}


export async function mediaIVManipulationResize(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationResize,
) {
  return raw.mediaIVManipulationResize(context, options);
}


export async function mediaIVManipulationRGBSplit(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRGBSplit,
) {
  return raw.mediaIVManipulationRGBSplit(context, options);
}


export async function mediaIVManipulationRipple(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRipple,
) {
  return raw.mediaIVManipulationRipple(context, options);
}


export async function mediaIVManipulationRotate(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRotate,
) {
  return raw.mediaIVManipulationRotate(context, options);
}


export async function mediaIVManipulationRotate3d(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationRotate3d,
) {
  return raw.mediaIVManipulationRotate3d(context, options);
}


export async function mediaIVManipulationScramble(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationScramble,
) {
  return raw.mediaIVManipulationScramble(context, options);
}


export async function mediaIVManipulationSepia(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationSepia(context, options);
}


export async function mediaIVManipulationSetFPS(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetFPS,
) {
  return raw.mediaIVManipulationSetFPS(context, options);
}


export async function mediaIVManipulationSetFrameCount(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetFrameCount,
) {
  return raw.mediaIVManipulationSetFrameCount(context, options);
}


export async function mediaIVManipulationShake(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationShake,
) {
  return raw.mediaIVManipulationShake(context, options);
}


export async function mediaIVManipulationShakeTriggered(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationShakeTriggered(context, options);
}


export async function mediaIVManipulationSharpen(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSharpen,
) {
  return raw.mediaIVManipulationSharpen(context, options);
}


export async function mediaIVManipulationSideToSide(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
) {
  return raw.mediaIVManipulationSideToSide(context, options);
}


export async function mediaIVManipulationSlide(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSlide,
) {
  return raw.mediaIVManipulationSlide(context, options);
}


export async function mediaIVManipulationSnipFrames(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSnipFrames,
) {
  return raw.mediaIVManipulationSnipFrames(context, options);
}


export async function mediaIVManipulationSolarize(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationSolarize(context, options);
}


export async function mediaIVManipulationSpheres(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationSpheres(context, options);
}


export async function mediaIVManipulationSpin(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSpin,
) {
  return raw.mediaIVManipulationSpin(context, options);
}


export async function mediaIVManipulationSpin3d(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSpin3d,
) {
  return raw.mediaIVManipulationSpin3d(context, options);
}


export async function mediaIVManipulationStretch(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationStretch,
) {
  return raw.mediaIVManipulationStretch(context, options);
}


export async function mediaIVManipulationSwapColors(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationSwapColors(context, options);
}


export async function mediaIVManipulationSwapPixels(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationSwapPixels(context, options);
}


export async function mediaIVManipulationSwapRGBA(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSwapRGBA,
) {
  return raw.mediaIVManipulationSwapRGBA(context, options);
}


export async function mediaIVManipulationSwirl(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSwirl,
) {
  return raw.mediaIVManipulationSwirl(context, options);
}


export async function mediaIVManipulationTimecodeVegas(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTimecodeVegas,
) {
  return raw.mediaIVManipulationTimecodeVegas(context, options);
}


export async function mediaIVManipulationTimesquare(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationTimesquare(context, options);
}


export async function mediaIVManipulationToGif(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationToGif(context, options);
}


export async function mediaIVManipulationTrace(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationTrace(context, options);
}


export async function mediaIVManipulationTrim(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTrim,
) {
  return raw.mediaIVManipulationTrim(context, options);
}


export async function mediaIVManipulationTunnel(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTunnel,
) {
  return raw.mediaIVManipulationTunnel(context, options);
}


export async function mediaIVManipulationTVSimulator(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTVSimulator,
) {
  return raw.mediaIVManipulationTVSimulator(context, options);
}


export async function mediaIVManipulationUncaption(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationUncaption,
) {
  return raw.mediaIVManipulationUncaption(context, options);
}


export async function mediaIVManipulationUniverse(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationUniverse,
) {
  return raw.mediaIVManipulationUniverse(context, options);
}


export async function mediaIVManipulationUpToDown(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationAnimationDelay,
) {
  return raw.mediaIVManipulationUpToDown(context, options);
}


export async function mediaIVManipulationVHS(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationVHS(context, options);
}


export async function mediaIVManipulationVaporwave(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationVaporwave,
) {
  return raw.mediaIVManipulationVaporwave(context, options);
}


export async function mediaIVManipulationWall(
  context: RequestContext,
  options: RestOptions.MediaBaseOptions,
) {
  return raw.mediaIVManipulationWall(context, options);
}


export async function mediaIVManipulationWatercolor(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWatercolor,
) {
  return raw.mediaIVManipulationWatercolor(context, options);
}


export async function mediaIVManipulationWave(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWave,
) {
  return raw.mediaIVManipulationWave(context, options);
}


export async function mediaIVManipulationWaveAnimated(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWaveAnimated,
) {
  return raw.mediaIVManipulationWaveAnimated(context, options);
}


export async function mediaIVManipulationWaveVegas(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWaveVegas,
) {
  return raw.mediaIVManipulationWaveVegas(context, options);
}


export async function mediaIVManipulationWiggle(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWiggle,
) {
  return raw.mediaIVManipulationWiggle(context, options);
}


export async function mediaIVManipulationWobble(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWobble,
) {
  return raw.mediaIVManipulationWobble(context, options);
}


export async function mediaIVManipulationWrap(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationWrap,
) {
  return raw.mediaIVManipulationWrap(context, options);
}


export async function mediaIVManipulationXyt(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationXyt,
) {
  return raw.mediaIVManipulationXyt(context, options);
}


export async function mediaIVManipulationXytTemplates(context: RequestContext) {
  return raw.mediaIVManipulationXytTemplates(context);
}


export async function mediaIVManipulationZoom(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationZoom,
) {
  return raw.mediaIVManipulationZoom(context, options);
}


export async function mediaIVManipulationZoomBlur(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationZoomBlur,
) {
  return raw.mediaIVManipulationZoomBlur(context, options);
}


export async function mediaIVToolsImageToAudio(
  context: RequestContext,
  options: RestOptions.MediaIVToolsImageToAudio,
) {
  return raw.mediaIVToolsImageToAudio(context, options);
}


export async function mediaIVToolsOCRTranslate(
  context: RequestContext,
  options: RestOptions.MediaIVToolsOCRTranslate,
) {
  return raw.mediaIVToolsOCRTranslate(context, options);
}


export async function mediaIVToolsFax(
  context: RequestContext,
  options: RestOptions.MediaIVToolsFax,
) {
  return raw.mediaIVToolsFax(context, options);
}


export async function mediaIVToolsSSTV(
  context: RequestContext,
  options: RestOptions.MediaIVToolsSSTV,
) {
  return raw.mediaIVToolsSSTV(context, options);
}


export async function moderationSafetyScan(
  context: RequestContext,
  options: RestOptions.ModerationSafetyScan,
) {
  return raw.moderationSafetyScan(context, options);
}


export async function moderationTextScan(
  context: RequestContext,
  options: RestOptions.ModerationTextScan,
) {
  return raw.moderationTextScan(context, options);
}


export async function putGeneratedTagError(
  context: RequestContext,
  responseId: string,
  options: RestOptions.PutGeneratedTagError,
) {
  return raw.putGeneratedTagError(context, responseId, options);
}


export async function putInfoDiscord(
  context: RequestContext,
  options: RestOptions.PutInfoDiscord,
) {
  return raw.putInfoDiscord(context, options);
}


export async function putInfoMetrics(
  context: RequestContext,
  options: RestOptions.PutInfoMetrics,
) {
  return raw.putInfoMetrics(context, options);
}


export async function putInfoDiscordGuilds(
  context: RequestContext,
  options: RestOptions.PutInfoDiscordGuilds,
) {
  return raw.putInfoDiscordGuilds(context, options);
}


export async function postInfoDiscordGuildsChanges(
  context: RequestContext,
  options: RestOptions.PostInfoDiscordGuildsChanges,
) {
  return raw.postInfoDiscordGuildsChanges(context, options);
}


export async function putTag(
  context: RequestContext,
  options: RestOptions.PutTag,
) {
  return raw.putTag(context, options);
}


export async function putTagsDirectoryTag(
  context: RequestContext,
  tagId: string,
  options: RestOptions.PutTagsDirectoryTag,
) {
  return raw.putTagsDirectoryTag(context, tagId, options);
}


export async function putTagBlobs(
  context: RequestContext,
  tagId: string,
  options: RestOptions.PutTagBlobs,
) {
  return raw.putTagBlobs(context, tagId, options);
}


export async function putTagVariable(
  context: RequestContext,
  tagId: string,
  storageType: number,
  storageId: string,
  options: RestOptions.PutTagVariable,
) {
  return raw.putTagVariable(context, tagId, storageType, storageId, options);
}


export async function putTagVariables(
  context: RequestContext,
  tagId: string,
  options: RestOptions.PutTagVariables,
) {
  return raw.putTagVariables(context, tagId, options);
}


export async function removeCommunityFeature(
  context: RequestContext,
  communityId: string,
  feature: string,
) {
  return raw.removeCommunityFeature(context, communityId, feature);
}


export async function removeGuildFeature(
  context: RequestContext,
  guildId: string,
  feature: string,
) {
  const communityId = await resolveDiscordGuildCommunityId(context, guildId);
  return raw.removeCommunityFeature(context, communityId, feature);
}


export async function search4Chan(
  context: RequestContext,
  options: RestOptions.Search4Chan,
) {
  return raw.search4Chan(context, options);
}


export async function search4ChanRandom(
  context: RequestContext,
  options: RestOptions.Search4ChanRandom,
) {
  return raw.search4ChanRandom(context, options);
}


export async function searchBing(
  context: RequestContext,
  options: RestOptions.SearchBing,
) {
  return raw.searchBing(context, options);
}


export async function searchBingImages(
  context: RequestContext,
  options: RestOptions.SearchBingImages,
) {
  return raw.searchBingImages(context, options);
}


export async function searchDuckDuckGo(
  context: RequestContext,
  options: RestOptions.SearchDuckDuckGo,
) {
  return raw.searchDuckDuckGo(context, options);
}


export async function searchDuckDuckGoImages(
  context: RequestContext,
  options: RestOptions.SearchDuckDuckGoImages,
) {
  return raw.searchDuckDuckGoImages(context, options);
}


export async function searchE621(
  context: RequestContext,
  options: RestOptions.SearchE621,
) {
  return raw.searchE621(context, options);
}


export async function searchE926(
  context: RequestContext,
  options: RestOptions.SearchE926,
) {
  return raw.searchE926(context, options);
}


export async function searchGoogle(
  context: RequestContext,
  options: RestOptions.SearchGoogle,
) {
  return raw.searchGoogle(context, options);
}


export async function searchGoogleImages(
  context: RequestContext,
  options: RestOptions.SearchGoogleImages,
): Promise<RestResponses.SearchGoogleImages> {
  const { results: data } = await raw.searchGoogleImages(context, options);
  const collection = [];
  for (let raw of data) {
    const result = new GoogleSearchImageResult(raw);
    collection.push(result);
  }
  return collection;
}


export async function searchGoogleReverseImages(
  context: RequestContext,
  options: RestOptions.SearchGoogleReverseImages,
) {
  return raw.searchGoogleReverseImages(context, options);
}


export async function searchImgur(
  context: RequestContext,
  options: RestOptions.SearchImgur,
) {
  return raw.searchImgur(context, options);
}


export async function searchReddit(
  context: RequestContext,
  options: RestOptions.SearchReddit,
) {
  return raw.searchReddit(context, options);
}


export async function searchRule34(
  context: RequestContext,
  options: RestOptions.SearchRule34,
) {
  return raw.searchRule34(context, options);
}


export async function searchRule34Paheal(
  context: RequestContext,
  options: RestOptions.SearchRule34Paheal,
) {
  return raw.searchRule34Paheal(context, options);
}


export async function searchSteam(
  context: RequestContext,
  options: RestOptions.SearchSteam,
) {
  return raw.searchSteam(context, options);
}


export async function searchSteamEmoji(
  context: RequestContext,
  emoji: string,
) {
  return raw.searchSteamEmoji(context, emoji);
}


export async function searchSteamEmojis(
  context: RequestContext,
  options: RestOptions.SearchSteamEmojis,
) {
  return raw.searchSteamEmojis(context, options);
}


export async function searchSteamProfile(
  context: RequestContext,
  options: RestOptions.SearchSteamProfile,
) {
  return raw.searchSteamProfile(context, options);
}


export async function searchUrban(
  context: RequestContext,
  options: RestOptions.SearchUrban,
) {
  return raw.searchUrban(context, options);
}


export async function searchUrbanRandom(
  context: RequestContext,
  options: RestOptions.SearchUrbanRandom = {},
) {
  return raw.searchUrbanRandom(context, options);
}


export async function searchWikihow(
  context: RequestContext,
  options: RestOptions.SearchWikihow,
) {
  return raw.searchWikihow(context, options);
}


export async function searchWikihowRandom(
  context: RequestContext,
  options: RestOptions.SearchWikihowRandom = {},
) {
  return raw.searchWikihowRandom(context, options);
}


export async function searchWolframAlpha(
  context: RequestContext,
  options: RestOptions.SearchWolframAlpha,
) {
  return raw.searchWolframAlpha(context, options);
}


export async function searchOpenverse(
  context: RequestContext,
  options: RestOptions.SearchOpenverse,
) {
  return raw.searchOpenverse(context, options);
}


export async function searchYandex(
  context: RequestContext,
  options: RestOptions.SearchYandex,
) {
  return raw.searchYandex(context, options);
}


export async function searchYandexImages(
  context: RequestContext,
  options: RestOptions.SearchYandexImages,
) {
  return raw.searchYandexImages(context, options);
}


export async function searchYoutube(
  context: RequestContext,
  options: RestOptions.SearchYoutube,
) {
  return raw.searchYoutube(context, options);
}


export async function uploadCommands(
  context: RequestContext,
  options: RestOptions.UploadCommands,
) {
  return raw.uploadCommands(context, options);
}


export async function utilitiesCodeRun(
  context: RequestContext,
  options: RestOptions.UtilitiesCodeRun,
) {
  return raw.utilitiesCodeRun(context, options);
}


export async function utilitiesFetchMedia(
  context: RequestContext,
  options: RestOptions.UtilitiesFetchMedia,
) {
  return raw.utilitiesFetchMedia(context, options);
}


export async function utilitiesFetchText(
  context: RequestContext,
  options: RestOptions.UtilitiesFetchText,
) {
  return raw.utilitiesFetchText(context, options);
}


export async function utilitiesLocations(
  context: RequestContext,
  options: RestOptions.UtilitiesLocations,
) {
  return raw.utilitiesLocations(context, options);
}


export async function utilitiesMediascript(
  context: RequestContext,
  options: RestOptions.UtilitiesMediascript,
) {
  return raw.utilitiesMediascript(context, options);
}


export async function utilitiesMLEdit(
  context: RequestContext,
  options: RestOptions.UtilitiesMLEdit,
) {
  return raw.utilitiesMLEdit(context, options);
}


export async function utilitiesMLImagine(
  context: RequestContext,
  options: RestOptions.UtilitiesMLImagine,
) {
  return raw.utilitiesMLImagine(context, options);
}


export async function utilitiesMLInterrogate(
  context: RequestContext,
  options: RestOptions.UtilitiesMLInterrogate,
) {
  return raw.utilitiesMLInterrogate(context, options);
}


export async function utilitiesMLMashup(
  context: RequestContext,
  options: RestOptions.UtilitiesMLMashup,
) {
  return raw.utilitiesMLMashup(context, options);
}


export async function utilitiesMLPixelart(
  context: RequestContext,
  options: RestOptions.UtilitiesMLPixelart,
) {
  return raw.utilitiesMLPixelart(context, options);
}


export async function utilitiesMLTone(
  context: RequestContext,
  options: RestOptions.UtilitiesMLTone,
) {
  return raw.utilitiesMLTone(context, options);
}


export async function utilitiesProxyRequest(
  context: RequestContext,
  options: RestOptions.UtilitiesProxyRequest,
) {
  return raw.utilitiesProxyRequest(context, options);
}


export async function utilitiesQrCreate(
  context: RequestContext,
  options: RestOptions.UtilitiesQrCreate,
) {
  return raw.utilitiesQrCreate(context, options);
}


export async function utilitiesQrScan(
  context: RequestContext,
  options: RestOptions.UtilitiesQrScan,
) {
  return raw.utilitiesQrScan(context, options);
}


export async function utilitiesScreenshot(
  context: RequestContext,
  options: RestOptions.UtilitiesScreenshot,
) {
  return raw.utilitiesScreenshot(context, options);
}


export async function utilitiesUnicode(
  context: RequestContext,
  options: RestOptions.UtilitiesUnicode,
) {
  return raw.utilitiesUnicode(context, options);
}


export async function utilitiesWeather(
  context: RequestContext,
  options: RestOptions.UtilitiesWeather,
) {
  return raw.utilitiesWeather(context, options);
}


export async function voiceCloneAdd(
  context: RequestContext,
  voiceId: string,
  options: RestOptions.VoiceCloneAdd,
) {
  return raw.voiceCloneAdd(context, voiceId, options);
}


export async function voiceCloneEdit(
  context: RequestContext,
  voiceId: string,
  options: RestOptions.VoiceCloneEdit,
) {
  return raw.voiceCloneEdit(context, voiceId, options);
}


export async function voiceCloneTransfer(
  context: RequestContext,
  voiceId: string,
  options: RestOptions.VoiceCloneTransfer,
) {
  return raw.voiceCloneTransfer(context, voiceId, options);
}


export async function mediaACreateNoise(
  context: RequestContext,
  options: RestOptions.MediaACreateNoise,
) {
  return raw.mediaACreateNoise(context, options);
}

export async function mediaAIVManipulationAudioNoise(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationAudioNoise,
) {
  return raw.mediaAIVManipulationAudioNoise(context, options);
}

export async function mediaAIVManipulationRepeat(
  context: RequestContext,
  options: RestOptions.MediaAIVManipulationRepeat,
) {
  return raw.mediaAIVManipulationRepeat(context, options);
}

export async function mediaAIVToolsFFMPEG(
  context: RequestContext,
  options: RestOptions.MediaAIVToolsFFMPEG,
) {
  return raw.mediaAIVToolsFFMPEG(context, options);
}

export async function mediaICreateText(
  context: RequestContext,
  options: RestOptions.MediaICreateTextRender,
) {
  return raw.mediaICreateText(context, options);
}

export async function mediaIVManipulationBrightness(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationBrightness,
) {
  return raw.mediaIVManipulationBrightness(context, options);
}

export async function mediaIVManipulationContrast(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationContrast,
) {
  return raw.mediaIVManipulationContrast(context, options);
}

export async function mediaIVManipulationContrastMultiply(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationContrastMultiply,
) {
  return raw.mediaIVManipulationContrastMultiply(context, options);
}

export async function mediaIVManipulationCropTransparency(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationCropTransparency,
) {
  return raw.mediaIVManipulationCropTransparency(context, options);
}

export async function mediaIVManipulationOpacity(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationOpacity,
) {
  return raw.mediaIVManipulationOpacity(context, options);
}

export async function mediaIVManipulationSetFrameDelay(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetFrameDelay,
) {
  return raw.mediaIVManipulationSetFrameDelay(context, options);
}

export async function mediaIVManipulationSetLoop(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSetLoop,
) {
  return raw.mediaIVManipulationSetLoop(context, options);
}

export async function mediaIVManipulationSkew(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationSkew,
) {
  return raw.mediaIVManipulationSkew(context, options);
}

export async function mediaIVManipulationTextDraw(
  context: RequestContext,
  options: RestOptions.MediaIVManipulationTextDraw,
) {
  return raw.mediaIVManipulationTextDraw(context, options);
}
