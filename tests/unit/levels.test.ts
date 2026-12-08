import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WORLDS, allLevels, getLevel, nextLevel } from '@/levels/worlds';
import { validateLevel } from '@/utils/validateLevel';

/**
 * Entity factories live in src/content/index.ts, which imports Phaser and so
 * cannot be loaded in plain Node. Instead read the registrations from source:
 * every `type` used by any level must have a registerEntity('<type>', ...).
 */
const registered = new Set(
  [...readFileSync('src/content/index.ts', 'utf8').matchAll(/registerEntity\(\s*'([^']+)'/g)].map(
    (match) => match[1],
  ),
);

describe('shipped levels', () => {
  it('are all structurally valid with no warnings', () => {
    for (const level of allLevels()) {
      const { errors, warnings } = validateLevel(level, level.id);
      expect({ id: level.id, errors, warnings }).toEqual({ id: level.id, errors: [], warnings: [] });
    }
  });

  it('only use object types that have a registered factory', () => {
    for (const level of allLevels()) {
      for (const object of level.objects ?? []) {
        expect(registered.has(object.type), `${level.id}: "${object.type}"`).toBe(true);
      }
    }
  });

  it('have unique ids and form one progression chain', () => {
    const ids = allLevels().map((level) => level.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(0, 4)).toEqual(['1-1', '1-2', '1-3', '1-4']);
    expect(nextLevel('1-2')?.id).toBe('1-3');
    expect(nextLevel('1-3')?.id).toBe('1-4');
    expect(nextLevel('1-4')).toBeUndefined();
    expect(WORLDS[0].levels.map((level) => level.id)).toContain('1-4');
  });

  it('give the new levels a bridge for every relay and vice versa', () => {
    for (const id of ['1-3', '1-4']) {
      const objects = getLevel(id)?.objects ?? [];
      const relays = new Set(objects.filter((o) => o.type === 'signal.relay').map((o) => o.channel));
      const bridges = new Set(objects.filter((o) => o.type === 'signal.bridge').map((o) => o.channel));
      expect(relays.size).toBeGreaterThan(0);
      expect([...relays].sort()).toEqual([...bridges].sort());
    }
  });
});

describe('new level object placement', () => {
  const solid = (id: string, x: number, y: number): boolean => {
    const level = getLevel(id)!;
    const char = level.map[y]?.[x] ?? '.';
    return level.legend[char] === 'solid';
  };

  it('stands relays, NPCs, enemies and the goal on solid ground, never inside a wall', () => {
    for (const id of ['1-3', '1-4']) {
      for (const o of getLevel(id)?.objects ?? []) {
        if (!['signal.relay', 'npc.keeper', 'enemy.walker', 'goal'].includes(o.type)) continue;
        const where = `${id} ${o.type} @${o.x},${o.y}`;
        expect(solid(id, o.x, o.y), `${where} is inside a wall`).toBe(false);
        expect(solid(id, o.x, o.y + 1), `${where} has no ground under it`).toBe(true);
      }
    }
  });

  it('never buries a bridge or a coin inside solid tiles', () => {
    for (const id of ['1-3', '1-4']) {
      for (const o of getLevel(id)?.objects ?? []) {
        if (o.type !== 'signal.bridge' && o.type !== 'coin') continue;
        expect(solid(id, o.x, o.y), `${id} ${o.type} @${o.x},${o.y}`).toBe(false);
      }
    }
  });
});
