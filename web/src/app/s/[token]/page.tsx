import type { Metadata } from "next";
import Seguimiento from "./Seguimiento";

export const metadata: Metadata = {
  title: "Seguimiento de su vehículo",
  robots: { index: false, follow: false },
};

export default async function SeguimientoPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return <Seguimiento token={token} />;
}
