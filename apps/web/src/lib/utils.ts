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
