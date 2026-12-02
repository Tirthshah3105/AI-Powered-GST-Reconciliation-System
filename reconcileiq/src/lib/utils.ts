import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number | string | null | undefined) {
  const value = Number(amount ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return "Just now";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

const monthShortNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function normalizePeriodCode(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const compact = trimmed.replace(/[\s/_-]+/g, "");
  if (/^\d{6}$/.test(compact)) {
    const month = Number.parseInt(compact.slice(0, 2), 10);
    return month >= 1 && month <= 12 ? compact : null;
  }

  const monthYearMatch = trimmed.match(/^([A-Za-z]{3,9})[\s/-]*(\d{2,4})$/);
  if (monthYearMatch) {
    const monthIndex = monthShortNames.findIndex(
      (month) => month.toLowerCase() === monthYearMatch[1].slice(0, 3).toLowerCase(),
    );
    if (monthIndex >= 0) {
      const year =
        monthYearMatch[2].length === 2 ? `20${monthYearMatch[2]}` : monthYearMatch[2];
      return `${String(monthIndex + 1).padStart(2, "0")}${year}`;
    }
  }

  const slashMatch = trimmed.match(/^(\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const month = Number.parseInt(slashMatch[1], 10);
    return month >= 1 && month <= 12
      ? `${String(month).padStart(2, "0")}${slashMatch[2]}`
      : null;
  }

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) {
    const month = Number.parseInt(isoMatch[2], 10);
    return month >= 1 && month <= 12 ? `${isoMatch[2]}${isoMatch[1]}` : null;
  }

  return null;
}

export function formatPeriodLabel(period: string | null | undefined) {
  const normalized = normalizePeriodCode(period);
  if (!normalized) {
    return "Unspecified period";
  }

  const monthIndex = Number.parseInt(normalized.slice(0, 2), 10) - 1;
  const year = normalized.slice(2);
  return `${monthShortNames[monthIndex] ?? "Unknown"} ${year}`;
}

export function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9.-]/g, "-").toLowerCase();
}
