import { Command, Interaction } from 'detritus-client';
import { MessageComponentButtonStyles } from 'detritus-client/lib/constants';
import { Components, Markup } from 'detritus-client/lib/utils';

import { postGuildTabletopMusicIntensity } from '../../../api';
import { StatusEmojis } from '../../../constants';
import CommunitySettingsStore from '../../../stores/communitysettings';
import UserStore from '../../../stores/users';
import { displayDetails, displayReply } from '../../../utils';
import VoiceNode from '../../../voicenode';
import { getTranslator } from '../../i18n';

import { canManageMusic } from './music.shared';
import { createTabletopBoardReply, formatIntensityLabel, mixerWebUrl, parseIntensityArg } from './music.tabletop.board';


export const COMMAND_ID = 'music.dnd';

export type DndModeArg = 'on' | 'off' | 'status' | 'board' | 'pad';

export interface CommandArgs {
  intensity?: null | string,
  mode?: DndModeArg | null,
}

export async function createMessage(context: Command.Context | Interaction.InteractionContext, args: CommandArgs = {}) {
  const { translate } = await getTranslator(context);
  const guildId = context.guildId;
  if (!guildId) {
    return displayReply(context, {description: translate('music.nothing_playing')});
  }

  const guild = VoiceNode.guilds.get(guildId);
  const active = VoiceNode.isTabletop(guildId);

  if (args.mode === 'status') {
    const components = new Components();
    components.createButton({
      label: 'Open Web Mixer',
      style: MessageComponentButtonStyles.LINK,
      url: mixerWebUrl((await CommunitySettingsStore.getOrFetch(context, guildId))?.id),
    });
    return displayReply(context, {
      components,
      componentsInside: true,
      description: displayDetails([
        active
          ? '**Tabletop Mode is active.** Normal music queue and NotSoAI TTS are paused.'
          : 'Tabletop Mode is off (normal music mode).',
        '-# Run `/music-tabletop board` for quick SFX buttons in chat, or open the **Tabletop Mixer** in the Activity / Web.',
      ]),
    });
  }

  const member = context.member;
  const channel = member && member.voiceState && member.voiceState.channel;
  const botChannelId = guild?.channelId || guild?.joiningChannelId;

  if (!channel) {
    return displayReply(context, {
      description: botChannelId
        ? translate('music_controls.join_my_channel', {channel: `<#${botChannelId}>`})
        : 'Join a voice channel first to toggle Tabletop Mode.',
    });
  }
  if (botChannelId && channel.id !== botChannelId) {
    return displayReply(context, {description: translate('music_controls.join_my_channel', {channel: `<#${botChannelId}>`})});
  }

  if (args.intensity && !args.mode) {
    const parsed = parseIntensityArg(args.intensity);
    if (parsed === null) {
      return displayReply(context, {
        description: `${StatusEmojis.WARNING} Provide \`explore\` (20%), \`tension\` (55%), \`combat\` (95%), or a percentage from \`0\` to \`100\`.`,
      });
    }
    try {
      const actor = await UserStore.getOrFetch(context, context.userId);
      if (!actor) {
        throw new Error('Could not load your NotSoBot account.');
      }
      const res = await postGuildTabletopMusicIntensity(context, guildId, {
        canManageMusic: canManageMusic(member),
        channelId: channel.id,
        intensity: parsed,
        userId: actor.id,
      });
      return displayReply(context, {
        description: displayDetails([
          `🎚️ **${Markup.escape.all(res.title)}** intensity set to **${formatIntensityLabel(res.intensity)}**`,
          '-# Layers transition live on the beat in voice.',
        ]),
      });
    } catch (error: any) {
      const msg = error?.raw?.message || error?.message || 'Could not update adaptive intensity.';
      return displayReply(context, {
        description: `${StatusEmojis.WARNING} ${String(msg)}`,
      });
    }
  }

  if (args.mode === 'board' || args.mode === 'pad') {
    if (!active) {
      await VoiceNode.setMode(guildId, 'tabletop', channel.id);
    }
    return createTabletopBoardReply(context, guildId, {
      ephemeral: args.mode === 'pad' && context instanceof Interaction.InteractionContext,
    });
  }

  const enable = (args.mode === 'on') ? true : (args.mode === 'off') ? false : !active;
  const nextMode = (enable) ? 'tabletop' : 'music';
  await VoiceNode.setMode(guildId, nextMode, channel.id);

  if (enable) {
    const components = new Components();
    components.createButton({
      label: 'Open Web Mixer',
      style: MessageComponentButtonStyles.LINK,
      url: mixerWebUrl((await CommunitySettingsStore.getOrFetch(context, guildId))?.id),
    });
    return displayReply(context, {
      components,
      componentsInside: true,
      description: displayDetails([
        `Enabled **Tabletop Mode** in <#${channel.id}>.`,
        '-# Normal music and NotSoAI TTS are paused while active. Use `/music-tabletop board` for quick SFX buttons in chat, or open the **Tabletop Mixer** in the Activity / Web.',
      ]),
    });
  }

  return displayReply(context, {
    description: displayDetails([
      'Disabled **Tabletop Mode** and returned to normal music mode.',
      '-# Any paused or queued tracks will resume automatically.',
    ]),
  });
}
