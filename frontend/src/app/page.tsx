import type { Metadata } from "next";
import LandingClient from "./components/LandingClient";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

export default function LandingPage() {
  return <LandingClient />;
}
