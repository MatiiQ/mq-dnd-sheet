// A pick changed on the sheet (a `repick` grant): one spell or skill from a pool, chosen on the feature's row and not in
// the level-up. The feature holds the state: pickId, the entry its pick added, and locked, until a Long Rest opens it.
import { activeGrants, linkOf } from '../links';
import { removeRef, SKILLS, type Ref } from '../logic';
import type { Character, Feature, Grant } from '../types';
import { addWithSpells, poolOptions, spellFromEntry, type PoolOption } from './copy';
import type { Catalog } from './merge';

// open: a pick can be made now (also when a locked pick's entry was removed by hand). current, name: what the last pick gave (a catalog spell id or a skill key), and its name.
export interface Repick { grant: Grant; featureId: string; open: boolean; current?: string; name?: string }

// The entry the pick added, while it is on the sheet: a spell, or a skill proficiency grant.
function pickOf(c: Character, f: Feature): { ref: Ref; value?: string; name: string } | undefined {
  const from = linkOf('feature', f.id);
  const sp = c.spells.find((x) => x.id === f.pickId && x.from === from);
  if (sp) return { ref: { kind: 'spell', id: sp.id }, value: sp.cid, name: sp.name };
  const g = c.grants.find((x) => x.id === f.pickId && x.from === from);
  return g && { ref: { kind: 'grant', id: g.id }, value: g.target, name: SKILLS.find(([k]) => k === g.target)?.[1] ?? g.name };
}

export function repicksOf(c: Character): Repick[] {
  return activeGrants(c, 'repick').flatMap((grant) => {
    const f = c.feats.find((x) => linkOf('feature', x.id) === grant.from);
    if (!f) return [];
    const now = pickOf(c, f);
    return [{ grant, featureId: f.id, open: grant.opens === 'any' || !f.locked || !now, ...(now ? { current: now.value, name: now.name } : {}) }];
  });
}

const without = (c: Character, featureId: string): Character => {
  const f = c.feats.find((x) => x.id === featureId), now = f && pickOf(c, f);
  return now ? removeRef(c, now.ref) : c;
};
// The pool read without the current pick, so that one is offered; what the character has from elsewhere is `taken`.
export const repickOptions = (cat: Catalog, c: Character, r: Repick): PoolOption[] => poolOptions(cat, without(c, r.featureId), r.grant.pool ?? '', {});

// Takes the old pick away with all it brought and adds the new one from the feature: a spell always prepared, or a
// skill proficiency. A pick that opens on a Long Rest is locked until the next. Returns c when refused.
export function applyRepick(c: Character, cat: Catalog, r: Repick, value: string): Character {
  const now = repicksOf(c).find((x) => x.featureId === r.featureId);
  const option = now?.open && now.current !== value ? repickOptions(cat, c, now).find((o) => o.value === value) : undefined;
  if (!now || !option || option.taken) return c;
  const base = without(c, now.featureId), spell = option.entry?.kind === 'spell' ? option.entry : undefined, { castAb } = now.grant;
  const out = addWithSpells(base, cat, linkOf('feature', now.featureId), [spell
    ? { spec: { id: 'pick', kind: 'spell', name: spell.name, spell: value, always: true, ...(castAb ? { castAb } : {}) }, spell: spellFromEntry(spell) }
    : { spec: { id: 'pick', kind: 'prof', name: option.label, cat: 'skill', target: value } }]);
  const list = spell ? 'spells' : 'grants', had = new Set((base[list] as { id: string }[]).map((x) => x.id));
  const pickId = (out[list] as { id: string }[]).find((x) => !had.has(x.id))!.id;
  return { ...out, feats: out.feats.map((f) => (f.id === now.featureId ? { ...f, pickId, ...(now.grant.opens === 'long' ? { locked: true } : {}) } : f)) };
}
