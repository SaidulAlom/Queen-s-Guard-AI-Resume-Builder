import path from 'node:path';
import { Font } from '@react-pdf/renderer';

let registered = false;

export function ensurePdfFontsRegistered(): void {
  if (registered) return;
  const dir = path.join(process.cwd(), 'src', 'assets', 'fonts');
  Font.register({
    family: 'QGSans',
    fonts: [
      { src: path.join(dir, 'inter-400.woff'), fontWeight: 400 },
      { src: path.join(dir, 'inter-500.woff'), fontWeight: 500 },
      { src: path.join(dir, 'inter-600.woff'), fontWeight: 600 },
      { src: path.join(dir, 'inter-700.woff'), fontWeight: 700 },
    ],
  });
  Font.register({
    family: 'QGSerif',
    fonts: [
      { src: path.join(dir, 'source-serif-400.woff'), fontWeight: 400 },
      { src: path.join(dir, 'source-serif-600.woff'), fontWeight: 600 },
      { src: path.join(dir, 'source-serif-700.woff'), fontWeight: 700 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}
