import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import UserStore from '../../../stores/users';
import UserSettingsStore from '../../../stores/usersettings';
import { getTranslator } from '../../i18n';

import { fetchUserLLMMemories } from '../../../api';
import { EmbedColors, StatusEmojis } from '../../../constants';
import { DisplayPayload, displayReply } from '../../../utils';


export const COMMAND_ID = 'settings.ai.memory.list';

// same as the api's `MAX_LLM_MEMORY_AMOUNT_GLOBAL` and `MAX_LLM_MEMORY_AMOUNT_SERVER`: global ones, and more for each server
export const MAX_MEMORIES_GLOBAL = 25;
export const MAX_MEMORIES_SERVER = 15;

export interface CommandArgs {

}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);

  const user = await UserStore.getOrFetch(context, context.userId);
  if (!user) {
    return displayReply(context, {
      color: EmbedColors.ERROR,
      description: translate('settings_set_ai_memory.memory_is_off'),
      ephemeral: true,
    });
  }
  const [ response, settings ] = await Promise.all([
    fetchUserLLMMemories(context, user.id),
    UserSettingsStore.getOrFetchByDiscordId(context, context.userId),
  ]);

  const description: Array<string> = [];
  if (settings && settings.ml_llm_memory_disabled) {
    description.push(`${StatusEmojis.WARNING} ${translate('settings_ai_memory.memory_is_off')}`, '');
  }
  if (response.memories.length) {
    // the numbers are what NotSoAI and `forget` use, the same ones the api counts by
    for (let memory of response.memories) {
      const line = `${Markup.bold(String(memory.position))}: ${Markup.codestring(memory.content)}`;
      description.push((memory.community_id) ? `${line} ${translate('settings_ai_memory.this_server_only')}` : line);
    }
  } else {
    description.push(translate('settings_ai_memory.nothing_yet'));
  }

  const payload: DisplayPayload = {
    color: EmbedColors.DEFAULT,
    description: description.join('\n'),
    ephemeral: true,
    footer: translate('settings_ai_memory.footer', {
      count: response.count.toLocaleString(language),
      // what this list can hold: the global ones, plus this server's in a server
      max: (MAX_MEMORIES_GLOBAL + ((context.guildId) ? MAX_MEMORIES_SERVER : 0)).toLocaleString(language),
    }),
    title: translate('settings_ai_memory.title'),
  };
  return displayReply(context, payload);
}
