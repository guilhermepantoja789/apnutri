import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/settings";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default async function Icon() {
  const { branding } = await getSettings();
  return new ImageResponse(
    (
      <div
        style={{
          width: 32,
          height: 32,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: branding.primaryColor,
          color: "white",
          fontSize: 18,
          fontWeight: 700,
        }}
      >
        {(branding.clinicName || "A").slice(0, 1)}
      </div>
    ),
    size,
  );
}
