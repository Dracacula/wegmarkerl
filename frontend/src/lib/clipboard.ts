export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below (e.g. non-HTTPS contexts or restricted focus)
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  // Inside the open dialog, because its focus trap takes the focus back from anything outside.
  const host = previous?.closest('[role="dialog"], [role="alertdialog"]') ?? document.body;
  const textarea = document.createElement('textarea');
  try {
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    host.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    // execCommand returns true even when the focus has moved and nothing gets copied.
    return document.activeElement === textarea && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    previous?.focus({ preventScroll: true });
  }
}
