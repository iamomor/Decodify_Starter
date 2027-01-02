import { describe, expect, it } from 'vitest';
import { SmartChip } from '@/khadok/smartChip';

describe('smart objective chip (Step 6)', () => {
  it('direction + distance, close/unknown fallback no arrow', () => {
    const c = new SmartChip(); c.objectiveChanged(0);
    expect(c.update(0, {x:0,y:0}, {x:500,y:0})).toMatchObject({arrow:'→', distanceM:10});
    expect(c.update(0, {x:500,y:0}, {x:0,y:0}).arrow).toBe('←');
    expect(c.update(0, {x:0,y:500}, {x:0,y:0}).arrow).toBe('↑');
    expect(c.update(0, {x:0,y:0}, {x:50,y:0}).arrow).toBe('');
    expect(c.update(0, {x:0,y:0}, undefined).arrow).toBe('');
  });
  it('fades in exploration, pulse 30s, trail 60s, progress resets', () => {
    const c = new SmartChip(); c.objectiveChanged(0);
    const p={x:0,y:0}, t={x:1000,y:0};
    expect(c.update(1000,p,t).faded).toBe(false);
    expect(c.update(7000,p,t).faded).toBe(true);
    expect(c.update(31000,p,t).hint).toBe('pulse');
    expect(c.update(61000,p,t).hint).toBe('trail');
    c.noteProgress(62000);
    expect(c.update(63000,p,t).hint).toBe('none');
  });
  it('closing distance is progress and resets escalation', () => {
    const c = new SmartChip(); c.objectiveChanged(0);
    expect(c.update(59000,{x:0,y:0},{x:1000,y:0}).hint).toBe('pulse');
    // move 200px closer: progress, timer resets
    expect(c.update(60000,{x:200,y:0},{x:1000,y:0}).hint).toBe('none');
    expect(c.update(89000,{x:200,y:0},{x:1000,y:0}).hint).toBe('none');
    expect(c.update(91000,{x:200,y:0},{x:1000,y:0}).hint).toBe('pulse');
  });
});
