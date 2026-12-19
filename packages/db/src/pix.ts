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
  const gui = tlv("00", "br.gov.bcb.pix") + tlv("01", info.key);
  const merchantAccount = tlv("26", gui);
  const txid = (info.txid || "***").replace(/[^a-zA-Z0-9]/g, "").slice(0, 25) || "***";
  const additional = tlv("62", tlv("05", txid));

  let payload =
    tlv("00", "01") +
    tlv("01", "12") +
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
  return `APN${Date.now().toString(36).toUpperCase()}`.slice(0, 25);
}
