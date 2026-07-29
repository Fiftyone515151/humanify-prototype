import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";

const output = path.resolve("public/demo");
fs.mkdirSync(output, { recursive: true });

const pdfLines = [
  "NORTHSTAR CAPITAL - SYNTHETIC QUARTERLY REPORT",
  "Q2 2026 | Demo data only",
  "",
  "Revenue: $48.2M, up 12.4% year over year.",
  "Gross margin: 61.8%, down 1.6 percentage points.",
  "Operating expenses: $24.7M, up 18.1%, led by sales hiring.",
  "Operating cash flow: $8.9M. Cash balance: $72.4M.",
  "",
  "Management priorities",
  "1. Restore gross margin above 63% by year end.",
  "2. Improve enterprise renewal rate from 88% to 92%.",
  "3. Slow discretionary hiring until sales productivity improves.",
  "",
  "Material risks",
  "Enterprise implementation delays increased from 42 to 57 days.",
  "Two large renewals representing $4.6M ARR move into Q3.",
];

const escapePdf = (value) => value.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
const content = [
  "BT", "/F1 14 Tf", "54 742 Td",
  ...pdfLines.flatMap((line, index) => [
    index === 0 ? "" : "0 -24 Td",
    `(${escapePdf(line)}) Tj`,
  ]),
  "ET",
].filter(Boolean).join("\n");

const objects = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
  `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
];
let pdf = "%PDF-1.4\n";
const offsets = [0];
objects.forEach((object, index) => {
  offsets.push(Buffer.byteLength(pdf));
  pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
});
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
fs.writeFileSync(path.join(output, "northstar-quarterly-report.pdf"), pdf);

const workbook = XLSX.utils.book_new();
const sheet = XLSX.utils.aoa_to_sheet([
  ["Metric", "Q2 2025", "Q2 2026", "YoY change", "Notes"],
  ["Revenue ($M)", 42.88, 48.2, "12.4%", "Enterprise expansion drove growth"],
  ["Gross margin", "63.4%", "61.8%", "-1.6pp", "Implementation and hosting costs"],
  ["Operating expenses ($M)", 20.91, 24.7, "18.1%", "Sales hiring ahead of productivity"],
  ["Operating cash flow ($M)", 7.1, 8.9, "25.4%", "Collections remained healthy"],
  ["Enterprise renewal rate", "90%", "88%", "-2pp", "Two large renewals shifted to Q3"],
]);
XLSX.utils.book_append_sheet(workbook, sheet, "Quarterly Metrics");
XLSX.writeFile(workbook, path.join(output, "northstar-financials.xlsx"));
