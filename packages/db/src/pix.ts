import { randomBytes } from "crypto";

function crc16(payload: string) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xffff;
      else crc = (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(id: string, value: string) {
  if (value.length > 99) {
    throw new Error(`Campo Pix EMV ${id} excede o limite de 99 caracteres.`);
  }
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

export type PixInfo = {
  key: string;
  merchantName: string;
  merchantCity: string;
  amount?: number;
  txid?: string;
};

export function buildPixPayload(info: PixInfo) {
  const key = info.key.trim();
  if (!key || key.length > 77) {
    throw new Error("Chave Pix inválida (deve ter entre 1 e 77 caracteres).");
  }
  if (info.amount !== undefined && (!Number.isFinite(info.amount) || info.amount <= 0 || info.amount > 999999.99)) {
    throw new Error("Valor Pix inválido.");
  }

  const name = info.merchantName
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .slice(0, 25) || "APNUTRI";
  const city = info.merchantCity
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .slice(0, 15) || "SAO PAULO";
  const gui = tlv("00", "br.gov.bcb.pix") + tlv("01", key);
  const merchantAccount = tlv("26", gui);
  const txid = (info.txid || "***").replace(/[^a-zA-Z0-9]/g, "").slice(0, 25) || "***";
  const additional = tlv("62", tlv("05", txid));

  let payload =
    tlv("00", "01") +
    tlv("01", "11") +
    merchantAccount +
    tlv("52", "0000") +
    tlv("53", "986") +
    (typeof info.amount === "number" ? tlv("54", info.amount.toFixed(2)) : "") +
    tlv("58", "BR") +
    tlv("59", name) +
    tlv("60", city) +
    additional;
  payload += "6304";
  payload += crc16(payload);
  return payload;
}

export function newTxid() {
  return `APN${randomBytes(10).toString("hex").toUpperCase()}`.slice(0, 25);
}
