import * as moment from 'moment';

import { Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';

import { mediaAVToolsFSKDecode } from '../../../api';
import {
  DateMomentOptions,
  EmbedBrands,
  EmbedColors,
  MOMENT_FORMAT,
  MediaFSKModes,
  MediaFSKModesToText,
} from '../../../constants';
import { DisplayPayload, displayReply } from '../../../utils';
import { getTranslator } from '../../i18n';


export const COMMAND_ID = 'media.av.tools.fsk.decode';

export interface CommandArgs {
  isEphemeral?: boolean,
  mode?: MediaFSKModes,
  url: string,
}

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
  args: CommandArgs,
) {
  const { language, translate } = await getTranslator(context);

  const { duration, mode, text } = await mediaAVToolsFSKDecode(context, {
    mode: args.mode,
    url: args.url,
  });

  const durationText = moment.duration(duration, 'milliseconds').format(MOMENT_FORMAT, DateMomentOptions);
  const modeLabel = translate(`choices.media_fsk_modes.${mode}`) || MediaFSKModesToText[mode] || mode;

  const files: Array<{filename: string, value: string}> = [];
  let description = '';
  if (2000 < text.length) {
    files.push({filename: 'fsk.txt', value: text});
    description = translate('tools_fsk.characters', {text_count: text.length.toLocaleString(language)});
  } else {
    description = Markup.codeblock(text);
  }

  const payload: DisplayPayload = {
    color: EmbedColors.DEFAULT,
    description,
    footer: translate('tools_fsk.footer', {mode: modeLabel}),
    footerIconUrl: EmbedBrands.NOTSOBOT,
    title: translate('tools_fsk.title', {durationText, mode: modeLabel}).trim(),
  };

  return displayReply(context, {...payload, ephemeral: args.isEphemeral, files: (files.length) ? files : undefined});
}
