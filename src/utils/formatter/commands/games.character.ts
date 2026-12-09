import { Interaction } from 'detritus-client';
import { Embed, Markup } from 'detritus-client/lib/utils';

import { fetchBotUserCharacters, postBotUserCharacterRoll } from '../../../api';
import { RestResponsesRaw } from '../../../api/types';
import UserStore from '../../../stores/users';
import { createUserEmbed, editOrReply } from '../../../utils';


export const COMMAND_ID = 'games.character';

const VAULT_URL = 'https://notsobot.com/dashboard/characters';


function pickCharacter(
  items: Array<RestResponsesRaw.BotCharacterRecord>,
  query?: string,
): RestResponsesRaw.BotCharacterRecord | null {
  if (!items.length) {
    return null;
  }
  if (!query) {
    return items[0];
  }
  const needle = query.trim().toLowerCase();
  return items.find((c) => c.name.toLowerCase().includes(needle) || c.id === query) ?? items[0];
}


export async function viewMessage(
  context: Interaction.InteractionContext,
  args: {character?: string},
) {
  const user = await UserStore.getOrFetch(context, context.userId);
  const { items } = (user) ? await fetchBotUserCharacters(context, user.id) : {items: []};
  const hero = pickCharacter(items, args.character);
  const embed: Embed = createUserEmbed(context.user);

  if (!hero) {
    embed.setTitle('No Characters in Vault');
    embed.setDescription(`Forge a 5e SRD character in under 30 seconds at ${VAULT_URL}`);
    return editOrReply(context, {embed});
  }

  const d = hero.derived;
  embed.setTitle(`${Markup.escape.all(hero.name)} · Level ${d.level} ${hero.class_id}`);
  embed.setDescription([
    `AC ${Markup.bold(String(d.armor_class))} (${Markup.escape.all(d.ac_source)})`,
    `HP ${Markup.bold(`${d.hp_current}/${d.hp_max}`)} · Speed ${d.speed_label}`,
    `Passive Perception ${d.passive_perception} · Insight ${d.passive_insight}`,
  ].join('\n'));

  if (d.active_weapons.length > 0) {
    embed.addField(
      'Active Weapons',
      d.active_weapons.map((w) => `${Markup.bold(Markup.escape.all(w.name))}: +${w.attack_bonus} (${w.damage_expr} ${w.damage_type})`).join('\n'),
      false,
    );
  }
  embed.setFooter(`Full sheet & builder: ${VAULT_URL}`);
  return editOrReply(context, {embed});
}


export async function listMessage(context: Interaction.InteractionContext) {
  const user = await UserStore.getOrFetch(context, context.userId);
  const { items } = (user) ? await fetchBotUserCharacters(context, user.id) : {items: []};
  const embed: Embed = createUserEmbed(context.user);
  embed.setTitle('Your Character Vault');
  if (!items.length) {
    embed.setDescription(`No heroes forged yet. Open ${VAULT_URL} to start.`);
  } else {
    embed.setDescription(
      items.slice(0, 12).map((c) =>
        `• ${Markup.bold(Markup.escape.all(c.name))} — Lv.${c.derived.level} ${c.class_id} (AC ${c.derived.armor_class}, HP ${c.derived.hp_current}/${c.derived.hp_max})`,
      ).join('\n'),
    );
  }
  embed.setFooter(VAULT_URL);
  return editOrReply(context, {embed});
}


export async function rollMessage(
  context: Interaction.InteractionContext,
  args: {
    action_type: 'initiative' | 'ability' | 'save' | 'skill' | 'weapon' | 'spell',
    character?: string,
    mode?: 'normal' | 'adv' | 'dis',
    target?: string,
  },
) {
  const user = await UserStore.getOrFetch(context, context.userId);
  const { items } = (user) ? await fetchBotUserCharacters(context, user.id) : {items: []};
  const hero = pickCharacter(items, args.character);
  if (!user || !hero) {
    return editOrReply(context, `No characters found in your vault yet. Create one at ${VAULT_URL}`);
  }

  const { result } = await postBotUserCharacterRoll(context, user.id, hero.id, {
    action_type: args.action_type,
    target_id: args.target,
    mode: args.mode || 'normal',
  });

  const embed: Embed = createUserEmbed(context.user);
  embed.setTitle(`${Markup.escape.all(hero.name)} · ${Markup.escape.all(result.label)}`);
  const lines: Array<string> = [];
  if (result.roll) {
    lines.push(`Result: ${Markup.bold(String(result.roll.total))} (${result.roll.summary_text})`);
  }
  if (result.attack) {
    lines.push(`Attack: ${Markup.bold(String(result.attack.total))} (${result.attack.summary_text})`);
  }
  if (result.damage) {
    lines.push(`Damage: ${Markup.bold(String(result.damage.total))} (${result.damage.summary_text})`);
  }
  if (result.heal) {
    lines.push(`Heal: ${Markup.bold(`+${result.heal.total}`)}`);
  }
  if (typeof result.ammo_remaining === 'number') {
    lines.push(`Ammo remaining: ${result.ammo_remaining}`);
  }
  embed.setDescription(lines.join('\n') || 'Action rolled.');
  return editOrReply(context, {embed});
}
