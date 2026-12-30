import { createFileRoute, redirect } from "@tanstack/react-router";

/** Le lien court à donner à tout le monde : staffing.setup.paris/heures. */
export const Route = createFileRoute("/heures")({
  beforeLoad: () => {
    throw redirect({ to: "/dispos", search: { vue: "heures" } });
  },
});
