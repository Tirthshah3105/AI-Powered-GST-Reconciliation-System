import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import { GSTIN_REGEX } from "@/lib/utils";
import type { ExtractedInvoiceData } from "@/types/invoice";

const invoiceExtractionSchema = z.object({
  vendor_name: z.string().trim().min(1),
  vendor_gstin: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .refine((value) => value === "" || GSTIN_REGEX.test(value), "Invalid GSTIN")
    .catch(""),
  invoice_number: z.string().trim().min(1),
  amount: z.coerce.number().nonnegative(),
});

type DocumentInput = {
  base64: string;
  mimeType: string;
  fileName: string;
};

// Retry configuration for rate-limited/overloaded API
const RETRY_CONFIG = {
  maxRetries: 3,
  initialDelayMs: 1000,
  maxDelayMs: 10000,
  backoffMultiplier: 2,
};

function isRetryableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("503") ||
    message.includes("Service Unavailable") ||
    message.includes("429") ||
    message.includes("Too Many Requests") ||
    message.includes("timeout") ||
    message.includes("ETIMEDOUT")
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry<T>(
  fn: () => Promise<T>,
  operationName: string,
): Promise<T> {
  let lastError: Error | null = null;
  let delayMs = RETRY_CONFIG.initialDelayMs;

  for (let attempt = 1; attempt <= RETRY_CONFIG.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (!isRetryableError(error) || attempt === RETRY_CONFIG.maxRetries) {
        throw error;
      }

      console.warn(
        `${operationName} failed (attempt ${attempt}/${RETRY_CONFIG.maxRetries}): ${lastError.message}. Retrying in ${delayMs}ms...`,
      );

      await sleep(delayMs);
      delayMs = Math.min(delayMs * RETRY_CONFIG.backoffMultiplier, RETRY_CONFIG.maxDelayMs);
    }
  }

  throw lastError || new Error("Unknown error after retries");
}

function normalizeAmount(rawValue: string) {
  const cleaned = rawValue.replace(/[, ]+/g, "").replace(/[^0-9.]/g, "");
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractFallbackGstin(invoiceText: string) {
  const normalized = invoiceText.toUpperCase().replace(/\s+/g, "");
  const match = normalized.match(/[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]/);
  return match?.[0] ?? "";
}

function extractFallbackAmount(invoiceText: string) {
  const normalizedLines = invoiceText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const priorityLinePatterns = [
    /(grand\s*total|invoice\s*total|net\s*amount|total\s*amount|amount\s*payable|gross\s*amount|bill\s*amount|freight\s*amount|total\s*freight)/i,
    /(taxable\s*amount|total\s*value|assessable\s*value)/i,
  ];

  for (const labelPattern of priorityLinePatterns) {
    const labelledValues = normalizedLines
      .filter((line) => labelPattern.test(line))
      .flatMap((line) =>
        [...line.matchAll(/(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?|\d{3,})/gi)].map((match) =>
          normalizeAmount(match[1]),
        ),
      )
      .filter((value) => value > 0);

    if (labelledValues.length) {
      return Math.max(...labelledValues);
    }
  }

  const amountPatterns = [
    /(?:grand\s*total|invoice\s*total|net\s*amount|total\s*amount|amount\s*payable)[^\d]{0,20}([\d,]+(?:\.\d{1,2})?)/i,
    /(?:total)[^\d]{0,20}([\d,]+(?:\.\d{1,2})?)/i,
  ];

  for (const pattern of amountPatterns) {
    const match = invoiceText.match(pattern);
    if (match?.[1]) {
      const parsed = normalizeAmount(match[1]);
      if (parsed > 0) {
        return parsed;
      }
    }
  }

  const allAmounts = [
    ...invoiceText.matchAll(
      /(?:rs\.?|inr|₹)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d{3,})/gi,
    ),
  ]
    .map((match) => normalizeAmount(match[0]))
    .filter((value) => value > 0 && value < 100000000);

  return allAmounts.length ? Math.max(...allAmounts) : 0;
}

function enrichExtractedInvoiceData(
  extracted: ExtractedInvoiceData,
  invoiceText: string,
): ExtractedInvoiceData {
  const fallbackGstin = extractFallbackGstin(invoiceText);
  const fallbackAmount = extractFallbackAmount(invoiceText);

  return {
    ...extracted,
    vendor_gstin: extracted.vendor_gstin || fallbackGstin,
    amount: extracted.amount > 0 ? extracted.amount : fallbackAmount,
  };
}

function getGeminiClient() {
  const apiKey = process.env.GOOGLE_API_KEY;
  const modelName = process.env.GOOGLE_MODEL ?? "gemini-2.5-flash";

  if (!apiKey) {
    throw new Error("GOOGLE_API_KEY is not configured.");
  }

  const client = new GoogleGenerativeAI(apiKey);
  return {
    client,
    modelName,
  };
}

function formatGeminiError(error: unknown, modelName: string) {
  const message = error instanceof Error ? error.message : "Unknown Gemini API error.";

  if (message.includes("503") || message.includes("Service Unavailable")) {
    return new Error(
      "AI service is currently busy due to high demand. Please try again in a few moments.",
    );
  }

  if (message.includes("404") || message.includes("not found for API version")) {
    return new Error(
      `Gemini model "${modelName}" is unavailable. Set GOOGLE_MODEL to a supported model such as "gemini-2.5-flash".`,
    );
  }

  if (message.includes("429") || message.includes("Too Many Requests")) {
    return new Error(
      "Too many requests. Please wait a moment and try again.",
    );
  }

  return error instanceof Error ? error : new Error(message);
}

function safeJsonParse(rawText: string) {
  const fencedMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1] ?? rawText.match(/\{[\s\S]*\}/)?.[0] ?? rawText;

  try {
    return JSON.parse(candidate.trim());
  } catch {
    console.error("Gemini returned invalid JSON:", rawText);
    throw new Error("AI returned an invalid JSON payload.");
  }
}

export async function extractInvoiceData(invoiceText: string): Promise<ExtractedInvoiceData> {
  if (!invoiceText.trim()) {
    throw new Error("Invoice text is empty and cannot be parsed.");
  }

  const { client, modelName } = getGeminiClient();
  const model = client.getGenerativeModel({
    model: modelName,
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
    },
  });
  const prompt = `
You are extracting structured data from an Indian GST invoice.
Return only valid JSON with these exact keys:
- vendor_name
- vendor_gstin
- invoice_number
- amount

Rules:
- amount must be a number without currency symbols or commas.
- prefer the final invoice total, grand total, amount payable, bill amount, or freight amount over line-item subtotals.
- vendor_gstin must be an empty string if missing.
- do not include markdown or commentary.

Invoice text:
${invoiceText}
`;

  try {
    const result = await withRetry(
      () => model.generateContent(prompt),
      "Invoice extraction"
    );
    const responseText = result.response.text();
    const parsed = invoiceExtractionSchema.parse(safeJsonParse(responseText));
    return enrichExtractedInvoiceData(parsed, invoiceText);
  } catch (error) {
    console.error("Gemini invoice extraction failed:", error);
    const fallback = enrichExtractedInvoiceData(
      {
        vendor_name: invoiceText.split("\n").map((line) => line.trim()).find(Boolean) ?? "Unknown vendor",
        vendor_gstin: "",
        invoice_number:
          invoiceText.match(/(?:invoice\s*(?:no|number)?|bill\s*(?:no|number)?)[^A-Z0-9]{0,10}([A-Z0-9/-]+)/i)?.[1] ??
          "Unknown invoice",
        amount: 0,
      },
      invoiceText,
    );

    if (fallback.vendor_gstin || fallback.amount > 0) {
      return fallback;
    }

    throw formatGeminiError(error, modelName);
  }
}

export async function extractTextFromDocument({
  base64,
  mimeType,
  fileName,
}: DocumentInput): Promise<string> {
  const { client, modelName } = getGeminiClient();
  const model = client.getGenerativeModel({
    model: modelName,
    generationConfig: {
      temperature: 0,
    },
  });
  const prompt = `
Read this invoice and extract all visible text faithfully.
Return plain text only with no markdown fences.
Preserve invoice numbers, GSTINs, vendor names, and totals when present.
File name: ${fileName}
`;

  try {
    const result = await withRetry(
      () => model.generateContent([
        prompt,
        {
          inlineData: {
            mimeType,
            data: base64,
          },
        },
      ]),
      "Document text extraction"
    );

    const extractedText = result.response.text().trim();
    if (!extractedText) {
      throw new Error("Gemini could not extract text from the uploaded document.");
    }

    return extractedText;
  } catch (error) {
    console.error("Gemini document text extraction failed:", error);
    throw formatGeminiError(error, modelName);
  }
}
