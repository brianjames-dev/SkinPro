import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";

const runPdfRenderer = async (
  pdfPath: string,
  scale = 3,
  options: { cropToContent?: boolean; preservePages?: boolean } = {}
) => {
  const tempDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "skinpro-pdf-")
  );
  const outputPath = path.join(tempDir, "render.png");
  const scriptPath = path.resolve(
    process.cwd(),
    "scripts",
    "render-pdf-to-png.mjs"
  );

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          scriptPath,
          pdfPath,
          `${scale}`,
          outputPath,
          options.cropToContent ? "--crop-content" : "",
          options.preservePages ? "--preserve-pages" : ""
        ].filter(Boolean),
        { stdio: ["ignore", "ignore", "pipe"] }
      );
      const errors: Buffer[] = [];
      child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
      child.on("error", (error) => reject(error));
      child.on("close", (code) => {
        if (code !== 0) {
          const stderr = Buffer.concat(errors).toString() || "Unknown error";
          reject(new Error(`renderer exited ${code}: ${stderr}`));
          return;
        }
        resolve();
      });
    });

    return await fs.promises.readFile(outputPath);
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
};

export const renderPdfToPng = (pdfPath: string, scale = 3, options: { cropToContent?: boolean } = {}) =>
  runPdfRenderer(pdfPath, scale, options);

/** Keep every page. Single-page prescriptions retain the familiar shareable image. */
export const preparePrescriptionShareFile = async (pdfPath: string) => {
  const buffer = await runPdfRenderer(pdfPath, 2, { preservePages: true });
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { buffer, contentType: "application/pdf", extension: "pdf" } as const;
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { buffer, contentType: "image/png", extension: "png" } as const;
  }
  throw new Error("The prescription could not be prepared for download.");
};
