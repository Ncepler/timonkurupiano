declare module "*/vendor/kopp/kopp-preloaders.js" {
  export function curtainLift(
    root: HTMLElement,
    opts?: { logo?: string; color?: string; hold?: number; sides?: string[]; ready?: Promise<unknown>; once?: string },
  ): { finished: Promise<void>; destroy: () => void; remove: () => void };
}
