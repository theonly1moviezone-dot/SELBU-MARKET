import { NextResponse } from "next/server";
import { getPostLoginDestination } from "@/lib/access-control";

export async function GET(request: Request) {
  const url = new URL(request.url);

  try {
    const destination = await getPostLoginDestination();
    return NextResponse.redirect(new URL(destination, url.origin));
  } catch {
    return NextResponse.redirect(
      new URL("/login?error=access_control_unavailable", url.origin)
    );
  }
}
