import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useAuth, ROLE_HOME } from "@/lib/auth";
import loaderImg from "@/assets/loader.webp";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "OptiGestion — Gestion des commandes optique" },
      {
        name: "description",
        content:
          "OptiGestion : plateforme de gestion des commandes, clients et caisses pour votre magasin d'optique.",
      },
      { property: "og:title", content: "OptiGestion — Gestion des commandes optique" },
      {
        property: "og:description",
        content:
          "Plateforme de gestion des commandes, clients et caisses pour votre magasin d'optique.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { user, role, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (user && role) {
      navigate({ to: ROLE_HOME[role] });
    } else if (!user) {
      navigate({ to: "/login" });
    }
  }, [user, role, loading, navigate]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background">
      <h1 className="sr-only">OptiGestion</h1>
      <img
        src={loaderImg}
        alt="Chargement en cours"
        width={512}
        height={512}
        className="h-24 w-24 animate-spin [animation-duration:1.2s]"
      />
    </main>
  );
}
