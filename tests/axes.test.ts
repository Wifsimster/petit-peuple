import { describe, expect, it } from 'vitest';
import { AXES, AXIS_DEFS, AXIS_STAGES } from '../src/sim/axes';
import { SKILL_IDS } from '../src/sim/catalog';

const EFFECTS = ['food', 'work', 'ideas', 'carry', 'mood', 'storage'];
const all = AXES.flatMap((axis) => AXIS_STAGES[axis]);

describe('axes', () => {
  it('defines every axis', () => {
    for (const axis of AXES) {
      const def = AXIS_DEFS[axis];
      expect(def.id).toBe(axis);
      expect(def.name.length).toBeGreaterThan(2);
      expect(def.emoji.length).toBeGreaterThan(0);
      expect(def.desc.length).toBeGreaterThan(20);
    }
    expect(Object.keys(AXIS_DEFS).sort()).toEqual([...AXES].sort());
    expect(Object.keys(AXIS_STAGES).sort()).toEqual([...AXES].sort());
  });

  it('has 9 to 12 stages per axis, each filed under its own axis', () => {
    for (const axis of AXES) {
      const stages = AXIS_STAGES[axis];
      expect(stages.length, axis).toBeGreaterThanOrEqual(9);
      expect(stages.length, axis).toBeLessThanOrEqual(12);
      for (const stage of stages) {
        expect(stage.axis, stage.id).toBe(axis);
        expect(stage.id.startsWith(`${axis}-`), stage.id).toBe(true);
      }
    }
  });

  it('uses unique kebab-case ids', () => {
    const ids = all.map((stage) => stage.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('only marks stages with catalogue skills', () => {
    const known = new Set<string>(SKILL_IDS);
    for (const stage of all) {
      for (const skill of stage.marks) expect(known.has(skill), `${stage.id}: ${skill}`).toBe(true);
      expect(new Set(stage.marks).size, stage.id).toBe(stage.marks.length);
    }
  });

  it('starts each axis with marked stages and never marks one after an unmarked one', () => {
    for (const axis of AXES) {
      const stages = AXIS_STAGES[axis];
      expect(stages[0]!.marks.length, axis).toBeGreaterThan(0);
      let open = false;
      for (const stage of stages) {
        if (stage.marks.length === 0) open = true;
        else expect(open, stage.id).toBe(false);
      }
      expect(open, axis).toBe(true);
    }
  });

  it('gives every stage a name, a date, a fact, a description and a source', () => {
    for (const stage of all) {
      expect(stage.name.length, stage.id).toBeGreaterThan(2);
      expect(stage.name.split(/\s+/).length, stage.id).toBeLessThanOrEqual(4);
      expect(stage.date.length, stage.id).toBeGreaterThan(3);
      expect(stage.fact.length, stage.id).toBeGreaterThanOrEqual(30);
      expect(stage.fact.length, stage.id).toBeLessThanOrEqual(300);
      expect(stage.desc.length, stage.id).toBeGreaterThan(10);
      expect(stage.desc.length, stage.id).toBeLessThanOrEqual(110);
      expect(stage.source.label.length, stage.id).toBeGreaterThan(3);
      expect(stage.source.url, stage.id).toMatch(/^https?:\/\/\S+$/);
    }
  });

  it('keeps French typography: no straight apostrophes or quotes in the texts', () => {
    for (const stage of all) {
      for (const text of [stage.name, stage.date, stage.fact, stage.desc, stage.source.label]) {
        expect(text, stage.id).not.toMatch(/['"]/);
      }
    }
  });

  it('uses effects from the closed set', () => {
    for (const stage of all) expect(EFFECTS, stage.id).toContain(stage.effect);
  });
});
