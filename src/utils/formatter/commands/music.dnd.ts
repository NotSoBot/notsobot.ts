import { Command, Interaction } from 'detritus-client';

import { displayDetails, displayReply } from '../../../utils';
import VoiceNode from '../../../voicenode';
import { getTranslator } from '../../i18n';


export const COMMAND_ID = 'music.dnd';

export type DndModeArg = 'on' | 'off' | 'status';

export interface CommandArgs {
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
    return displayReply(context, {
      description: displayDetails([
        active
          ? '**Tabletop / D&D Mode is active.** Normal music queue and NotSoAI TTS are paused.'
          : 'Tabletop / D&D Mode is off (normal music mode).',
        '-# Open the NotSoBot Activity → **Tabletop Mixer** to layer music, ambience, scenes, and sound effects together.',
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
        : 'Join a voice channel first to toggle Tabletop / D&D Mode.',
    });
  }
  if (botChannelId && channel.id !== botChannelId) {
    return displayReply(context, {description: translate('music_controls.join_my_channel', {channel: `<#${botChannelId}>`})});
  }

  const enable = (args.mode === 'on') ? true : (args.mode === 'off') ? false : !active;
  const nextMode = (enable) ? 'tabletop' : 'music';
  await VoiceNode.setMode(guildId, nextMode, channel.id);

  if (enable) {
    return displayReply(context, {
      description: displayDetails([
        `Enabled **Tabletop / D&D Mode** in <#${channel.id}>.`,
        '-# Normal music and NotSoAI TTS are paused while active. Open the NotSoBot Activity → **Tabletop Mixer** to blend music, ambience, and sound effects with your party.',
      ]),
    });
  }

  return displayReply(context, {
    description: displayDetails([
      'Disabled **Tabletop / D&D Mode** and returned to normal music mode.',
      '-# Any paused or queued tracks will resume automatically.',
    ]),
  });
}
