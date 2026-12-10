import { Interaction } from 'detritus-client';
import { ApplicationIntegrationTypes, InteractionContextTypes } from 'detritus-client/lib/constants';

import { Formatter } from '../../../utils';

import { BaseSlashCommand } from '../basecommand';


// split out of /music, which is at Discord's 25 subcommand cap, the id stays `music.dnd`
export default class MusicTabletopCommand extends BaseSlashCommand {
  description = 'Toggle Tabletop audio mode (pauses normal music & TTS)';
  metadata = {
    id: Formatter.Commands.MusicDnd.COMMAND_ID,
  };
  name = 'music-tabletop';

  contexts = [
    InteractionContextTypes.GUILD,
  ];
  integrationTypes = [
    ApplicationIntegrationTypes.GUILD_INSTALL,
  ];

  constructor() {
    super({
      options: [
        {
          name: 'mode',
          description: 'Turn Tabletop mode on/off, check status, or post a quick soundboard',
          choices: [
            {name: 'on', value: 'on'},
            {name: 'off', value: 'off'},
            {name: 'status', value: 'status'},
            {name: 'board (chat quick-SFX buttons)', value: 'board'},
            {name: 'pad (private quick-SFX buttons)', value: 'pad'},
          ],
        },
        {
          name: 'intensity',
          description: 'Adaptive music mood: explore (20%), tension (55%), combat (95%), or 0–100',
          onAutoComplete: async (context) => {
            const raw = String(context.value || '').trim().toLowerCase();
            const presets = [
              {name: 'Explore (20%) — Calm & atmospheric', value: 'explore'},
              {name: 'Tension (55%) — Investigation & pulse', value: 'tension'},
              {name: 'Combat (95%) — Boss & battle climax', value: 'combat'},
            ];
            const filtered = raw
              ? presets.filter((p) => p.name.toLowerCase().includes(raw) || p.value.includes(raw))
              : presets;
            const num = Number(raw.replace(/%$/, ''));
            if (raw && Number.isFinite(num) && num >= 0 && num <= 100) {
              const pct = Math.round(num);
              filtered.unshift({name: `Custom intensity (${pct}%)`, value: String(pct)});
            }
            return context.respond({choices: filtered.slice(0, 25)});
          },
        },
      ],
    });
  }

  async run(context: Interaction.InteractionContext, args: Formatter.Commands.MusicDnd.CommandArgs) {
    return Formatter.Commands.MusicDnd.createMessage(context, args);
  }
}
