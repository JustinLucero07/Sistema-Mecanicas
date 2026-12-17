import Documento from "./Documento";

export const metadata = { title: "Imprimir" };

export default async function ImprimirOrdenPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tipo?: string }>;
}) {
  const { id } = await props.params;
  const { tipo } = await props.searchParams;
  const t = tipo === "proforma" || tipo === "sticker" ? tipo : "orden";
  return <Documento ordenId={Number(id)} tipo={t} />;
}
