/** Texts copied by hand to improve the reading: digits, formulas and the letters that look alike, in French and English. */
export const SHEETS: { id: number; text: string }[] = [
  [
    'Le nombre minimum est 7, ni 1 ni 4.',
    'Trois mains, un nom, une ruse : on relit avant de rendre.',
    'La fin du mois arrive vite pour ceux qui remettent à demain.',
    'λ = 14, μ = 20, donc λ / μ = 0,7',
    'f(x) = 3x² + 2x − 5, puis f′(x) = 6x + 2',
    'Gateway, quorum, zigzag, flag, half, mum, run, urn.',
    'Answer: (b) and (d), because both conditions hold.',
  ],
  [
    'On ne conclut pas sans avoir vérifié les deux conditions.',
    'A theorem is only as strong as its weakest assumption.',
    'Moyenne = (12 + 17 + 71) / 3 ≈ 33,3',
    'P(A | B) = P(A ∩ B) / P(B) → 0,25',
    'Humain, minimum, aluminium, vraiment, savoir, survivre.',
    'Il y a 41 pages, dont 14 schémas et 4 tableaux.',
  ],
].map((lines, i) => ({ id: i + 1, text: lines.join('\n') }));
