const slideDirection = /\b(?:voir|voyez|consulte[rz]|se reporter à|reportez-vous à|cf\.?|see|consult|refer to|look at)\s+(?:(?:la|les|le|aux?|the)\s+)?(?:slides?|diapos?(?:itives?)?)\b/i;

/** Bibliographic references are allowed; teaching material must stand on its own. */
export function checkStandalone(value: unknown, path: string, errors: string[]) {
  if (typeof value === 'string') {
    if (slideDirection.test(value.replace(/[*_`[\]]/g, ''))) {
      errors.push(`[${path}] Replace the slide reference with the explanation or figure. Keep citations in sources.`);
    }
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key !== 'sources' && key !== 'source' && key !== 'sourceLabel') {
        checkStandalone(child, `${path}.${key}`, errors);
      }
    }
  }
}
