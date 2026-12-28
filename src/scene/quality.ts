const small = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true
/** Phones and tablets start on lighter settings: less grass, rain and shadow detail. */
export const quality = { lite: small, grass: small ? 0.45 : 1, drops: small ? 0.4 : 1, shadow: small ? 2048 : 4096 }
