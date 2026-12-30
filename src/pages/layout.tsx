import { useShared } from "@void/react";
import type { ReactNode } from "react";
import { signInWithGoogle } from "../auth/client";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { LastSentJump } from "../components/LastSentJump";
import "../styles/global.css";

export default function Layout({ children }: { children: ReactNode }) {
  const { auth } = useShared();
  return (
    <div data-site-root className="flex min-h-dvh flex-col">
      {auth.user && <LastSentJump />}
      <Header user={auth.user} onLogin={() => void signInWithGoogle()} />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
