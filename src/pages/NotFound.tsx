import { Link } from "react-router-dom";
import { FOCO, TITULO } from "@/components/minimal";
import { cn } from "@/lib/utils";

const NotFound = () => (
  <main className="min-h-dvh flex flex-col items-center justify-center px-6 text-center bg-background">
    <h1 className={TITULO}>Esta página não existe</h1>
    <p className="mt-2 text-sm text-muted-foreground">O endereço pode ter mudado ou vindo incompleto.</p>
    <Link to="/" className={cn("mt-6 text-[13px] font-medium text-foreground underline underline-offset-4 decoration-primary", FOCO)}>Ir para o início</Link>
  </main>
);

export default NotFound;
