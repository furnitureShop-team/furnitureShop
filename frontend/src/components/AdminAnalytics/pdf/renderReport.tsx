import { Font, pdf } from '@react-pdf/renderer';
import { AnalyticsReportDocument } from './AnalyticsReportDocument';
import type { ReportModel } from './reportModel';

let fontsRegistered = false;

// Built-in PDF fonts have no Cyrillic, so the report embeds Inter
// (served from /public/fonts, loaded only when a report is generated).
function registerFonts() {
  if (fontsRegistered) return;

  const origin = window.location.origin;
  Font.register({
    family: 'Inter',
    fonts: [
      { src: `${origin}/fonts/Inter-Regular.ttf`, fontWeight: 400 },
      { src: `${origin}/fonts/Inter-SemiBold.ttf`, fontWeight: 600 },
    ],
  });
  // Keep words whole: the default hyphenation is English-only.
  Font.registerHyphenationCallback((word) => [word]);
  fontsRegistered = true;
}

export async function renderReportPdf(model: ReportModel): Promise<Blob> {
  registerFonts();
  return pdf(<AnalyticsReportDocument model={model} />).toBlob();
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before releasing the file.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
