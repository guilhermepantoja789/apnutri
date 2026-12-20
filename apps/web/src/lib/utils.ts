import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function digitsPhone(input: string) {
  return input.replace(/\D/g, "");
}

export function isValidBRPhone(input: string) {
  const d = digitsPhone(input);
  return d.length >= 12 && d.length <= 13;
}

export function defaultWhatsappMessage(clinicName?: string) {
  const name = clinicName?.trim();
  return name
    ? `Olá! Vim pelo site da ${name} e gostaria de atendimento.`
    : "Olá! Vim pelo site e gostaria de atendimento.";
}

export function buildWhatsappUrl(phone: string, message?: string, clinicName?: string): string | null {
  const digits = digitsPhone(phone || "");
  if (!digits) return null;
  const text = (message || "").trim() || defaultWhatsappMessage(clinicName);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
