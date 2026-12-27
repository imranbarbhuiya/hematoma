import { randomBytes } from 'node:crypto'

export const below = (limit) => Math.floor(Math.random() * limit)
export const pick = (list) => list[below(list.length)]
export const hex = (bytes) => randomBytes(bytes).toString('hex')
/** The first ones come up most, as with real bugs. */
export const pickSkewed = (list) => list[Math.floor(list.length * Math.random() ** 2.2)]
