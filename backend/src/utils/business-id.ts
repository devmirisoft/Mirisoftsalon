import crypto from "node:crypto";
import type { Prisma } from "../generated/prisma/client.js";
import { getSalonLocalParts } from "./timezone.js";

const DEFAULT_TIMEZONE = "Asia/Kolkata";

const pad = (value: number, size: number) => String(value).padStart(size, "0");

export const salonInitials = (salonName: string) => {
  const words = salonName
    .trim()
    .split(/[^a-z0-9]+/i)
    .filter(Boolean);
  const initials =
    words.length > 1
      ? words.map((word) => word[0]).join("")
      : (words[0] ?? salonName).slice(0, 3);

  return initials.replace(/[^a-z0-9]/gi, "").toUpperCase() || "SAL";
};

// Every series other than invoices: "A-1001", "S-101", ... and never resets.
const SERIES = {
  APPOINTMENT: { prefix: "A", start: 1001 },
  JOB_CART: { prefix: "J", start: 1001 },
  CUSTOMER: { prefix: "C", start: 1001 },
  PURCHASE: { prefix: "P", start: 1001 },
  RETAIL_SALE: { prefix: "R", start: 1001 },
  EXPENSE: { prefix: "E", start: 1001 },
  STAFF: { prefix: "S", start: 101 },
} as const;

// Must run in the transaction that saves the record. The upsert locks the
// counter row until that transaction ends, so concurrent saves queue up, and a
// rollback gives the number back instead of leaving a gap.
const nextNumber = async (
  tx: Prisma.TransactionClient,
  key: string,
  financialYear: string,
  start: number
) => {
  const [row] = await tx.$queryRaw<{ last_number: number }[]>`
    INSERT INTO "counters" ("key", "financial_year", "last_number")
    VALUES (${key}, ${financialYear}, ${start})
    ON CONFLICT ("key", "financial_year")
    DO UPDATE SET "last_number" = "counters"."last_number" + 1
    RETURNING "last_number"`;
  return row!.last_number;
};

export const nextCode = async (
  tx: Prisma.TransactionClient,
  salonId: string,
  type: keyof typeof SERIES
) => {
  const { prefix, start } = SERIES[type];
  return `${prefix}-${await nextNumber(tx, `${salonId}:${type}`, "", start)}`;
};

// "26-27" for 1 April 2026 to 31 March 2027. The GST year is Indian law, so it
// follows IST even for a salon set to another timezone.
export const financialYear = (date: Date) => {
  const { year, month } = getSalonLocalParts(date, "Asia/Kolkata");
  const from = month >= 4 ? year : year - 1;
  return `${pad(from % 100, 2)}-${pad((from + 1) % 100, 2)}`;
};

// GB/26-27/00001. GST allows 16 characters at most: capping the initials at 3
// leaves room for 999,999 invoices a year.
export const nextInvoiceCode = async (
  tx: Prisma.TransactionClient,
  salon: { id: string; name: string },
  date: Date
) => {
  const year = financialYear(date);
  const number = await nextNumber(tx, `${salon.id}:INVOICE`, year, 1);
  return `${salonInitials(salon.name).slice(0, 3)}/${year}/${pad(number, 5)}`;
};

// No 0/O or 1/I/L, so a code survives being read out over the phone.
const TICKET_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export const randomTicketCode = () =>
  `T-${Array.from(
    { length: 6 },
    () => TICKET_ALPHABET[crypto.randomInt(TICKET_ALPHABET.length)]
  ).join("")}`;

export const buildSalonCode = ({
  salonName,
  date = new Date(),
  timezone,
}: {
  salonName: string;
  date?: Date | undefined;
  timezone?: string | null | undefined;
}) => {
  const parts = getSalonLocalParts(date, timezone || DEFAULT_TIMEZONE);
  const timePart = `${pad(parts.hour, 2)}${pad(parts.minute, 2)}${pad(
    parts.second,
    2
  )}${pad(date.getMilliseconds(), 3)}`;
  const datePart = `${pad(parts.day, 2)}${pad(parts.month, 2)}${parts.year}`;

  return `${salonInitials(salonName)}${timePart}${datePart}`;
};
