import { NextResponse } from "next/server";
import { google } from "googleapis";

export async function GET() {
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://www.clinesfera.app"
  ).replace(/\/$/, "");

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${appUrl}/api/calendario/callback`,
  );

  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/calendar.events"],
  });

  return NextResponse.redirect(url);
}
