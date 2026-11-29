import { ClusterClient, Command, Interaction } from 'detritus-client';
import { Markup } from 'detritus-client/lib/utils';
import { SocketStates } from 'detritus-client/lib/constants';

import { DisplayPayload, displayReply, padCodeBlockFromRows, splitTextByAmount } from '../../../utils';


export interface ClusterInformation {
  memory: {
    external: number,
    heapTotal: number,
    heapUsed: number,
    rss: number,
  },
  objects: ClusterObjectInformation,
  ramUsage: number,
  shardsIdentified: number,
}

export interface ClusterObjectInformation {
  applicationEmojis: number,
  applications: number,
  channels: number,
  channelThreads: number,
  emojis: number,
  events: number,
  guilds: number,
  guildScheduledEvents: number,
  members: number,
  memberCount: number,
  messages: number,
  permissionOverwrites: number,
  presences: number,
  presenceActivities: number,
  relationships: number,
  roles: number,
  sessions: number,
  stageInstances: number,
  typings: number,
  users: number,
  voiceCalls: number,
  voiceConnections: number,
  voiceStates: number,
}

export async function getClusterInformation(context: Command.Context | Interaction.InteractionContext): Promise<Array<ClusterInformation>> {
  if (context.manager) {
    const results = await context.manager.broadcastEval((cluster: ClusterClient) => {
      const usage = process.memoryUsage();
      const information: ClusterInformation = {
        memory: usage,
        objects: {
          applicationEmojis: 0,
          applications: 0,
          channels: 0,
          channelThreads: 0,
          emojis: 0,
          events: 0,
          guilds: 0,
          guildScheduledEvents: 0,
          members: 0,
          memberCount: 0,
          messages: 0,
          permissionOverwrites: 0,
          presences: 0,
          presenceActivities: 0,
          relationships: 0,
          roles: 0,
          sessions: 0,
          stageInstances: 0,
          typings: 0,
          users: 0,
          voiceCalls: 0,
          voiceConnections: 0,
          voiceStates: 0,
        },
        // rss is what the os actually charges the process; external already includes arrayBuffers so summing heap fields double counts buffers
        ramUsage: usage.rss,
        shardsIdentified: 0,
      };
      for (let [shardId, shard] of cluster.shards) {
          if (shard.gateway.state === SocketStates.READY) {
            information.shardsIdentified += 1;
          }
          information.objects.applicationEmojis += shard.applicationEmojis.length;
          information.objects.applications += shard.applications.length;
          information.objects.channels += shard.channels.length;
          information.objects.channelThreads += shard.channels.filter((channel) => channel.isGuildThread).length;
          information.objects.emojis += shard.emojis.length;
          information.objects.events += shard.gateway.sequence;
          information.objects.guilds += shard.guilds.length;
          information.objects.guildScheduledEvents += shard.guildScheduledEvents.length;
          information.objects.members += shard.members.length;
          information.objects.memberCount += shard.guilds.reduce((x, guild) => x + guild.memberCount, 0);
          information.objects.messages += shard.messages.length;
          information.objects.permissionOverwrites += shard.channels.reduce((x, channel) => x + channel.permissionOverwrites.length, 0);
          information.objects.presences += shard.presences.length;
          information.objects.presenceActivities += shard.presences.reduce((x, presence) => x + presence.activities.length, 0);
          information.objects.relationships += shard.relationships.length;
          information.objects.roles += shard.roles.length;
          information.objects.sessions += shard.sessions.length;
          information.objects.stageInstances += shard.stageInstances.length;
          information.objects.typings += shard.typings.length;
          information.objects.users += shard.users.length;
          information.objects.voiceCalls += shard.voiceCalls.length;
          information.objects.voiceConnections += shard.voiceConnections.length;
          information.objects.voiceStates += shard.voiceStates.length;
      }
      return information;
    });
    return results;
  }
  return [];
}


export const COMMAND_ID = 'bot.shards';

export async function createMessage(
  context: Command.Context | Interaction.InteractionContext,
) {
  const title: Array<Array<string>> = [
    ['Shard:', String(context.client.shardId)],
  ];
  const rows: Array<Array<string>> = [
    ['C', 'G', 'M', 'RAM'],
  ];

  if (context.manager) {
    title.unshift(['Cluster:', String(context.manager.clusterId)]);

    // a cluster that's restarting (or whose eval failed) has no information in its spot, it's shown as unknown and
    // left out of the totals
    const allResults = await getClusterInformation(context);
    const results = allResults.filter((information) => !!information && !!information.objects);
    for (let clusterId in allResults) {
      const information = allResults[clusterId];
      if (!information || !information.objects) {
        rows.push([clusterId, '?', '?', '?']);
        continue;
      }
      rows.push([
        clusterId,
        String(information.objects.guilds),
        String(information.objects.members),
        `${Math.round(information.ramUsage / 1024 / 1024)}`,
      ]);
    }

    const totalUsage = results.reduce((x: number, info: any) => x + info.ramUsage, 0);
    rows.push([
      'T',
      String(results.reduce((x: number, info: any) => x + info.objects.guilds, 0)),
      String(results.reduce((x: number, info: any) => x + info.objects.members, 0)),
      `${Math.round(totalUsage / 1024 / 1024)}`,
    ]);
  }

  const paddedRows = padCodeBlockFromRows(rows, {join: '| '});
  const largestRow = paddedRows.reduce((x: number, row: string) => Math.max(x, row.length), 0);
  paddedRows.splice(1, 0, '-'.repeat(largestRow));

  const content = [
    padCodeBlockFromRows(title).join('\n') + '\n',
    paddedRows.join('\n'),
  ].join('\n');

  const payload: DisplayPayload = {fields: []};
  {
    const parts = splitTextByAmount(content, 1988, '\n');
    payload.description = Markup.codeblock(parts.shift()!, {language: 'py'});
    {
      const fieldParts = splitTextByAmount(parts.join('\n'), 1012, '\n');
      for (let part of fieldParts) {
        payload.fields!.push({name: '\u200b', value: Markup.codeblock(part, {language: '\py'})});
      }
    }
  }
  return displayReply(context, payload);
}
