import express from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const app = express();

const PORT = process.env.PORT || 10000;
const CONVERTER_KEY = process.env.CONVERTER_KEY;

const upload = multer({
  dest: os.tmpdir(),
  limits: {
    fileSize: 15 * 1024 * 1024
  }
});

app.get("/", (req, res) => {
  res.json({
    service: "Informe PDF LibreOffice",
    status: "ok"
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "healthy"
  });
});

app.post("/convert", upload.single("file"), async (req, res) => {

  let workDir;

  try {

    const providedKey = req.header("x-converter-key");

    if (!CONVERTER_KEY || providedKey !== CONVERTER_KEY) {
      return res.status(401).json({
        error: "Unauthorized"
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: "No XLSX file received"
      });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();

    if (ext !== ".xlsx") {
      return res.status(400).json({
        error: "Only XLSX files are accepted"
      });
    }

    workDir = path.join(
      os.tmpdir(),
      `conversion-${crypto.randomUUID()}`
    );

    fs.mkdirSync(workDir, { recursive: true });

    const inputPath = path.join(workDir, "informe.xlsx");

    fs.copyFileSync(req.file.path, inputPath);

    await execFileAsync(
      "soffice",
      [
        "--headless",
        "--convert-to",
        "pdf",
        "--outdir",
        workDir,
        inputPath
      ],
      {
        timeout: 120000
      }
    );

    const outputPath = path.join(workDir, "informe.pdf");

    if (!fs.existsSync(outputPath)) {
      throw new Error("LibreOffice did not generate the PDF");
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="informe.pdf"'
    );

    const stream = fs.createReadStream(outputPath);

    stream.pipe(res);

    stream.on("close", () => {
      cleanup(req.file?.path, workDir);
    });

  } catch (error) {

    console.error("Conversion error:", error.message);

    cleanup(req.file?.path, workDir);

    res.status(500).json({
      error: "PDF conversion failed"
    });
  }
});

function cleanup(uploadFile, directory) {

  try {
    if (uploadFile && fs.existsSync(uploadFile)) {
      fs.unlinkSync(uploadFile);
    }

    if (directory && fs.existsSync(directory)) {
      fs.rmSync(directory, {
        recursive: true,
        force: true
      });
    }

  } catch (error) {
    console.error("Cleanup error:", error.message);
  }
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Converter listening on port ${PORT}`);
});
