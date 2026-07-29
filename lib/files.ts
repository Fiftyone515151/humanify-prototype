import mammoth from "mammoth";
import { extractText } from "unpdf";
import * as XLSX from "xlsx";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const SUPPORTED = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
  "text/markdown",
]);

export type ExtractedSource = {
  text: string;
  evidence: Array<{ locator: string; preview: string }>;
};

export function validateUpload(file: File) {
  if (file.size > MAX_FILE_BYTES) throw new Error("Each file must be 20 MB or smaller.");
  const extension = file.name.toLowerCase().split(".").pop();
  const allowedExtension = ["pdf", "docx", "xlsx", "csv", "txt", "md"].includes(extension || "");
  if (!SUPPORTED.has(file.type) && !allowedExtension) {
    throw new Error("Supported formats are PDF, DOCX, XLSX, CSV, TXT, and MD.");
  }
}

export async function extractSource(file: File): Promise<ExtractedSource> {
  validateUpload(file);
  const data = await file.arrayBuffer();
  const extension = file.name.toLowerCase().split(".").pop();

  if (file.type === "application/pdf" || extension === "pdf") {
    const result = await extractText(new Uint8Array(data), { mergePages: false });
    const pages = Array.isArray(result.text) ? result.text : [result.text];
    const evidence = pages
      .map((page, index) => ({ locator: `Page ${index + 1}`, preview: String(page).trim().slice(0, 240) }))
      .filter((item) => item.preview);
    if (!evidence.length) throw new Error("This PDF has no readable text. Scanned PDFs require OCR, which is not supported in v1.");
    return { text: pages.map((page, index) => `[Page ${index + 1}]\n${page}`).join("\n\n"), evidence };
  }

  if (file.type.includes("wordprocessingml") || extension === "docx") {
    const result = await mammoth.extractRawText({ arrayBuffer: data });
    const text = result.value.trim();
    if (!text) throw new Error("This DOCX has no readable paragraphs or tables.");
    return { text, evidence: chunkEvidence(text, "Paragraph") };
  }

  if (file.type.includes("spreadsheetml") || extension === "xlsx") {
    const workbook = XLSX.read(data, { type: "array", cellFormula: true });
    const sections = workbook.SheetNames.map((sheetName) => {
      const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName], { blankrows: false });
      return `[Sheet: ${sheetName}]\n${csv}`;
    });
    const text = sections.join("\n\n").trim();
    if (!text) throw new Error("This workbook has no readable cell values.");
    return {
      text,
      evidence: workbook.SheetNames.map((name) => ({
        locator: `Sheet ${name}`,
        preview: XLSX.utils.sheet_to_csv(workbook.Sheets[name], { blankrows: false }).slice(0, 240),
      })),
    };
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(data).trim();
  if (!text) throw new Error("This file is empty.");
  return { text, evidence: chunkEvidence(text, extension === "csv" ? "Rows" : "Section") };
}

function chunkEvidence(text: string, label: string) {
  return text.split(/\n{2,}/).filter(Boolean).slice(0, 30).map((chunk, index) => ({
    locator: `${label} ${index + 1}`,
    preview: chunk.trim().slice(0, 240),
  }));
}

