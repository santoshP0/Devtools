export const WORDS = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt in culpa qui officia deserunt mollit anim id est laborum'.split(' ')

export function rand(max: number) { return Math.floor(Math.random() * max) }

export function sentence(minW = 6, maxW = 14): string {
  const len = minW + rand(maxW - minW)
  const words = Array.from({ length: len }, () => WORDS[rand(WORDS.length)])
  return words[0][0].toUpperCase() + words[0].slice(1) + ' ' + words.slice(1).join(' ') + '.'
}

export function paragraph(minS = 3, maxS = 6): string {
  const count = minS + rand(maxS - minS)
  return Array.from({ length: count }, () => sentence()).join(' ')
}
