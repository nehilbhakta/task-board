import { ImageResponse } from "next/og";

export const runtime = "edge";

export const alt = "TaskBoard — boards, lists and cards with drag-and-drop";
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
            ✓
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
            Boards, lists, and cards — drag a card to move it.
          </div>
          <div style={{ fontSize: "28px", color: "#5b5a75", lineHeight: 1.4 }}>
            A Trello-style task board built end to end: priorities, due dates,
            labels, search and filtering — no UI component library.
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
            <div style={{ fontSize: "22px", opacity: 0.85 }}>Drag-and-drop</div>
            <div style={{ fontSize: "52px", fontWeight: 800 }}>Saves instantly</div>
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
            <div style={{ fontSize: "22px", color: "#5b5a75" }}>Database</div>
            <div style={{ fontSize: "52px", fontWeight: 800 }}>SQLite → Postgres</div>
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
            <div style={{ fontSize: "52px", fontWeight: 800 }}>Vercel + Render</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
