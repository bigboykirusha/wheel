import { describe, expect, it } from 'vitest'
import { keyboardShift } from '~/utils/keyboardInset'

const phone = { innerHeight: 844, height: 844, offsetTop: 0, scale: 1 }
const keyboard = { ...phone, height: 508 }

describe('keyboardShift', () => {
  it('ignores browser bars and a layout viewport the browser already shrank', () => {
    expect(keyboardShift(phone, { top: 700, bottom: 800 })).toEqual({ inset: 0, scroll: 0 })
    expect(keyboardShift({ ...phone, height: 790 }, { top: 700, bottom: 800 })).toEqual({
      inset: 0,
      scroll: 0,
    })
  })

  it('never takes a pinch zoom for a keyboard', () => {
    expect(keyboardShift({ ...phone, height: 422, scale: 2 }, { top: 520, bottom: 700 })).toEqual({
      inset: 0,
      scroll: 0,
    })
  })

  it('counts a gap from 121px as a keyboard', () => {
    expect(keyboardShift({ ...phone, height: 724 }).inset).toBe(0)
    expect(keyboardShift({ ...phone, height: 723 }).inset).toBe(121)
  })

  it('leaves a claim that is already above the keyboard where it is', () => {
    expect(keyboardShift(keyboard, { top: 200, bottom: 400 })).toEqual({ inset: 336, scroll: 0 })
  })

  it('lifts a covered claim just clear of the keyboard', () => {
    expect(keyboardShift(keyboard, { top: 520, bottom: 700 })).toEqual({ inset: 336, scroll: 204 })
  })

  it('never scrolls the top of a tall claim out of view', () => {
    expect(keyboardShift(keyboard, { top: 100, bottom: 900 })).toEqual({ inset: 336, scroll: 88 })
  })

  it('brings a previous field back below the top edge when focus moves up', () => {
    expect(keyboardShift({ ...keyboard, offsetTop: 60 }, { top: 30, bottom: 74 })).toEqual({
      inset: 336,
      scroll: -42,
    })
  })

  it('measures against a visual viewport the browser already panned', () => {
    expect(keyboardShift({ ...keyboard, offsetTop: 150 }, { top: 520, bottom: 700 })).toEqual({
      inset: 336,
      scroll: 54,
    })
  })
})
