import { Command, CommandClient } from 'detritus-client';

import { CommandCategories } from '../../../constants';
import { Formatter } from '../../../utils';

import { BaseCommand } from '../basecommand';


export const COMMAND_NAME = 'bsod';

export default class BsodCommand extends BaseCommand {
  constructor(client: CommandClient) {
    super(client, {
      name: COMMAND_NAME,

      aliases: ['bluescreen', 'bsodgen'],

      args: [
        {name: '64', aliases: ['x64', '64bit'], label: 'bit64', type: Boolean, metadata: {description: '64-bit stop parameters on NT to 7'}},
        {name: 'aspect', aliases: ['a', 'ratio'], metadata: {description: '16:9, 4:3 or 9:16 (default: 16:9, phone is always 9:16)'}},
        {name: 'bg', aliases: ['background'], metadata: {description: 'background color, #hex or r,g,b (overrides -theme)'}},
        {name: 'code', aliases: ['c', 'stop', 'stopcode'], metadata: {description: 'stop code name, 9x exception like 0E, hex like 0x7E, or random'}},
        {name: 'crt', type: Boolean, metadata: {description: 'draw CRT scanlines over it'}},
        {name: 'driver', aliases: ['d', 'file'], metadata: {description: 'the file that failed, like nvlddmkm.sys'}},
        {name: 'face', metadata: {description: 'the emoticon on 8, 10, 11 and phone (default: :( )'}},
        {name: 'fg', aliases: ['foreground', 'textcolor'], metadata: {description: 'text color, #hex or r,g,b'}},
        {name: 'format', aliases: ['f', 'screen'], metadata: {description: 'stop, winlogon, registry, halted, boot, recovery, repair, close, busy, protection, pbsod, psad, pupdate, gears, offline, qmr (default: stop)'}},
        {name: 'noface', type: Boolean, metadata: {description: 'hide the emoticon'}},
        {name: 'nopercent', type: Boolean, metadata: {description: 'hide the progress'}},
        {name: 'noqr', type: Boolean, metadata: {description: 'hide the QR code'}},
        {name: 'os', aliases: ['system', 'windows', 'w'], metadata: {description: '1, 3, nt, 9x, 2000, xp, 7, 8, phone, xbox, 10, 11, 24h2 (default: 10)'}},
        {name: 'params', aliases: ['parameters'], metadata: {description: 'up to 4 stop parameters in hex, like 0x0A,0x02'}},
        {name: 'percent', aliases: ['p', 'progress'], type: Number, metadata: {description: 'progress where the screen shows one, 0 to 100'}},
        {name: 'qr', metadata: {description: 'what the QR code opens on 10, 11 and phone'}},
        {name: 'res', aliases: ['r', 'resolution'], metadata: {description: '720, 1080, 1440 or 2160 on the short side (default: 1080)'}},
        {name: 'seed', type: Number, metadata: {description: 'a number to draw the same made-up addresses again'}},
        {name: 'style', aliases: ['s'], metadata: {description: 'authentic, win31, mac, guru, sad or systemd (default: authentic)'}},
        {name: 'theme', metadata: {description: 'authentic, blue, classic, ntblue, navy, cerulean, black, green, red, orange, purple, yellow, white or recovery'}},
        {name: 'title', metadata: {description: 'the title line on 3.x, 9x, close program, recovery and repair'}},
        {name: 'url', aliases: ['u'], metadata: {description: 'the "visit" link shown under the message'}},
      ],
      label: 'text',
      metadata: {
        category: CommandCategories.EFFECTS,
        credits: Formatter.Commands.MediaICreateBsod.CREDITS,
        description: 'Make a fake Windows blue screen, from Windows 1.01 to 11 24H2',
        examples: [
          COMMAND_NAME,
          `${COMMAND_NAME} Your PC ran into a problem because it ran out of snacks. -code random`,
          `${COMMAND_NAME} -os xp -code irql not less or equal -driver nvlddmkm.sys -64`,
          `${COMMAND_NAME} -os 95 -format close -title Program Not Responding`,
          `${COMMAND_NAME} -os 11 -theme black -face :) -percent 42 -aspect 4:3 -crt`,
          `${COMMAND_NAME} -os 24h2 -format qmr`,
        ],
        id: Formatter.Commands.MediaICreateBsod.COMMAND_ID,
        usage: '(...text) (-os <windows>) (-format <screen>) (-style <style>) (-theme <theme>) (-bg <color>) (-fg <color>) (-code <stop code>) (-driver <file>) (-title <text>) (-percent <0-100>) (-nopercent) (-face <text>) (-noface) (-qr <text>) (-noqr) (-url <text>) (-params <a,b,c,d>) (-64) (-aspect <16:9|4:3|9:16>) (-res <720|1080|1440|2160>) (-crt) (-seed <number>)',
      },
    });
  }

  async run(context: Command.Context, args: Formatter.Commands.MediaICreateBsod.CommandArgs) {
    return Formatter.Commands.MediaICreateBsod.createMessage(context, args);
  }
}
