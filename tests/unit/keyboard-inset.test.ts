import { describe, expect, it } from 'vitest'
import { keyboardShift } from '~/utils/keyboardInset'

const phone = { innerHeight: 844, height: 844, offsetTop: 0, scale: 1 }
const keyboard = { ...phone, height: 508 }

describe('keyboardShift', () => {
  it('ignores browser bars', () => {
    expect(keyboardShift(phone, { top: 700, bottom: 800 })).toEqual({
      inset: 0,
      shrink: 0,
      scroll: 0,
    })
    expect(keyboardShift({ ...phone, height: 790 }, { top: 700, bottom: 800 })).toEqual({
      inset: 0,
      shrink: 0,
      scroll: 0,
    })
  })

  it('never takes a pinch zoom for a keyboard', () => {
    expect(keyboardShift({ ...phone, height: 422, scale: 2 }, { top: 520, bottom: 700 })).toEqual({
      inset: 0,
      shrink: 0,
      scroll: 0,
    })
  })

  it('counts a gap from 121px as a keyboard', () => {
    expect(keyboardShift({ ...phone, height: 724 }).inset).toBe(0)
    expect(keyboardShift({ ...phone, height: 723 }).inset).toBe(121)
  })

  it('leaves a claim that is already above the keyboard where it is', () => {
    expect(keyboardShift(keyboard, { top: 200, bottom: 400 })).toEqual({
      inset: 336,
      shrink: 0,
      scroll: 0,
    })
  })

  it('lifts a covered claim just clear of the keyboard', () => {
    expect(keyboardShift(keyboard, { top: 520, bottom: 700 })).toEqual({
      inset: 336,
      shrink: 0,
      scroll: 204,
    })
  })

  it('never scrolls the top of a tall claim out of view', () => {
    expect(keyboardShift(keyboard, { top: 100, bottom: 900 })).toEqual({
      inset: 336,
      shrink: 0,
      scroll: 88,
    })
  })

  it('brings a previous field back below the top edge when focus moves up', () => {
    expect(keyboardShift({ ...keyboard, offsetTop: 60 }, { top: 30, bottom: 74 })).toEqual({
      inset: 336,
      shrink: 0,
      scroll: -42,
    })
  })

  it('measures against a visual viewport the browser already panned', () => {
    expect(keyboardShift({ ...keyboard, offsetTop: 150 }, { top: 520, bottom: 700 })).toEqual({
      inset: 336,
      shrink: 0,
      scroll: 54,
    })
  })

  describe('when an Android WebView shrinks the page for the keyboard', () => {
    const shrunk = { innerHeight: 508, height: 508, offsetTop: 0, scale: 1, fullHeight: 844 }

    it('reports the lost height and adds no room below', () => {
      expect(keyboardShift(shrunk, { top: 200, bottom: 400 })).toEqual({
        inset: 0,
        shrink: 336,
        scroll: 0,
      })
    })

    it('takes a lost height from 121px for a keyboard, not for a browser bar', () => {
      expect(keyboardShift({ ...shrunk, innerHeight: 724, height: 724 }).shrink).toBe(0)
      expect(keyboardShift({ ...shrunk, innerHeight: 723, height: 723 }).shrink).toBe(121)
      expect(keyboardShift({ ...shrunk, innerHeight: 790, height: 790 }).shrink).toBe(0)
    })

    it('lifts a claim that ended below the shrunk page', () => {
      expect(keyboardShift(shrunk, { top: 300, bottom: 600 })).toEqual({
        inset: 0,
        shrink: 336,
        scroll: 104,
      })
    })
  })
})
