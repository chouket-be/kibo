/** The same fenced Markdown is accepted by the desktop reader, web import and print. */
export const visualInstructions = `Unless the student asks for fewer figures, draw what is easier to see than to read. Put the figure beside the idea and explain how to read it in one sentence. Use a short Markdown table for comparisons. For a diagram, use a standalone fenced block (three backticks, language below, newline, strict JSON, newline, three backticks). No HTML, SVG, Mermaid or external images. These are formats, not course facts:
\`\`\`tiwi-flow
{"caption":"…","steps":["…","…"]}
\`\`\`
\`\`\`tiwi-timeline
{"caption":"…","events":[{"when":"…","what":"…"},{"when":"…","what":"…"}]}
\`\`\`
\`\`\`tiwi-curve
{"caption":"…","x":"time (s)","y":"distance (m)","points":[[0,0],[1,3]]}
\`\`\`
\`\`\`tiwi-dots
{"caption":"…","unit":"ms","series":[{"label":"A","values":[1,1,1]},{"label":"B","values":[0,1,2]}]}
\`\`\`
\`\`\`tiwi-markov
{"caption":"…","states":["A","B"],"matrix":[[0.8,0.2],[0.4,0.6]]}
\`\`\`
Flow: 2–8 ordered steps. Timeline: 2–12 events. Curve: 2–200 points from a known relationship, label axes and units. Dots: 1–4 distinct series, 1–24 observations each, same unit (24 characters max), absolute values at most 1e9. Markov: exactly two distinct states, rows are origins in state order; each row sums to one. Use short plain labels (48 characters max) and a meaningful caption (240 characters max) in the course language. Preserve quantities, direction, scale, units and source page when known. Never invent observations, arrows, probabilities or references. If the evidence is insufficient, explain the limitation in words instead. Never copy the format examples as data.`;
