/**
 * Tokens de mouvement — source unique (miroir des variables CSS --dur-* / --ease-* de globals.css).
 * Règles : n'animer que transform/opacity, 8–16 px de glissement, cascade 40–60 ms (10 éléments max),
 * toujours une version réduite (prefers-reduced-motion → fondu 120 ms).
 */
export const duration = { instant: 0.1, fast: 0.18, base: 0.28, slow: 0.48, hero: 1 } as const;

export const ease = {
  standard: [0.2, 0, 0, 1],
  enter: [0, 0, 0.2, 1],
  exit: [0.4, 0, 1, 1],
} as const;

/** Ressort doux pour les éléments « physiques » (sélecteur de mode, tiroirs). */
export const spring = { type: "spring", stiffness: 260, damping: 28 } as const;

export const stagger = { step: 0.045, max: 10 } as const;

export const slide = { small: 8, medium: 12, large: 16 } as const;

/** Délai de cascade borné : au-delà de 10 éléments, tout apparaît ensemble. */
export const staggerDelay = (i: number) => Math.min(i, stagger.max) * stagger.step;
