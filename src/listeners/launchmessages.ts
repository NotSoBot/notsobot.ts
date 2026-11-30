import { ClusterClient, ShardClient } from 'detritus-client';
import { ClientEvents } from 'detritus-client/lib/constants';
import { EventSubscription } from 'detritus-utils';

import { ApiEventsSpewer } from '../apievents';
import {
  forgetLaunchMessage,
  forgetLaunchMessageChannel,
  noteChannelMessage,
} from '../utils/launchmessages';

import { Listener } from './listener';


// Counts the messages posted under each channel's activity launch message (utils/launchmessages.ts), so the next launch
// knows whether it's still near the bottom (replaced) or scrolled up (left). Only a map lookup per message, nothing for
// channels without one
class LaunchMessagesListener extends Listener {
  create(cluster: ClusterClient | ShardClient, apiEvents: ApiEventsSpewer) {
    const subscriptions: Array<EventSubscription> = [];

    subscriptions.push(cluster.subscribe(ClientEvents.MESSAGE_CREATE, ({ message }) => {
      noteChannelMessage(message.channelId, message.id);
    }));

    subscriptions.push(cluster.subscribe(ClientEvents.MESSAGE_DELETE, ({ channelId, messageId }) => {
      forgetLaunchMessage(channelId, [messageId]);
    }));

    subscriptions.push(cluster.subscribe(ClientEvents.MESSAGE_DELETE_BULK, ({ channelId, raw }) => {
      forgetLaunchMessage(channelId, raw.ids);
    }));

    subscriptions.push(cluster.subscribe(ClientEvents.CHANNEL_DELETE, ({ channel }) => {
      forgetLaunchMessageChannel(channel.id);
    }));

    return subscriptions;
  }
}

export default new LaunchMessagesListener();
