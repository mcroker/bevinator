/* The time source of a window detached from the Veo tab: the video's
   position as the tab last reported it (run on while playing), and
   seek / play / pause sent to the tab as commands. A seek moves this
   window's idea of the time at once, so what follows it doesn't wait for
   the tab's answer. */

import type { TimeSource } from '../types';
import { command } from './link';
import { getVideo, halfOf, halvesKnown, setVideo, videoLabelAt, videoNow } from './video';

const starts = () => getVideo()?.halfStarts ?? [];

export const remoteTime: TimeSource = {
  seconds: videoNow,
  label: () => videoLabelAt(videoNow(), starts()),
  labelAt: t => videoLabelAt(t, starts()),
  seek: s => {
    const v = getVideo();
    if(v) setVideo({...v, t: Math.max(0, s), at: Date.now()});
    command('seek', s);
  },
  play: () => command('play'),
  pause: () => command('pause'),
  playing: () => !!getVideo() && !getVideo()!.paused,
  half: () => halvesKnown(starts()) ? halfOf(videoNow(), starts()) : null,
};
