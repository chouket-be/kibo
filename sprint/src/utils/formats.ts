/** What a course can be made of. The same on the server and in the window. */
export const MEDIA = ['mp4', 'm4a', 'mov', 'mp3'];
export const DOCUMENTS = ['pdf', 'pptx', 'docx', 'txt', 'md', 'html', 'csv', 'ipynb', 'png', 'jpg', 'jpeg', ...MEDIA];

/** What the student reads where files are added. */
export const ACCEPTED = 'PDF, Word (.docx), PowerPoint (.pptx), images, texte, cours enregistrés en vidéo ou audio';

const SAVE_AS: Record<string, string> = { doc: '.docx', odt: '.docx ou en PDF', pages: 'PDF', rtf: '.docx', ppt: '.pptx', odp: '.pptx ou en PDF', key: 'PDF', xls: 'PDF', xlsx: 'PDF' };

/** Why a file is refused, and what to do about it. */
export function refusal(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const as = SAVE_AS[ext];
  return as ? `Le format .${ext} n’est pas lu : enregistre ce fichier en ${as}, puis ajoute-le.` : `Ce type de fichier n’est pas pris en charge. Acceptés : ${ACCEPTED}.`;
}
