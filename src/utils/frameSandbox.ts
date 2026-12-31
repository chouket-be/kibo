/**
 * The rights of a simulator frame. A page without scripts may keep the origin of the app, which lets the app read its
 * height: nothing in it can run. A page with scripts never gets both.
 */
export function frameSandbox(html: string | null): 'allow-same-origin' | 'allow-scripts' {
  return html === null || /<script|\son\w+\s*=|javascript:/i.test(html) ? 'allow-scripts' : 'allow-same-origin';
}
