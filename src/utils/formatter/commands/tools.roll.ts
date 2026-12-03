import { Interaction } from 'detritus-client';
import { MessageFlags } from 'detritus-client/lib/constants';
import { Embed, Markup } from 'detritus-client/lib/utils';

import { postSrdRoll } from '../../../api';
import { createUserEmbed, editOrReply } from '../../../utils';


export const COMMAND_ID = 'tools.roll';

export interface CommandArgs {
  crit?: boolean;
  expression: string;
  label?: string;
  mode?: 'normal' | 'adv' | 'dis';
  private?: boolean;
}


export async function createMessage(
  context: Interaction.InteractionContext,
  args: CommandArgs,
) {
  const result = await postSrdRoll(context, {
    expression: args.expression,
    mode: args.mode || 'normal',
    crit: Boolean(args.crit),
    label: args.label,
  });

  const embed: Embed = createUserEmbed(context.user);
  const titleParts = [result.label ? `${result.label}` : 'Dice Roll'];
  if (result.mode === 'adv') {
    titleParts.push('· Advantage');
  } else if (result.mode === 'dis') {
    titleParts.push('· Disadvantage');
  }
  if (result.crit) {
    titleParts.push('· Crit');
  }
  embed.setTitle(titleParts.join(' '));

  const outcomeTag = result.is_nat20
    ? ' · Natural 20'
    : result.is_nat1
      ? ' · Natural 1'
      : '';

  embed.setDescription([
    `${Markup.bold(String(result.total))}${outcomeTag}`,
    Markup.codeblock(result.summary_text || result.expression),
  ].join('\n'));

  const dmgTypes = Object.entries(result.by_damage_type || {});
  if (dmgTypes.length > 0) {
    embed.addField(
      'Damage Breakdown',
      dmgTypes.map(([kind, total]) => `${kind}: ${Markup.bold(String(total))}`).join(' · '),
      false,
    );
  }

  return editOrReply(context, {
    embed,
    flags: args.private ? MessageFlags.EPHEMERAL : undefined,
  });
}
