import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/settings";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const { branding } = await getSettings();
  return new ImageResponse(
    (
      <div
        style={{
          width: 180,
          height: 180,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: branding.primaryColor,
          color: "white",
          fontSize: 88,
          fontWeight: 700,
        }}
      >
        {(branding.clinicName || "A").slice(0, 1)}
      </div>
    ),
    size,
  );
}
