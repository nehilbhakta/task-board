import { ImageResponse } from "next/og";

export const runtime = "edge";

export const alt = "TaskBoard — artificial-intelligence-powered boards, lists and cards";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          padding: "64px 72px",
          backgroundColor: "#f5f6fe",
          color: "#14132b",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "56px",
              height: "56px",
              borderRadius: "14px",
              backgroundColor: "#4f46e5",
              color: "#ffffff",
              fontSize: "32px",
              fontWeight: 800,
            }}
          >
            T
          </div>
          <div style={{ fontSize: "34px", fontWeight: 800, letterSpacing: "-0.02em" }}>
            TaskBoard
          </div>
          <div style={{ marginLeft: "auto", fontSize: "24px", color: "#5b5a75" }}>
            FastAPI · Next.js 15 · React 19
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div
            style={{
              fontSize: "64px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
            }}
          >
            Boards that organise themselves with artificial intelligence.
          </div>
          <div style={{ fontSize: "28px", color: "#5b5a75", lineHeight: 1.4 }}>
            Automatic labels and priority, semantic search, effort estimates, duplicate detection, and a board assistant — built end to end.
          </div>
        </div>

        <div style={{ display: "flex", gap: "24px" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: "24px 28px",
              borderRadius: "16px",
              backgroundColor: "#4f46e5",
              color: "#ffffff",
            }}
          >
            <div style={{ fontSize: "22px", opacity: 0.85 }}>Artificial intelligence</div>
            <div style={{ fontSize: "44px", fontWeight: 800 }}>8 ML features live</div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: "24px 28px",
              borderRadius: "16px",
              backgroundColor: "#ffffff",
              border: "2px solid #dddcef",
            }}
          >
            <div style={{ fontSize: "22px", color: "#5b5a75" }}>Backend tests</div>
            <div style={{ fontSize: "44px", fontWeight: 800 }}>17 passing</div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: "24px 28px",
              borderRadius: "16px",
              backgroundColor: "#ffffff",
              border: "2px solid #dddcef",
            }}
          >
            <div style={{ fontSize: "22px", color: "#5b5a75" }}>Live on</div>
            <div style={{ fontSize: "44px", fontWeight: 800 }}>Vercel + Render</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
