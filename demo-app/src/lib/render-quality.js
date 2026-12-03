// Bound animation steps after a stall without slowing regular 10–20 FPS motion.
export const MAX_FRAME_DELTA = 0.12;

const profiles = [
  { resolution: 1, shadowEvery: 2 },
  { resolution: 0.8, shadowEvery: 2 },
  { resolution: 0.65, shadowEvery: 3 },
  { resolution: 0.5, shadowEvery: 4, lightweight: true },
];

export function createRenderQuality() {
  let level = 0;
  let elapsed = 0;
  let frames = 0;
  let fastWindows = 0;
  let stalledFrames = 0;
  let skipNextFrame = true;

  return {
    get profile() { return profiles[level]; },
    resume() {
      elapsed = frames = fastWindows = stalledFrames = 0;
      skipNextFrame = true;
    },
    sample(delta) {
      if (skipNextFrame) {
        skipNextFrame = false;
        return false;
      }

      stalledFrames = delta > 0.12 ? stalledFrames + 1 : 0;
      if (stalledFrames >= 2 && level < profiles.length - 1) {
        level = Math.min(profiles.length - 1, level + 2);
        elapsed = frames = fastWindows = stalledFrames = 0;
        return true;
      }

      elapsed += Math.min(delta, 0.25);
      frames++;
      if (elapsed < 0.8 || frames < 3) return false;

      const average = elapsed / frames;
      elapsed = frames = 0;
      fastWindows = average < 0.019 ? fastWindows + 1 : 0;

      const previous = level;
      if (average > 0.028) {
        level = Math.min(profiles.length - 1, level + (average > 0.060 ? 2 : 1));
      } else if (fastWindows >= 5 && level > 0) {
        level--;
        fastWindows = 0;
      }
      return level !== previous;
    },
  };
}
