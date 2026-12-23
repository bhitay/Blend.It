// Files handed from one screen to the next in memory only: file contents can't go through a
// route's params, and they must not be stored.
//   - a "הר הביטוח" file picked in the upload screen, for the insurance import screen;
//   - a file picked in the "+" sheet, for the upload screen.

import * as DocumentPicker from 'expo-document-picker';

let pending: { fileName: string; rows: string[][] } | null = null;

export function setPendingInsuranceFile(fileName: string, rows: string[][]) {
  pending = { fileName, rows };
}

/** Takes the file (once). */
export function takePendingInsuranceFile() {
  const p = pending;
  pending = null;
  return p;
}

export type PickedFile = { fileName: string; data: ArrayBuffer; isPdf: boolean };

/** Opens the file chooser (call it straight from a tap: browsers allow it only then). Null if cancelled. */
export async function pickFile(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [
      'application/pdf',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'text/html',
      '*/*',
    ],
    copyToCacheDirectory: false,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const fileName = asset.name ?? 'file';
  const data: ArrayBuffer = asset.file ? await asset.file.arrayBuffer() : await (await fetch(asset.uri)).arrayBuffer();
  const isPdf = /\.pdf$/i.test(fileName) || asset.mimeType === 'application/pdf';
  return { fileName, data, isPdf };
}

let pendingUpload: PickedFile | null = null;
export function setPendingUpload(file: PickedFile) {
  pendingUpload = file;
}
export function takePendingUpload() {
  const p = pendingUpload;
  pendingUpload = null;
  return p;
}
