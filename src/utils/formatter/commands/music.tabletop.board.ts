import { Command, Interaction } from 'detritus-client';
import { InteractionCallbackTypes, MessageComponentButtonStyles } from 'detritus-client/lib/constants';
import { ComponentContext, Components, Markup } from 'detritus-client/lib/utils';

import {
  fetchGuildTabletopBoard,
  postGuildTabletopMusicIntensity,
  postGuildTabletopMusicNext,
  postGuildTabletopScene,
  postGuildTabletopSfx,
} from '../../../api';
import { Domains } from '../../../api/endpoints';
import { RestResponsesRaw } from '../../../api/types';
import UserStore from '../../../stores/users';
import { MessageComponentCustomIds, StatusEmojis } from '../../../constants';
import { DisplayPayload, displayDetails, displayReply, renderEphemeralDisplay } from '../../../utils';
import VoiceNode from '../../../voicenode';
import { getCachedTranslator, getTranslator } from '../../i18n';

import { findCommandInvokerId } from './music.controls';
import { canManageMusic } from './music.shared';


export type TabletopBoardPage = 'quick' | 'pinned' | 'more' | 'server';

const PAGE_ORDER: ReadonlyArray<TabletopBoardPage> = ['quick', 'pinned', 'more', 'server'];

const QUICK_FALLBACK_IDS: ReadonlyArray<string> = [
  'starter-sfx-sword',
  'starter-sfx-arrow',
  'starter-sfx-fireball',
  'starter-sfx-heal',
  'starter-sfx-crit',
  'starter-sfx-fail',
  'starter-sfx-dice',
  'starter-sfx-horn',
  'starter-sfx-dragon',
  'starter-sfx-thunder',
  'starter-sfx-door',
  'starter-sfx-trap',
  'starter-sfx-chest',
  'starter-sfx-coins',
  'starter-sfx-cheer',
];

const MORE_STARTER_IDS: ReadonlyArray<string> = [
  'starter-sfx-door',
  'starter-sfx-trap',
  'starter-sfx-chest',
  'starter-sfx-coins',
  'starter-sfx-cheer',
  'starter-sfx-wolf',
  'starter-sfx-dragon',
  'starter-sfx-thunder',
  'starter-sfx-horn',
  'starter-sfx-dice',
  'starter-sfx-crit',
  'starter-sfx-fail',
  'starter-sfx-sword',
  'starter-sfx-arrow',
  'starter-sfx-fireball',
];

const SOURCE_TO_CODE: Record<RestResponsesRaw.TabletopBoardPad['source'], string> = {
  community: 'g',
  discord_soundboard: 'd',
  guild: 'g',
  starter: 's',
};

const CODE_TO_SOURCE: Record<string, RestResponsesRaw.TabletopBoardPad['source']> = {
  d: 'discord_soundboard',
  g: 'community',
  s: 'starter',
};

function parseBoardPage(raw?: string): TabletopBoardPage {
  if (raw === 'quick' || raw === 'pinned' || raw === 'more' || raw === 'server') {
    return raw;
  }
  return 'quick';
}

function nextBoardPage(page: TabletopBoardPage): TabletopBoardPage {
  const idx = PAGE_ORDER.indexOf(page);
  return PAGE_ORDER[(idx + 1) % PAGE_ORDER.length];
}

function pageButtonLabel(nextPage: TabletopBoardPage): string {
  switch (nextPage) {
    case 'pinned': return 'Scene Pins';
    case 'more': return 'More Pads';
    case 'server': return 'Server Pads';
    case 'quick': return 'Quick Pads';
  }
}

function padMap(board: RestResponsesRaw.FetchGuildTabletopBoard): Map<string, RestResponsesRaw.TabletopBoardPad> {
  const map = new Map<string, RestResponsesRaw.TabletopBoardPad>();
  for (const pad of [...board.starter_sfx, ...board.guild_sfx, ...board.discord_soundboard_guild]) {
    map.set(`${pad.source}:${pad.id}`, pad);
    if (pad.source === 'community' || pad.source === 'guild') {
      map.set(`guild:${pad.id}`, pad);
      map.set(`community:${pad.id}`, pad);
    }
  }
  return map;
}

function selectPadsForPage(
  board: RestResponsesRaw.FetchGuildTabletopBoard,
  page: TabletopBoardPage,
): Array<RestResponsesRaw.TabletopBoardPad> {
  const byKey = padMap(board);
  const activeScene = board.scenes.find((s) => s.id === board.active_scene_id) || null;
  const pinnedPads: Array<RestResponsesRaw.TabletopBoardPad> = [];
  if (activeScene) {
    for (const ref of activeScene.pinned_sfx || []) {
      const hit = byKey.get(`${ref.source}:${ref.id}`);
      if (hit && !pinnedPads.some((p) => p.source === hit.source && p.id === hit.id)) {
        pinnedPads.push(hit);
      }
    }
  }

  if (page === 'pinned') {
    return pinnedPads.slice(0, 15);
  }
  if (page === 'server') {
    return [...board.guild_sfx, ...board.discord_soundboard_guild].slice(0, 15);
  }
  if (page === 'more') {
    const out: Array<RestResponsesRaw.TabletopBoardPad> = [];
    for (const id of MORE_STARTER_IDS) {
      const hit = byKey.get(`starter:${id}`);
      if (hit) {
        out.push(hit);
      }
    }
    return out.slice(0, 15);
  }

  // `quick`: active scene pinned SFX first + core combat/magic/dice fallback pads
  const out: Array<RestResponsesRaw.TabletopBoardPad> = [...pinnedPads];
  for (const id of QUICK_FALLBACK_IDS) {
    if (out.length >= 15) {
      break;
    }
    const hit = byKey.get(`starter:${id}`);
    if (hit && !out.some((p) => p.source === hit.source && p.id === hit.id)) {
      out.push(hit);
    }
  }
  return out.slice(0, 15);
}

function truncateLabel(text: string, maxLen = 20): string {
  const clean = text.trim();
  if (clean.length <= maxLen) {
    return clean;
  }
  return `${clean.slice(0, maxLen - 1)}…`;
}

function boardId(action: string, page: TabletopBoardPage, extra?: string): string {
  return [MessageComponentCustomIds.TABLETOP_BOARD, action, page, extra].filter(Boolean).join('.');
}

export const ADAPTIVE_INTENSITY_PRESETS = [
  {id: 'explore', label: 'Explore (20%)', value: 0.2},
  {id: 'tension', label: 'Tension (55%)', value: 0.55},
  {id: 'combat', label: 'Combat (95%)', value: 0.95},
] as const;

export function parseIntensityArg(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/%$/, '');
  if (!cleaned) {
    return null;
  }
  if (cleaned === 'explore' || cleaned === 'calm' || cleaned === 'low') {
    return 0.2;
  }
  if (cleaned === 'tension' || cleaned === 'mid' || cleaned === 'medium') {
    return 0.55;
  }
  if (cleaned === 'combat' || cleaned === 'boss' || cleaned === 'high') {
    return 0.95;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return null;
  }
  if (num >= 0 && num <= 1 && cleaned.includes('.')) {
    return Math.round(num * 1000) / 1000;
  }
  if (num >= 0 && num <= 100) {
    return Math.round((num / 100) * 1000) / 1000;
  }
  return null;
}

export function formatIntensityLabel(intensity: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, intensity)) * 100);
  const tier = (intensity >= 0.7) ? 'Combat' : (intensity >= 0.35) ? 'Tension' : 'Explore';
  return `${tier} (${pct}%)`;
}

export function mixerWebUrl(communityId?: string): string {
  const base = `${Domains.STABLE}/dashboard/communities`;
  return communityId ? `${base}/${communityId}/discord/music?view=tabletop` : base;
}

export function renderTabletopBoard(
  board: RestResponsesRaw.FetchGuildTabletopBoard,
  page: TabletopBoardPage = 'quick',
  statusLine?: string,
): DisplayPayload {
  const activeScene = board.scenes.find((s) => s.id === board.active_scene_id) || null;
  const isAdaptive = Boolean(board.music?.walzer_track || board.music?.adaptive);
  const activeIntensity = (typeof board.music?.intensity === 'number') ? board.music.intensity : 0.25;
  // Reserve 1 action row for live mood presets when an adaptive score is active (stay within Discord's 5-row cap)
  const pads = selectPadsForPage(board, page).slice(0, isAdaptive ? 10 : 15);
  const trackCount = board.music?.track_count ?? 0;
  const trackIdx = (board.music?.track_index ?? 0) + 1;
  const trackInfo = (board.music)
    ? `🎵 **${Markup.escape.all(board.music.title)}**${isAdaptive ? ` · 🎚️ ${formatIntensityLabel(activeIntensity)}` : (trackCount > 1) ? ` (${trackIdx}/${trackCount})` : ''}`
    : '🎵 No background track';
  const sceneInfo = (activeScene)
    ? `${activeScene.emoji ? `${activeScene.emoji} ` : ''}**${Markup.escape.all(activeScene.name)}**`
    : 'No active scene';
  const lockBits = [
    (board.locked) ? '🔒 Mix DM-locked' : null,
    (board.sfx_locked) ? '🔇 SFX locked' : null,
  ].filter(Boolean);

  const pageNote = (pads.length === 0)
    ? ((page === 'pinned')
      ? '-# This scene has no pinned SFX yet — switch pages below.'
      : (page === 'server')
        ? '-# No server SFX or soundboard sounds found — switch pages below.'
        : null)
    : null;

  const description = displayDetails([
    `🎲 **Tabletop Quick Soundboard** · ${sceneInfo}`,
    [trackInfo, ...lockBits].join(' · '),
    statusLine || '-# Tap any pad below for instant voice SFX, or switch scenes without leaving chat.',
    pageNote,
  ]);

  const components = new Components();
  for (let i = 0; i < pads.length; i += 5) {
    const chunk = pads.slice(i, i + 5);
    const row = components.createActionRow();
    for (const pad of chunk) {
      const code = SOURCE_TO_CODE[pad.source];
      row.createButton({
        customId: boardId('sfx', page, `${code}.${pad.id}`),
        emoji: pad.emoji || undefined,
        label: truncateLabel(pad.name, 20),
        style: MessageComponentButtonStyles.SECONDARY,
      });
    }
  }

  if (isAdaptive) {
    const activeTier = (activeIntensity >= 0.7) ? 'combat' : (activeIntensity >= 0.35) ? 'tension' : 'explore';
    const intensityRow = components.createActionRow();
    for (const preset of ADAPTIVE_INTENSITY_PRESETS) {
      intensityRow.createButton({
        customId: boardId('intensity', page, preset.id),
        label: preset.label,
        style: (activeTier === preset.id)
          ? MessageComponentButtonStyles.PRIMARY
          : MessageComponentButtonStyles.SECONDARY,
      });
    }
  }

  if (board.scenes.length) {
    const sceneRow = components.createActionRow();
    sceneRow.createSelectMenu({
      customId: boardId('scene', page),
      options: board.scenes.slice(0, 25).map((scene) => ({
        default: scene.id === board.active_scene_id,
        emoji: scene.emoji || undefined,
        label: scene.name.slice(0, 100),
        value: `${scene.source}:${scene.id}`,
      })),
      placeholder: 'Switch scene…',
    });
  }

  const nextPage = nextBoardPage(page);
  const controlRow = components.createActionRow();
  controlRow.createButton({
    customId: boardId('page', nextPage),
    emoji: '📂',
    label: pageButtonLabel(nextPage),
    style: MessageComponentButtonStyles.PRIMARY,
  });
  controlRow.createButton({
    customId: boardId('stop', page),
    emoji: '⏹',
    label: 'Stop SFX',
    style: MessageComponentButtonStyles.SECONDARY,
  });
  controlRow.createButton({
    customId: boardId('next', page),
    disabled: trackCount <= 1,
    emoji: '⏭',
    label: 'Next Track',
    style: MessageComponentButtonStyles.SECONDARY,
  });
  controlRow.createButton({
    customId: boardId('refresh', page),
    emoji: '🔄',
    style: MessageComponentButtonStyles.SECONDARY,
  });
  controlRow.createButton({
    label: 'Web Mixer',
    style: MessageComponentButtonStyles.LINK,
    url: mixerWebUrl(board.community_id),
  });

  return {
    components,
    componentsInside: true,
    description,
  };
}

export async function createTabletopBoardReply(
  context: Command.Context | Interaction.InteractionContext,
  guildId: string,
  options: {ephemeral?: boolean, page?: TabletopBoardPage, statusLine?: string} = {},
) {
  const board = await fetchGuildTabletopBoard(context, guildId);
  const display = renderTabletopBoard(board, options.page ?? 'quick', options.statusLine);
  return displayReply(context, {
    ...display,
    ...(options.ephemeral ? {ephemeral: true} : {}),
  });
}

function formatActionError(error: any): string {
  const apiError = error?.raw?.message || error?.message;
  return `${StatusEmojis.WARNING} ${apiError ? String(apiError) : 'Something went wrong.'}`;
}

export async function onTabletopBoardComponent(context: ComponentContext) {
  const translator = getCachedTranslator(context);
  const { translate } = translator;
  const replyEphemeral = (content: string) => {
    return context.respond(
      InteractionCallbackTypes.CHANNEL_MESSAGE_WITH_SOURCE,
      renderEphemeralDisplay(context, translator, {description: content}),
    );
  };
  const followUpEphemeral = (content: string) => {
    return context.createMessage(
      renderEphemeralDisplay(context, translator, {description: content}),
    );
  };

  const guildId = context.guildId;
  if (!guildId) {
    return replyEphemeral('This quick soundboard only works inside a server.');
  }

  const [ , action, pageRaw, ...rest ] = context.customId.split('.');
  const page = parseBoardPage(pageRaw);

  if (action === 'page' || action === 'refresh') {
    await context.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);
    const board = await fetchGuildTabletopBoard(context, guildId);
    const display = renderTabletopBoard(board, page);
    const invokerId = (context.interaction.message) ? await findCommandInvokerId(context, context.interaction.message) : null;
    return displayReply(context, display, {invokerId: invokerId || undefined});
  }

  const member = context.member;
  const channel = member && member.voiceState && member.voiceState.channel;
  const guild = VoiceNode.guilds.get(guildId);
  const botChannelId = guild?.channelId || guild?.joiningChannelId;

  if (!channel) {
    return replyEphemeral(
      botChannelId
        ? translate('music_controls.join_my_channel', {channel: `<#${botChannelId}>`})
        : 'Join a voice channel first to use the tabletop board.',
    );
  }
  if (botChannelId && channel.id !== botChannelId) {
    return replyEphemeral(translate('music_controls.join_my_channel', {channel: `<#${botChannelId}>`}));
  }

  const isManager = canManageMusic(member);
  await context.respond(InteractionCallbackTypes.DEFERRED_UPDATE_MESSAGE);

  let statusLine: string | undefined;
  try {
    const actor = await UserStore.getOrFetch(context, context.userId);
    if (!actor) {
      return followUpEphemeral('Could not load your NotSoBot account.');
    }
    if (action === 'sfx') {
      const sourceCode = rest[0] || '';
      const assetId = rest.slice(1).join('.');
      const source = CODE_TO_SOURCE[sourceCode];
      if (!source || !assetId) {
        return followUpEphemeral('Invalid sound pad.');
      }
      const res = await postGuildTabletopSfx(context, guildId, {
        action: 'trigger',
        assetId,
        canManageMusic: isManager,
        channelId: channel.id,
        source,
        userId: actor.id,
      });
      statusLine = `🔊 Last: ${res.emoji ? `${res.emoji} ` : ''}**${Markup.escape.all(res.name || 'Sound')}** · <@${context.userId}>`;
    } else if (action === 'stop') {
      await postGuildTabletopSfx(context, guildId, {
        action: 'stop_all',
        canManageMusic: isManager,
        channelId: channel.id,
        userId: actor.id,
      });
      statusLine = `⏹ Stopped all SFX · <@${context.userId}>`;
    } else if (action === 'intensity') {
      const presetKey = rest[0] || '';
      const nextIntensity = parseIntensityArg(presetKey);
      if (nextIntensity === null) {
        return followUpEphemeral('Invalid intensity preset.');
      }
      const res = await postGuildTabletopMusicIntensity(context, guildId, {
        canManageMusic: isManager,
        channelId: channel.id,
        intensity: nextIntensity,
        userId: actor.id,
      });
      statusLine = `🎚️ Intensity: **${formatIntensityLabel(res.intensity)}** · <@${context.userId}>`;
    } else if (action === 'next') {
      const res = await postGuildTabletopMusicNext(context, guildId, {
        canManageMusic: isManager,
        channelId: channel.id,
        userId: actor.id,
      });
      statusLine = `⏭ Track ${res.track_index + 1}/${res.track_count}: **${Markup.escape.all(res.title)}** · <@${context.userId}>`;
    } else if (action === 'scene') {
      const selected = (context.data.values || [])[0] || '';
      const colonIdx = selected.indexOf(':');
      const sourceRaw = (colonIdx > 0) ? selected.slice(0, colonIdx) : '';
      const sceneId = (colonIdx > 0) ? selected.slice(colonIdx + 1) : '';
      if ((sourceRaw !== 'starter' && sourceRaw !== 'community' && sourceRaw !== 'guild') || !sceneId) {
        return followUpEphemeral('Invalid scene selection.');
      }
      const updated = await postGuildTabletopScene(context, guildId, {
        canManageMusic: isManager,
        channelId: channel.id,
        sceneId,
        source: sourceRaw,
        userId: actor.id,
      });
      const activeScene = updated.scenes.find((s) => s.id === updated.active_scene_id);
      const display = renderTabletopBoard(
        updated,
        page,
        activeScene
          ? `🎭 Loaded ${activeScene.emoji ? `${activeScene.emoji} ` : ''}**${Markup.escape.all(activeScene.name)}** · <@${context.userId}>`
          : undefined,
      );
      const invokerId = (context.interaction.message) ? await findCommandInvokerId(context, context.interaction.message) : null;
      return displayReply(context, display, {invokerId: invokerId || undefined});
    } else {
      return;
    }
  } catch (error) {
    return followUpEphemeral(formatActionError(error));
  }

  const board = await fetchGuildTabletopBoard(context, guildId);
  const display = renderTabletopBoard(board, page, statusLine);
  const invokerId = (context.interaction.message) ? await findCommandInvokerId(context, context.interaction.message) : null;
  return displayReply(context, display, {invokerId: invokerId || undefined});
}
