// A "הר הביטוח" file picked in the Import tab, handed to the insurance import screen
// (in memory only: rows can't go through a route's params, and they must not be stored).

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
