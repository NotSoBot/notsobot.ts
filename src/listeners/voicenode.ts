import { ClusterClient } from 'detritus-client';
import { ClientEvents } from 'detritus-client/lib/constants';
import { EventSubscription } from 'detritus-utils';

import { ApiEventsSpewer } from '../apievents';
import { RedisChannels } from '../constants';
import { log } from '../log';
import { controlDashboardEffects } from '../utils/formatter/commands/music.effect';
import VoiceNode from '../voicenode';

import { Listener } from './listener';


// a dashboard control older than this was replayed after we reconnected, it's not acted on anymore
const MUSIC_CONTROL_MAX_AGE = 15 * 1000;

// the dashboard's speed or volume: on the playing track, or (in voice with nothing playing) what the queue starts with
// next. The api saved it for the server already
async function controlDashboardSound(guildId: string, action: 'speed' | 'volume', value?: number): Promise<unknown> {
  if (typeof(value) !== 'number') {
    return null;
  }
  if (VoiceNode.isPlaying(guildId)) {
    return (action === 'speed') ? VoiceNode.setTempo(guildId, value) : VoiceNode.setVolume(guildId, value);
  }
  VoiceNode.setStoppedSound(guildId, (action === 'speed') ? {tempo: value} : {volume: value});
  return null;
}


// our own voice state and voice server go to the voice node, it only acts on guilds it's playing in. Everyone else's
// voice states are only counted for `pause_alone`
class VoiceNodeListener extends Listener {
  create(cluster: ClusterClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];
    VoiceNode.cluster = cluster;

    {
      // resumes the node session we had before restarting, and rejoins its players' channels per shard
      const subscription = cluster.subscribe(ClientEvents.GATEWAY_READY, (event) => {
        VoiceNode.onShardReady(event.shard);
      });
      subscriptions.push(subscription);
    }

    {
      const subscription = cluster.subscribe(ClientEvents.VOICE_STATE_UPDATE, (event) => {
        const { shard, voiceState } = event;
        if (!voiceState.guildId) {
          return;
        }
        if (voiceState.userId === shard.userId) {
          VoiceNode.handleVoiceState(voiceState.guildId, voiceState.channelId || null, voiceState.sessionId);
        }
        // anyone joining, leaving or (un)deafening (us being moved too), `pause_alone` pauses with nobody left to hear it
        VoiceNode.handleListeners(voiceState.guildId);
      });
      subscriptions.push(subscription);
    }

    {
      const subscription = cluster.subscribe(ClientEvents.VOICE_SERVER_UPDATE, (event) => {
        if (event.guildId) {
          VoiceNode.handleVoiceServer(event.guildId, event.endpoint || null, event.token);
        }
      });
      subscriptions.push(subscription);
    }

    {
      // the dashboard's pause/resume/skip/leave, live effects, speed and volume, every cluster gets it and only the one
      // playing in the server acts
      const subscription = apiEvents.subscribe(RedisChannels.MUSIC_CONTROL, (payload) => {
        if (!payload || MUSIC_CONTROL_MAX_AGE < Date.now() - payload.created) {
          return;
        }
        // Activity/tabletop actions that may summon the bot into the caller's VC when not yet connected
        if (payload.action === 'join') {
          if (payload.channel_id) {
            VoiceNode.joinFromActivity(payload.guild_id, payload.channel_id, false)
              .catch((error) => log.warn(`voice node dashboard join ${payload.guild_id}`, error));
          }
          return;
        }
        if (payload.action === 'queue_start') {
          if (payload.channel_id) {
            VoiceNode.joinFromActivity(payload.guild_id, payload.channel_id, true)
              .catch((error) => log.warn(`voice node dashboard queue_start ${payload.guild_id}`, error));
          }
          return;
        }
        if (payload.action === 'mode') {
          if (payload.mode === 'music' || payload.mode === 'tabletop') {
            VoiceNode.setMode(payload.guild_id, payload.mode, payload.channel_id, payload.tabletop)
              .catch((error) => log.warn(`voice node dashboard mode ${payload.guild_id}`, error));
          }
          return;
        }
        if (
          payload.action === 'tabletop_music' ||
          payload.action === 'tabletop_ambience' ||
          payload.action === 'tabletop_sfx' ||
          payload.action === 'tabletop_scene'
        ) {
          if (payload.tabletop) {
            VoiceNode.updateTabletop(payload.guild_id, payload.tabletop, payload.channel_id)
              .catch((error) => log.warn(`voice node dashboard ${payload.action} ${payload.guild_id}`, error));
          }
          return;
        }
        if (!VoiceNode.guilds.has(payload.guild_id)) {
          // a 24/7 server waiting to rejoin (a node out of reach) leaves for good, it rejoined later otherwise
          if (payload.action === 'leave') {
            VoiceNode.cancelRecovered(payload.guild_id, true);
          }
          return;
        }
        let promise: Promise<unknown>;
        switch (payload.action) {
          case 'leave': promise = Promise.resolve(VoiceNode.leave(payload.guild_id, true)); break;
          case 'pause': promise = VoiceNode.setPaused(payload.guild_id, true); break;
          // disconnected, it needs someone's channel to carry on in (`music resume` in discord). Paused alone, it
          // carries on once someone can hear it (the api refuses it too, this is for one sent just before)
          case 'resume': {
            if (VoiceNode.isPausedAlone(payload.guild_id)) {
              return;
            }
            promise = VoiceNode.setPaused(payload.guild_id, false);
          }; break;
          case 'skip': promise = VoiceNode.skip(payload.guild_id, payload.item_id || undefined); break;
          case 'effect_add':
          case 'effect_clear':
          case 'effect_remove': promise = controlDashboardEffects(payload.guild_id, payload.action, payload.effect, payload.index); break;
          case 'speed':
          case 'volume': promise = controlDashboardSound(payload.guild_id, payload.action, payload.value); break;
          // 24/7 or the pause timeout changed, on the dashboard too
          case 'stay': {
            if (typeof(payload.stays) !== 'boolean' || typeof(payload.pause_timeout) !== 'number') {
              return;
            }
            VoiceNode.stayChanged(payload.guild_id, payload.stays, payload.pause_timeout);
            return;
          };
          default: return;
        }
        promise.catch((error) => log.warn(`voice node dashboard ${payload.action} ${payload.guild_id}`, error));
      });
      subscriptions.push(subscription);
    }

    return subscriptions;
  }
}

export default new VoiceNodeListener();
