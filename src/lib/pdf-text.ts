import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker";
import { normalizeText } from "@/lib/transcript";

/** Só entra no site quando alguém escolhe um PDF (import() em manager-request.ts). */
const MAX_PAGES = 60;

type Piece = { str?: string; hasEOL?: boolean };

export async function readPdfText(file: File) {
  GlobalWorkerOptions.workerPort ??= new PdfWorker();
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PAGES) throw new Error(`PDF grande demais (máximo ${MAX_PAGES} páginas).`);
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      pages.push((items as Piece[]).map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : "")).join(""));
    }
    return normalizeText(pages.join("\n\n"));
  } catch (e) {
    const name = (e as { name?: string }).name;
    if (name === "PasswordException") throw new Error("Este PDF tem senha. Tire a senha ou cole o texto.");
    if (name === "InvalidPDFException") throw new Error("Não foi possível abrir este PDF. Cole o texto do pedido.");
    throw e;
  } finally {
    GlobalWorkerOptions.workerPort?.terminate();
    GlobalWorkerOptions.workerPort = null;
    void task.destroy().catch(() => undefined);
  }
}
