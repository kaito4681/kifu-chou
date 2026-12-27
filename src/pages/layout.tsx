import { useShared } from "@void/react";
import type { ReactNode } from "react";
import { signInWithGoogle, signOut } from "../auth/client";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import "../styles/global.css";

export default function Layout({ children }: { children: ReactNode }) {
  const { auth } = useShared();
  return (
    <div className="flex min-h-dvh flex-col">
      <Header
        user={auth.user}
        onLogin={() => void signInWithGoogle()}
        onLogout={() => void signOut()}
      />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
