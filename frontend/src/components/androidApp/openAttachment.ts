import { androidApp } from '@/lib/androidApp';
import { readAttachment } from '@/lib/offline';

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',', 2)[1] ?? '');
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsDataURL(blob);
  });
}

/** Android's web view shows no PDFs, so they open in the device's own PDF app. */
export async function openPdfInApp(url: string, name: string): Promise<void> {
  const fileName = name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`;
  await androidApp.openFile(fileName, 'application/pdf', await toBase64(await readAttachment(url)));
}
