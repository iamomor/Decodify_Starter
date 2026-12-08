/**
 * Authored Signal Guide data: which puzzle each stretch of a level is, and the
 * short list of strategies the guide may show for it.
 *
 * Pure data, shared by the game and by the serverless /api/hint function, so
 * keep it free of Phaser and of `@/` imports.
 *
 * A strategy `cue` tells the offline picker when it fits best:
 *   start  the section's opening advice
 *   near   the player is inside a relay's range
 *   warn   a bridge is about to expire (or is in grace)
 *   stuck  the player has died here repeatedly
 *   any    general advice
 */

export type Cue = 'start' | 'near' | 'warn' | 'stuck' | 'any';

export interface Strategy {
  id: string;
  cue: Cue;
  text: string;
}

export interface GuideSection {
  id: string;
  name: string;
  /** First tile column (inclusive). */
  x0: number;
  /** Last tile column (exclusive). */
  x1: number;
  strategies: Strategy[];
}

export const GUIDE_SECTIONS: Record<string, GuideSection[]> = {
  '1-3': [
    {
      id: 'first-trench',
      name: 'First trench',
      x0: 0,
      x1: 19,
      strategies: [
        { id: 'press-e', cue: 'start', text: "Stand inside the glowing circle of relay ▲ A and press E to power its bridge." },
        { id: 'cross-now', cue: 'near', text: 'Bridge ▲ A lasts 12 s. Pulse once, then run straight across.' },
        { id: 'trench-fall', cue: 'stuck', text: 'Fell in? Climb back out and pulse again. The bridge only has to be on while you cross.' },
        { id: 'warn-keep-moving', cue: 'warn', text: 'A blinking red bridge is about to vanish. Keep moving, or step off onto solid ground.' },
        { id: 'grace-step-off', cue: 'any', text: 'GRACE means the bridge stays while you stand on it. Step off to the far side to finish.' },
      ],
    },
    {
      id: 'garden-stash',
      name: 'Optional stash',
      x0: 19,
      x1: 29,
      strategies: [
        { id: 'stash-relay', cue: 'start', text: 'The ■ C relay on the raised ledge powers the walkway to the coin stash. It is optional.' },
        { id: 'stash-timer', cue: 'near', text: '■ C only lasts 6 s. Pulse it, then go straight along the walkway.' },
        { id: 'stash-skip', cue: 'stuck', text: 'The stash is optional. Skip it if it is giving you trouble.' },
        { id: 'stash-warn', cue: 'warn', text: 'The walkway is about to vanish. Get off it, or go back and pulse ■ C again.' },
      ],
    },
    {
      id: 'long-crossing',
      name: 'Long crossing',
      x0: 29,
      x1: 45,
      strategies: [
        { id: 'cross-pulse', cue: 'start', text: 'Pulse ● B at the edge of the trench, then run across without stopping. 7 s is enough.' },
        { id: 'cross-repulse', cue: 'warn', text: 'Out of time? Go back to the relay and press E again. The timer resets to full.' },
        { id: 'cross-relay-first', cue: 'near', text: 'You are in range of ● B. Press E now, then head for the bridge.' },
        { id: 'cross-recover', cue: 'stuck', text: 'Pulse right before you cross, not earlier. Your run-up is what uses the time.' },
      ],
    },
    {
      id: 'final-bridges',
      name: 'Final bridges',
      x0: 45,
      x1: 80,
      strategies: [
        { id: 'final-both', cue: 'start', text: 'One ◆ D pulse powers both bridges. Cross the first, hop the pillar, cross the second.' },
        { id: 'final-middle', cue: 'near', text: 'The second ◆ D relay is on the pillar between the bridges. Pulse it to refresh the timer.' },
        { id: 'final-warn', cue: 'warn', text: 'Timer low? Pulse ◆ D at the pillar relay, then take the second bridge.' },
        { id: 'final-walker', cue: 'any', text: 'A walker patrols near the goal. Stomp it from above or time your jump past it.' },
        { id: 'final-stuck', cue: 'stuck', text: 'Take the first bridge at full speed, stand on the pillar, and pulse again before the second.' },
      ],
    },
  ],
  '1-4': [
    {
      id: 'ascent',
      name: 'The ascent',
      x0: 0,
      x1: 33,
      strategies: [
        { id: 'asc-pulse', cue: 'start', text: 'Pulse ▲ A beside the first block, then cross. The next relay ● B is on the higher block ahead.' },
        { id: 'asc-b', cue: 'near', text: '● B powers the bridge a few tiles away. Pulse it, then run.' },
        { id: 'asc-spring', cue: 'stuck', text: 'Fell into a pit? The spring at the bottom launches you back to the ledge. No jump needed.' },
        { id: 'asc-warn', cue: 'warn', text: 'The bridge is about to vanish. Keep running, or go back and pulse again.' },
      ],
    },
    {
      id: 'spike-island',
      name: 'Spiked island',
      x0: 33,
      x1: 57,
      strategies: [
        { id: 'isl-pulse', cue: 'start', text: 'Pulse ■ C on the ledge, then cross its bridge. It lasts 5 s.' },
        { id: 'isl-spike', cue: 'near', text: 'There is one spike near the start of the island. Jump over it, then keep going.' },
        { id: 'isl-platform', cue: 'any', text: 'Wait for the moving platform to swing close, step on, and ride it to the far block.' },
        { id: 'isl-warn', cue: 'warn', text: 'The bridge is expiring. Get across or step off, then pulse ■ C again.' },
        { id: 'isl-stuck', cue: 'stuck', text: 'Do not rush the island: land, hop the spike, then watch the platform before boarding.' },
      ],
    },
    {
      id: 'staircase',
      name: 'Staircase finale',
      x0: 57,
      x1: 84,
      strategies: [
        { id: 'stair-pulse', cue: 'start', text: '◆ D powers both stair bridges. Pulse at the first relay, then climb.' },
        { id: 'stair-mid', cue: 'near', text: 'The second ◆ D relay is on the middle block. Pulse it again to refresh the 8 s timer.' },
        { id: 'stair-warn', cue: 'warn', text: 'Timer low? Reach the middle relay and press E to reset it to full.' },
        { id: 'stair-spring', cue: 'stuck', text: 'Fell off the stairs? The spring on the stair floor lifts you back to the lower block.' },
      ],
    },
  ],
};
