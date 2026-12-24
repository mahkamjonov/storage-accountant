// PDF'ni chop etish: kompyuterda chop etish oynasi darrov ochiladi, telefonda (yoki `open` false) fayl yuklanadi.
export function printPdf(base64: string, filename: string, open = true): void {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const save = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  };
  // Oynadan keyin ham kerak: chop etish oynasi ochiq turishi mumkin.
  window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
  if (!open || !canPrint()) return save();
  const frame = document.createElement('iframe');
  frame.className = 'print-frame';
  frame.title = filename;
  frame.onload = () => {
    try {
      frame.contentWindow!.focus();
      frame.contentWindow!.print();
    } catch {
      save();
    }
  };
  frame.src = url;
  document.querySelector('.print-frame')?.remove();
  document.body.append(frame);
}

/** PDF brauzer ichida ochiladimi (telefon brauzerlarida yo'q). */
export const canPrint = () => navigator.pdfViewerEnabled === true && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
