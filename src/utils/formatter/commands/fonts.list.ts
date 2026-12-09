import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import CommunitySettingsStore from '../../../stores/communitysettings';
import SavedFontsStore from '../../../stores/savedfonts';
import { Translator, getTranslator } from '../../i18n';

import { fetchSavedFonts } from '../../../api';
import { RestResponsesRaw } from '../../../api/types';
import { DiscordSkuIds, EmbedColors } from '../../../constants';
import {
  displayDetailsLine,
  displayReply,
  displayTimestamp,
  formatMemory,
  getPremiumUpsellSku,
  linkPremiumSkuName,
} from '../../../utils';
import { normalizeSavedFontName } from '../../parameters/fonts';
import { UpsellFeatures, recordUpsell } from '../../../usageevents';


export const COMMAND_ID = 'fonts.list';

export interface CommandArgs {
  // the server's instead of their own (`server fonts`), any member can list them
  server?: boolean,
}

// the saved fonts a change applies to, the server's (`server`) or their own. null after replying why it can't
export async function fetchScopedFonts(
  context: Command.Context | Interaction.InteractionContext,
  translator: Translator,
  server?: boolean,
): Promise<null | {communityId?: string, fonts: RestResponsesRaw.SavedFonts | null, guildId?: string}> {
  const { translate } = translator;
  if (server) {
    if (!context.guildId) {
      await displayReply(context, {description: translate('fonts.server_only'), ephemeral: true});
      return null;
    }
    // the api trusts the bot with this, anyone in the server could list them but only managers change them
    if (!context.user.isClientOwner && (!context.member || !context.member.canManageGuild)) {
      await displayReply(context, {description: translate('fonts.server_needs_manage'), ephemeral: true});
      return null;
    }
  }

  const community = (server) ? await CommunitySettingsStore.getOrFetch(context, context.guildId!) : null;
  const communityId = community?.id;

  // fresh, someone else (or the dashboard) could have changed them since they were cached
  const payload = await fetchSavedFonts(context, {communityId});
  if (payload.user) {
    SavedFontsStore.insert(context, payload.user);
  }
  if (payload.guild && context.guildId) {
    SavedFontsStore.insert(context, payload.guild, context.guildId);
  }
  if (server) {
    return {communityId, fonts: payload.guild, guildId: context.guildId!};
  }
  return {fonts: payload.user};
}

export function findScopedFont(fonts: RestResponsesRaw.SavedFonts | null, name: string): RestResponsesRaw.SavedFont | null {
  const normalized = normalizeSavedFontName(name);
  return (fonts) ? fonts.items.find((font) => font.name === normalized) || null : null;
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);
  if (args.server && !context.guildId) {
    return displayReply(context, {description: translate('fonts.server_only'), ephemeral: true});
  }

  const community = (args.server && context.guildId) ? await CommunitySettingsStore.getOrFetch(context, context.guildId) : null;
  const payload = await fetchSavedFonts(context, {communityId: community?.id});
  if (payload.user) {
    SavedFontsStore.insert(context, payload.user);
  }
  if (payload.guild && context.guildId) {
    SavedFontsStore.insert(context, payload.guild, context.guildId);
  }
  const fonts = (args.server) ? payload.guild : payload.user;

  const lines: Array<string> = [];
  if (fonts && fonts.items.length) {
    for (let font of fonts.items) {
      lines.push(displayDetailsLine([
        Markup.codestring(font.name),
        formatMemory(font.size, (font.size < 1024 * 1024) ? 0 : 1),
        displayTimestamp(font.created),
      ]));
    }
  } else {
    lines.push(translate('fonts.list_empty'));
  }
  // a user's own fonts need premium, a server's need someone's premium server slot (plus), with the tier linked to its
  // store page for anyone without it
  if (fonts && !fonts.premium) {
    let linked = false;
    if (args.server) {
      lines.push(`-# ${translate('fonts.list_server_needs_premium')}`);
      const text = translate('errors.upsell.premium_server');
      const skuId = await getPremiumUpsellSku(context, DiscordSkuIds.USER_NOTSOPREMIUM_PLUS);
      lines.push(`-# ${(skuId) ? linkPremiumSkuName(context, text, skuId) : text}`);
      linked = !!skuId;
    } else {
      const text = translate('fonts.list_needs_premium');
      const skuId = await getPremiumUpsellSku(context, DiscordSkuIds.USER_NOTSOPREMIUM);
      lines.push(`-# ${(skuId) ? linkPremiumSkuName(context, text, skuId) : text}`);
      linked = !!skuId;
    }
    if (linked) {
      recordUpsell(context, UpsellFeatures.FONTS);
    }
  }

  const count = (fonts) ? ` (${fonts.items.length.toLocaleString(language)}/${fonts.limit.toLocaleString(language)})` : '';
  const example = fonts?.items[0]?.name || 'comic';
  return displayReply(context, {
    color: EmbedColors.DEFAULT,
    description: lines.join('\n'),
    note: translate('fonts.note', {example: Markup.codestring(`loadfont ${example}`)}),
    title: `${translate('fonts.list_title')} • ${translate((args.server) ? 'fonts.list_server' : 'fonts.list_yours')}${count}`,
  });
}
