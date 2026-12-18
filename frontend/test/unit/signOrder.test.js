import { describe, expect, it } from 'vitest'
import { firstToRecord, nextSign, unfinishedFirst, unrecordedFirst } from '../../src/utils/signOrder'

/** Phase 16 (B3, B5, C9.7): which sign comes next, and in what order signs and categories are offered. */
const signs = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }))
const ids = (list) => list.map((item) => item?.id ?? null)

describe('sign order', () => {
  it('C9.7: unrecorded signs come first, recorded ones last, each group in category order', () => {
    expect(ids(unrecordedFirst(signs, new Set(['a', 'c'])))).toEqual(['b', 'd', 'e', 'a', 'c'])
    expect(ids(unrecordedFirst(signs, new Set()))).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('B3: the next sign is the next unrecorded one after this one, then from the start of the category', () => {
    expect(nextSign(signs, 'a', new Set(['a', 'b'])).id).toBe('c')
    // Nothing unrecorded after "d", so back to the first unrecorded one before it.
    expect(nextSign(signs, 'd', new Set(['c', 'd', 'e'])).id).toBe('a')
    // The sign just submitted is never offered again straight away.
    expect(nextSign(signs, 'b', new Set(['a', 'c', 'd', 'e'])).id).not.toBe('b')
  })

  it('B3: with everything recorded it is simply the next sign, and after the last one there is none (Category done)', () => {
    const all = new Set(ids(signs))
    expect(nextSign(signs, 'b', all).id).toBe('c')
    expect(nextSign(signs, 'e', all)).toBeNull()
    expect(nextSign([{ id: 'only' }], 'only', new Set(['only']))).toBeNull()
  })

  it('B5: Start recording opens the first unrecorded sign of a category, or its first sign when all are recorded', () => {
    expect(firstToRecord(signs, new Set(['a', 'b'])).id).toBe('c')
    expect(firstToRecord(signs, new Set(ids(signs))).id).toBe('a')
    expect(firstToRecord([], new Set())).toBeNull()
  })

  it('C9.7: categories with something left to record come first', () => {
    const categories = [{ id: 'food' }, { id: 'greetings' }, { id: 'family' }]
    expect(ids(unfinishedFirst(categories, (category) => category.id === 'food'))).toEqual(['greetings', 'family', 'food'])
  })
})
