import { useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { FOCO, TITULO, VERMELHO } from "@/components/minimal";
import { Quadriculado } from "@/components/Quadriculado";
import { Sigla } from "@/components/Sigla";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { SENHA_MINIMA, emailValido, lerLinkDeSenha, textoDoErro } from "@/lib/acesso";
import { cn } from "@/lib/utils";

// A sigla se apoia na malha: o canto dela cai num cruzamento e a altura dá células inteiras (3 no computador, 2 no celular).
// 32px continua pixel inteiro no zoom de 90%, 125% e 150%, e as linhas saem todas iguais
const MALHA = "[--celula:28px] [--px:calc(50%_+_var(--c)/2_-_min(180px,50vw_-_24px))] [--py:48px] sm:[--py:96px] lg:[--celula:32px] lg:[--px:calc(50%_+_var(--c)/2_-_392px)] lg:[--py:calc(50%_+_var(--c)/2_-_48px)]";
const LINK = cn("text-[13px] text-muted-foreground hover:text-foreground hover:underline underline-offset-4", FOCO);
// Os campos guardam o próprio valor: assim o que o navegador preenche sozinho nunca se perde
type Campos = Record<"email" | "password" | "nova" | "repetida", HTMLInputElement>;
/** Deu certo: o botão segue em "Entrando…" até o painel aparecer no lugar do login. */
const ATE_A_TELA_TROCAR = new Promise<void>(() => {});
const comMouse = () => window.matchMedia("(pointer: fine)").matches; // no celular, focar sozinho abriria o teclado

/** Campo sem caixa: só a linha embaixo, laranja quando está em uso. */
function Campo({ nome, rotulo, mostrar, aoMostrar, ...props }: { nome: keyof Campos; rotulo: string; mostrar?: boolean; aoMostrar?: () => void } & React.InputHTMLAttributes<HTMLInputElement>) {
  const Olho = mostrar ? EyeOff : Eye, oQueFaz = mostrar ? "Esconder a senha" : "Mostrar a senha";
  return (
    <div>
      <label htmlFor={nome} className="block text-[13px] text-muted-foreground">{rotulo}</label>
      <div className="relative flex items-center border-b border-foreground/50 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary after:origin-left after:scale-x-0 after:transition-transform after:duration-200 motion-reduce:after:transition-none focus-within:after:scale-x-100">
        <input {...props} id={nome} name={nome} type={nome === "email" ? "email" : mostrar ? "text" : "password"} spellCheck={false}
          className="flex-1 min-w-0 h-11 bg-transparent text-base text-foreground focus:outline-none autofill:shadow-[inset_0_0_0_100px_hsl(var(--background))] autofill:[-webkit-text-fill-color:hsl(var(--foreground))]" />
        {aoMostrar && (
          <button type="button" onClick={aoMostrar} aria-label={oQueFaz} title={oQueFaz} className={cn("w-11 h-11 -mr-3 shrink-0 flex items-center justify-center text-muted-foreground hover:text-foreground", FOCO)}>
            <Olho className="w-[18px] h-[18px]" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Título, campos, aviso e botão: o mesmo desenho em todas as telas de acesso. `aoEnviar` devolve o texto do erro, ou nada se deu certo. */
function Tela({ titulo, texto, botao, fazendo, lado, aoEnviar, children }: {
  titulo: string; /** Sem texto, o título é só uma linha discreta: a tela de entrar é a mais limpa de todas. */ texto?: string; botao?: string; fazendo?: string; lado?: React.ReactNode; aoEnviar?: (c: Campos) => Promise<string | void>; children?: React.ReactNode;
}) {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando || !aoEnviar) return;
    const campos = e.currentTarget.elements as unknown as Campos;
    setErro(""); setEnviando(true);
    const aviso = await aoEnviar(campos);
    setErro(aviso || ""); setEnviando(false);
  };
  return (
    <form noValidate onSubmit={enviar} className="relative">
      {/* Sem botão, a tela só dá um recado: o título recebe o foco para ele ser lido em voz alta */}
      <h1 tabIndex={-1} ref={botao ? undefined : (e) => e?.focus()} className={texto ? cn(TITULO, "text-[38px] leading-[1.15] sm:text-[44px] focus:outline-none") : "text-[17px] text-foreground"}>{titulo}</h1>
      {texto && <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{texto}</p>}
      {children && <div className="mt-9 space-y-6">{children}</div>}
      {botao && <p role="alert" className={cn("mt-4 min-h-[20px] text-[13px] leading-5", VERMELHO)}>{erro}</p>}
      <div className={cn("flex items-center gap-5", botao ? "mt-4" : "mt-8")}>
        {botao && (
          <button type="submit" disabled={enviando} className={cn("inline-flex items-center justify-center gap-2 min-w-[120px] h-11 px-6 text-sm font-medium bg-foreground text-background hover:bg-foreground/85 disabled:opacity-60 transition-colors", FOCO, "rounded-md")}>
            {enviando && <Loader2 aria-hidden className="w-4 h-4 animate-spin" />}{enviando ? fazendo : botao}
          </button>
        )}
        {lado}
      </div>
    </form>
  );
}

export default function Auth() {
  const navigate = useNavigate();
  // Quem abriu um link direto volta para ele depois de entrar
  const de = (useLocation().state as { from?: { pathname: string; search?: string } } | null)?.from;
  const { user, isLoading, rolesCarregados, signIn } = useAuth();
  const [link, setLink] = useState(() => lerLinkDeSenha(window.location.hash)); // gerado em Configurações > Usuários
  const linkUsado = useRef(false);
  const [esqueceu, setEsqueceu] = useState(false);
  const [mostrar, setMostrar] = useState(false);

  if (user && rolesCarregados && !link) return <Navigate to={de ? `${de.pathname}${de.search ?? ""}` : "/"} replace />;

  const entrar = async ({ email, password }: Campos) => {
    if (!emailValido(email.value)) { email.focus(); return "Escreva o seu e-mail completo."; }
    if (!password.value) { password.focus(); return "Escreva a sua senha."; }
    const { error } = await signIn(email.value.trim(), password.value);
    if (!error) return ATE_A_TELA_TROCAR;
    password.focus();
    return textoDoErro(error, "Não deu para entrar agora. Tente de novo em instantes.");
  };
  const criarSenha = async ({ nova, repetida }: Campos) => {
    if (nova.value.length < SENHA_MINIMA) { nova.focus(); return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`; }
    if (nova.value !== repetida.value) { repetida.focus(); return "As duas senhas estão diferentes."; }
    const padrao = "Não deu para salvar agora. Tente de novo em instantes.";
    // O link só é gasto aqui, com a senha já escolhida: abrir a página (ou uma prévia dela no Teams) não o invalida
    if (!linkUsado.current) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: link!.chave, type: "recovery" });
      if (error) return textoDoErro(error, padrao);
      linkUsado.current = true;
    }
    const { error } = await supabase.auth.updateUser({ password: nova.value });
    if (error) return textoDoErro(error, padrao);
    navigate("/", { replace: true });
    return ATE_A_TELA_TROCAR;
  };

  return (
    <main className="relative min-h-dvh overflow-hidden flex items-start lg:items-center justify-center px-6 py-12 sm:py-24 lg:py-12 bg-background">
      <Quadriculado ancora={MALHA} />
      <div className="relative w-full max-w-[360px] lg:max-w-[784px] lg:flex lg:items-center lg:justify-between">
        <Sigla className="relative z-10 h-14 mb-14 lg:h-24 lg:mb-0" />
        {/* Atrás do formulário a malha some aos poucos: é respiro, não caixa */}
        <div className="relative w-full max-w-[360px] before:absolute before:-inset-x-[200px] before:-inset-y-[150px] before:bg-[radial-gradient(closest-side,hsl(var(--background)/.92)_30%,hsl(var(--background)/.78)_52%,hsl(var(--background)/.4)_75%,transparent)]">
          {link ? (
            <Tela titulo="Crie a sua senha" texto={link.email ? `Você vai entrar com ${link.email}.` : "Você vai usar esta senha para entrar no painel."} botao="Salvar e entrar" fazendo="Salvando…" aoEnviar={criarSenha}
              lado={<button type="button" onClick={() => { setLink(null); navigate("/auth", { replace: true }); }} className={LINK}>Já tenho senha</button>}>
              <input type="email" name="email" autoComplete="username" defaultValue={link.email} hidden />
              <Campo nome="nova" rotulo={`Senha nova, com pelo menos ${SENHA_MINIMA} caracteres`} autoFocus={comMouse()} autoComplete="new-password" mostrar={mostrar} aoMostrar={() => setMostrar(!mostrar)} />
              <Campo nome="repetida" rotulo="Repita a senha nova" autoComplete="new-password" mostrar={mostrar} />
            </Tela>
          ) : isLoading ? null : esqueceu ? (
            <Tela key="esqueceu" titulo="Esqueceu a senha?" texto="Peça uma nova à gestora de projetos. Ela manda um link, e você escolhe outra senha."
              lado={<button type="button" onClick={() => setEsqueceu(false)} className={LINK}>Voltar</button>} />
          ) : (
            <Tela key="entrar" titulo="Entre no Painel WSA" botao="Entrar" fazendo="Entrando…" aoEnviar={entrar}
              lado={<button type="button" onClick={() => setEsqueceu(true)} className={LINK}>Esqueci minha senha</button>}>
              <Campo nome="email" rotulo="E-mail" autoFocus={comMouse()} inputMode="email" autoCapitalize="none" autoComplete="username" />
              <Campo nome="password" rotulo="Senha" autoComplete="current-password" mostrar={mostrar} aoMostrar={() => setMostrar(!mostrar)} />
            </Tela>
          )}
        </div>
      </div>
    </main>
  );
}
