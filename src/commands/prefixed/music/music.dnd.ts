import { Command, CommandClient } from 'detritus-client';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';

import { BaseCommand } from '../basecommand';


export const COMMAND_NAME = 'music tabletop';

function parseDndMode(value: string): Formatter.Commands.MusicDnd.DndModeArg | undefined {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'on' || normalized === 'enable') {
    return 'on';
  }
  if (normalized === 'off' || normalized === 'disable') {
    return 'off';
  }
  if (normalized === 'status') {
    return 'status';
  }
  if (normalized === 'board') {
    return 'board';
  }
  if (normalized === 'pad') {
    return 'pad';
  }
  return undefined;
}

export default class MusicDndCommand extends BaseCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      disableDm: true,
      label: 'mode',
      metadata: {
        description: 'Toggle Tabletop audio mode (pauses normal music & NotSoAI TTS)',
        examples: [
          COMMAND_NAME,
          `${COMMAND_NAME} on`,
          `${COMMAND_NAME} off`,
          `${COMMAND_NAME} status`,
          `${COMMAND_NAME} board`,
        ],
        category: CommandCategories.MUSIC,
        id: Formatter.Commands.MusicDnd.COMMAND_ID,
        usage: '?(on|off|status|board|pad)',
      },
      type: parseDndMode,
    });
  }

  async run(context: Command.Context, args: {mode?: Formatter.Commands.MusicDnd.DndModeArg}) {
    return Formatter.Commands.MusicDnd.createMessage(context, {mode: args.mode ?? null});
  }
}
